import os
import sys

# Prevent PyInstaller --windowed mode crash where sys.stdout / sys.stderr are None
if sys.stdout is None:
    sys.stdout = open(os.devnull, "w", encoding="utf-8")
if sys.stderr is None:
    sys.stderr = open(os.devnull, "w", encoding="utf-8")
if sys.stdin is None:
    sys.stdin = open(os.devnull, "r", encoding="utf-8")

if "--gui" in sys.argv:
    # Standalone Desktop GUI invocation
    from pathlib import Path
    if sys.platform == "win32":
        try:
            import ctypes
            ctypes.windll.shcore.SetProcessDpiAwareness(1)
            ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("FlashX.npmBuilder.Manager.1.6")
            user32 = ctypes.windll.user32
            for title in ["FlashX npmBuilder Manager", "FlashX npmBuilder Engine Manager"]:
                hwnd = user32.FindWindowW(None, title)
                if hwnd:
                    user32.ShowWindow(hwnd, 9)  # SW_RESTORE
                    user32.SetForegroundWindow(hwnd)
                    sys.exit(0)
        except Exception:
            pass

    # Prefer ultra-fast native C# FlashXManager.exe (instant startup < 30ms, zero black/white flash)
    backend_dir = Path(__file__).resolve().parent
    exe_candidates = [
        backend_dir / "FlashXManager.exe",
        backend_dir.parent / "FlashXManager.exe",
        backend_dir / "dist" / "FlashXService" / "FlashXManager.exe"
    ]
    if getattr(sys, 'frozen', False):
        exe_dir = Path(sys.executable).resolve().parent
        exe_candidates.insert(0, exe_dir / "FlashXManager.exe")

    for cand in exe_candidates:
        if cand.exists():
            try:
                os.startfile(str(cand))
                sys.exit(0)
            except Exception:
                pass

    try:
        from gui_webview import launch_webview_gui
        launch_webview_gui()
        sys.exit(0)
    except Exception as e:
        # Graceful fallback to native Tkinter GUI
        import tkinter as tk
        from config import get_icon_path
        from gui import FlashXGUI
        root = tk.Tk()
        ico_path = get_icon_path()
        if ico_path.exists():
            try:
                root.iconbitmap(str(ico_path))
            except Exception:
                pass
        app = FlashXGUI(root)
        root.deiconify()
        root.lift()
        root.attributes('-topmost', True)
        root.after_idle(root.attributes, '-topmost', False)
        root.focus_force()
        root.mainloop()
        sys.exit(0)

# -------------------------------------------------------------
# Single-instance enforcement for background service
# -------------------------------------------------------------
_global_service_mutex = None

if sys.platform == "win32":
    try:
        import ctypes
        kernel32 = ctypes.windll.kernel32
        ERROR_ALREADY_EXISTS = 183
        _global_service_mutex = kernel32.CreateMutexW(None, True, "Local\\FlashX_npmBuilder_Service_Instance_Mutex")
        if kernel32.GetLastError() == ERROR_ALREADY_EXISTS:
            import webbrowser
            import json
            from pathlib import Path

            # Read port_a from session.json
            active_port = 4466
            try:
                from config import SESSION_FILE
                if SESSION_FILE.exists():
                    with open(SESSION_FILE, "r", encoding="utf-8") as f:
                        sdata = json.load(f)
                        active_port = sdata.get("port_a", 4466)
            except Exception:
                pass

            # Open Web Dashboard in default browser
            webbrowser.open(f"http://localhost:{active_port}/")

            # Alert user that FlashX is already running in background/tray
            try:
                user32 = ctypes.windll.user32
                msg = "FlashX npmBuilder is already running in the system tray.\n\nOpening the Web Dashboard in your browser."
                title = "FlashX npmBuilder"
                flags = 0x40 | 0x10000 | 0x40000  # MB_ICONINFORMATION | MB_SETFOREGROUND | MB_TOPMOST
                if hasattr(user32, "MessageBoxTimeoutW"):
                    user32.MessageBoxTimeoutW(0, msg, title, flags, 0, 7000)
                else:
                    user32.MessageBoxW(0, msg, title, flags)
            except Exception:
                pass

            sys.exit(0)
    except Exception:
        pass

import re
import json
import asyncio
import logging
import zipfile
import shutil
import subprocess
import tempfile
import threading
import webbrowser
import time
from pathlib import Path
from typing import Optional, List, Dict, Any

import uvicorn
from fastapi import (
    FastAPI, Request, HTTPException, Depends, Header, Query,
    UploadFile, File, Form, WebSocket, WebSocketDisconnect
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, Response

from config import (
    ensure_directories, clean_temp_dir, select_dual_ports, allocate_additional_port,
    load_settings, save_settings, load_builds, get_lan_ip, get_all_lan_ips,
    get_cache_stats, clear_all_caches, BUILDS_DIR, TEMP_DIR, LOG_FILE
)

# Ensure AppData folders exist immediately before any log handler or file is opened
ensure_directories()

# Setup Logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    handlers=[
        logging.StreamHandler(sys.stdout),
        logging.FileHandler(str(LOG_FILE), encoding="utf-8")
    ]
)
logger = logging.getLogger("FlashX.Main")

from security import (
    init_session, get_current_session_token, verify_token,
    is_localhost_client, is_lan_client, is_allowed_origin
)
from job_manager import job_manager
from build_manager import build_manager
from preview_server import preview_router, find_matching_file, process_css_for_preview
from interactive_shell import shell_router
from cloudflare_service import cf_router
from tray import SkyNodeTray, set_windows_autostart
from nodejs_manager import node_manager
from ai_integration import (
    register_global_path,
    register_claude_desktop_mcp,
    write_ai_instruction_files,
    write_project_instructions
)
from pydantic import BaseModel
import mimetypes

# Active Service Ports configuration
selected_port_a, selected_port_b = select_dual_ports()

# Update settings with active ports
current_settings = load_settings()
current_settings["port_a"] = selected_port_a
current_settings["port_b"] = selected_port_b
save_settings(current_settings)

# Handshake token
lan_ip = get_lan_ip()
session_token = init_session(selected_port_a, selected_port_b, lan_ip)

logger.info(f"FlashX npmBuilder Engine Initialized:")
logger.info(f"Service Port (Dashboard & Preview): {selected_port_a}")
logger.info(f"Worker Port (Terminal & Cloudflare): {selected_port_b}")
logger.info(f"LAN IP: {lan_ip}")
logger.info(f"Mutual Handshake Session Token Created.")

# ==========================================
# PORT A: Main Application Server
# ==========================================
app_a = FastAPI(title="FlashX npmBuilder Main Server", version="1.6.0")

# CORS setup for localhost & frontend dev/prod
app_a.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Reverse Proxy Asset & Page Fallback Middleware (Prevents Blank Pages and Dashboard redirects for user SPAs and Next.js)
async def handle_preview_fallback(request: Request, call_next):
    path = request.url.path

    # Bypass FlashX root dashboard, API endpoints, WebSockets, and explicit preview routes
    if (
        path == "/"
        or path.startswith("/api/")
        or path.startswith("/ws/")
        or path.startswith("/preview/")
        or path.startswith("/p/")
    ):
        return await call_next(request)

    clean_path = path.lstrip("/")

    # Check if request belongs to an active preview session (via referer first, then cookie)
    referer = request.headers.get("referer", "")
    cookie = request.cookies.get("flashx_preview_project") or request.cookies.get("skynode_preview_project", "")
    m = re.search(r'/(?:preview|p)/([^/?#]+)', referer)

    # If referer is NOT from a preview URL and the file exists directly in FlashX's own frontend distribution,
    # let FlashX serve its dashboard asset directly.
    if not m and FRONTEND_DIST.exists():
        direct_frontend_file = FRONTEND_DIST / clean_path
        if direct_frontend_file.exists() and direct_frontend_file.is_file():
            return await call_next(request)

    project_id = None
    if m:
        project_id = m.group(1)
    elif cookie:
        # Don't hijack FlashX's own dashboard files when cookie is stale from an earlier preview
        if FRONTEND_DIST.exists() and (FRONTEND_DIST / clean_path).is_file():
            return await call_next(request)
        project_id = cookie

    if project_id:
        builds = load_builds()
        proj = next((b for b in builds if b["id"] == project_id), None)
        if proj:
            build_path = Path(proj["path"])

            # 1. Check if it's a static asset (/_next/..., /assets/..., images, fonts, scripts)
            asset_file = build_path / clean_path
            if not asset_file.exists() and path.startswith("/_next/"):
                alt_file = build_path / path[len("/_next/"):]
                if alt_file.exists():
                    asset_file = alt_file

            if asset_file.exists() and asset_file.is_file():
                mime, _ = mimetypes.guess_type(str(asset_file))
                if asset_file.suffix.lower() == ".js":
                    mime = "application/javascript"
                elif asset_file.suffix.lower() == ".css":
                    with open(asset_file, "r", encoding="utf-8", errors="replace") as f:
                        css_text = f.read()
                    return Response(content=process_css_for_preview(css_text, project_id), media_type="text/css")
                return FileResponse(str(asset_file), media_type=mime or "application/octet-stream")

            # 2. Check if it's a subpage (e.g. /faq, /Feedback, /terms, /privacy, /about, or standalone SSR route)
            # If the project has this page (or an index.html / standalone server), redirect cleanly to /preview/{project_id}/{clean_path}
            matched_page = find_matching_file(build_path, clean_path)
            has_entry = (build_path / "index.html").exists() or (build_path / "standalone" / "server.js").exists()
            if matched_page or ("." not in Path(clean_path).name and has_entry):
                redirect_url = f"/preview/{project_id}/{clean_path}"
                if request.url.query:
                    redirect_url += f"?{request.url.query}"
                return RedirectResponse(url=redirect_url, status_code=307)

    return await call_next(request)

@app_a.middleware("http")
async def preview_asset_fallback_middleware(request: Request, call_next):
    return await handle_preview_fallback(request, call_next)

# Strict Origin / Security Check Middleware for API
@app_a.middleware("http")
async def security_middleware(request: Request, call_next):
    # Public probe & preview routes do not require prior token in header
    path = request.url.path
    if path == "/api/probe" or path.startswith("/preview/") or path.startswith("/p/"):
        return await call_next(request)

    # For API endpoints, verify Origin is not an external web domain
    origin = request.headers.get("origin")
    if origin and not is_allowed_origin(origin):
        return JSONResponse({"error": "Forbidden: Untrusted Origin"}, status_code=403)

    return await call_next(request)

# Mutual Handshake Probe Endpoint
@app_a.get("/api/probe")
async def probe_endpoint(request: Request):
    """
    Called by React app on predefined ports to auto-discover active ports
    and acquire the local mutual authentication session token.
    Restricted to local and LAN client requests.
    """
    client_ip = request.client.host if request.client else ""
    if not is_localhost_client(client_ip) and not is_lan_client(client_ip):
        raise HTTPException(status_code=403, detail="Probe restricted to local network")

    settings = load_settings()
    additional = settings.get("additional_ports", [])
    all_ports = [selected_port_a, selected_port_b] + additional
    current_lan = get_lan_ip()
    all_lans = get_all_lan_ips()

    return {
        "app": "FlashX_npmBuilder",
        "status": "online",
        "port_a": selected_port_a,
        "port_b": selected_port_b,
        "active_ports": all_ports,
        "lan_ip": current_lan,
        "lan_ips": all_lans,
        "session_token": session_token
    }

# Port Management Endpoints (Scale to more than 2 ports on demand)
@app_a.get("/api/ports")
def get_ports_endpoint(request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")
    settings = load_settings()
    additional = settings.get("additional_ports", [])
    return {
        "primary_port": selected_port_a,
        "worker_port": selected_port_b,
        "additional_ports": additional,
        "all_ports": [selected_port_a, selected_port_b] + additional
    }

@app_a.post("/api/ports/allocate")
def allocate_port_endpoint(request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")
    settings = load_settings()
    additional = settings.get("additional_ports", [])
    active = [selected_port_a, selected_port_b] + additional
    new_port = allocate_additional_port(active)
    additional.append(new_port)
    settings["additional_ports"] = additional
    save_settings(settings)
    return {
        "success": True,
        "allocated_port": new_port,
        "all_ports": [selected_port_a, selected_port_b] + additional
    }

@app_a.get("/api/builds/status")
def get_active_build_status(request: Request, since: float = 0.0):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")
    return build_manager.get_build_status(since=since)

# Build Management APIs
@app_a.get("/api/builds")
def get_builds(request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")
    builds = load_builds()
    current_lan = get_lan_ip()
    # Dynamically update URLs to adapt to any Wi-Fi / IP changes automatically
    for b in builds:
        b["local_url"] = f"http://localhost:{selected_port_a}/preview/{b['id']}/"
        b["lan_url"] = f"http://{current_lan}:{selected_port_a}/preview/{b['id']}/"
    return {"builds": builds}

@app_a.post("/api/builds/check_duplicate")
async def check_duplicate(request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")

    body = await request.json()
    name = body.get("name", "").strip().lower()
    builds = load_builds()
    match = next((b for b in builds if b["name"].strip().lower() == name), None)
    return {
        "exists": match is not None,
        "existing_project": match
    }

@app_a.post("/api/builds/upload")
async def upload_and_build(
    request: Request,
    file: Optional[UploadFile] = File(None),
    folder_path: Optional[str] = Form(None),
    project_name: str = Form(""),
    is_temp: bool = Form(False),
    overwrite: bool = Form(False),
    overwrite_id: Optional[str] = Form(None),
    is_static: bool = Form(False)
):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")

    if not file and not folder_path:
        raise HTTPException(status_code=400, detail="Provide either a ZIP file or folder path")

    global active_build_session
    build_sid = request.headers.get("x-flashx-session") or "sess_primary"
    active_build_session = build_sid

    # If project_name is empty, infer from file or folder
    inferred_name = project_name.strip()
    if not inferred_name:
        if file and file.filename:
            inferred_name = Path(file.filename).stem
        elif folder_path:
            inferred_name = Path(folder_path).name
        else:
            inferred_name = "Untitled_Project"

    # Workspace directory for extraction
    temp_extract = TEMP_DIR / f"upload_{os.getpid()}_{hash(inferred_name)}"
    if temp_extract.exists():
        shutil.rmtree(temp_extract, ignore_errors=True)
    temp_extract.mkdir(parents=True, exist_ok=True)

    try:
        source_dir = None
        if file:
            # Save uploaded zip
            zip_dest = temp_extract / (file.filename or "project.zip")
            with open(zip_dest, "wb") as buffer:
                shutil.copyfileobj(file.file, buffer)

            # Extract zip
            extract_folder = temp_extract / "unzipped"
            extract_folder.mkdir(parents=True, exist_ok=True)
            # Extract zip safely with Zip-Slip path traversal prevention
            with zipfile.ZipFile(zip_dest, "r") as zf:
                safe_base = extract_folder.resolve()
                for member in zf.infolist():
                    member_path = (safe_base / member.filename).resolve()
                    if not str(member_path).startswith(str(safe_base)):
                        raise HTTPException(status_code=400, detail="Security error: Path traversal detected in ZIP archive")
                zf.extractall(extract_folder)

            # Check if root contains a single directory
            sub_items = [p for p in extract_folder.iterdir() if p.name not in ("__MACOSX", ".DS_Store")]
            if len(sub_items) == 1 and sub_items[0].is_dir():
                source_dir = sub_items[0]
            else:
                source_dir = extract_folder

        elif folder_path:
            p = Path(folder_path)
            if not p.exists() or not p.is_dir():
                raise HTTPException(status_code=400, detail="Local folder path does not exist")
            source_dir = p

        # Start build asynchronously in thread
        loop = asyncio.get_event_loop()
        result = await loop.run_in_executor(
            None,
            lambda: build_manager.run_build(
                source_path=source_dir,
                project_name=inferred_name,
                is_temp_build=is_temp,
                overwrite_existing_id=overwrite_id if overwrite else None,
                is_static=is_static
            )
        )
        return result

    finally:
        if active_build_session == build_sid:
            active_build_session = None
        # Cleanup temp upload file
        if temp_extract.exists():
            shutil.rmtree(temp_extract, ignore_errors=True)

@app_a.post("/api/builds/undo_delete")
def undo_delete_route(request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")
    restored = build_manager.undo_delete()
    if not restored:
        return {"success": False, "message": "Nothing to undo"}
    return {"success": True, "project": restored}

@app_a.post("/api/builds/redo_delete")
def redo_delete_route(request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")
    redone = build_manager.redo_delete()
    if not redone:
        return {"success": False, "message": "Nothing to redo"}
    return {"success": True, "project": redone}

@app_a.get("/api/builds/scan_unindexed")
def scan_unindexed_route(request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")
    unindexed = build_manager.scan_unindexed_builds()
    return {"success": True, "unindexed": unindexed}

@app_a.post("/api/builds/restore_unindexed")
async def restore_unindexed_route(request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")
    body = await request.json()
    folders = body.get("folders", [])
    restored_items = []
    for f in folders:
        p = build_manager.restore_unindexed_build(f)
        if p:
            restored_items.append(p)
    return {"success": True, "restored": restored_items}

@app_a.post("/api/builds/cancel")
def cancel_build(request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")
    build_manager.cancel_active_build()
    return {"success": True, "message": "Build cancellation signaled."}

@app_a.post("/api/builds/{project_id}/rename")
async def rename_build_route(project_id: str, request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")
    body = await request.json()
    new_name = body.get("name", "")
    ok = build_manager.rename_build(project_id, new_name)
    if not ok:
        raise HTTPException(status_code=400, detail="Failed to rename project")
    return {"success": True}

@app_a.post("/api/builds/{project_id}/persistence")
async def toggle_persistence_route(project_id: str, request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")
    body = await request.json()
    is_temp = bool(body.get("is_temp", False))
    updated = build_manager.toggle_build_persistence(project_id, is_temp)
    if not updated:
        raise HTTPException(status_code=404, detail="Project not found")
    return {"success": True, "project": updated}

@app_a.post("/api/builds/{project_id}/open_location")
def open_build_location_route(project_id: str, request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")
    builds = load_builds()
    target = next((b for b in builds if b["id"] == project_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Build not found")
    target_path = Path(target.get("path", ""))
    if not target_path.exists():
        raise HTTPException(status_code=404, detail="Build folder does not exist on disk")
    try:
        if sys.platform == "win32":
            os.startfile(str(target_path))
        else:
            subprocess.Popen(["xdg-open", str(target_path)])
        return {"success": True, "path": str(target_path)}
    except Exception as ex:
        raise HTTPException(status_code=500, detail=f"Could not open folder: {ex}")

@app_a.delete("/api/builds/{project_id}")
def delete_build_route(project_id: str, request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")
    ok = build_manager.delete_build(project_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Project not found")
    return {"success": True, "message": "Project moved to Recycle Bin"}

@app_a.post("/api/builds/delete_batch")
async def delete_batch_route(request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")
    body = await request.json()
    ids = body.get("ids", [])
    count = 0
    for pid in ids:
        if build_manager.delete_build(pid):
            count += 1
    return {"success": True, "deleted_count": count}

@app_a.get("/api/builds/{project_id}/download")
def download_build_zip(project_id: str, token: Optional[str] = Query(None)):
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")
    builds = load_builds()
    target = next((b for b in builds if b["id"] == project_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Build not found")

    zip_path = Path(target.get("zip_path", ""))
    if not zip_path.exists():
        raise HTTPException(status_code=404, detail="ZIP package missing on disk")

    return FileResponse(
        str(zip_path),
        media_type="application/zip",
        filename=zip_path.name
    )

@app_a.get("/api/settings")
def get_settings_route(request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    client_ip = request.client.host if request.client else ""
    if not verify_token(token) and not is_localhost_client(client_ip):
        raise HTTPException(status_code=401, detail="Unauthorized")
    settings = load_settings()
    settings.pop("detail", None)
    return settings

@app_a.post("/api/settings")
async def update_settings_route(request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    client_ip = request.client.host if request.client else ""
    if not verify_token(token) and not is_localhost_client(client_ip):
        raise HTTPException(status_code=401, detail="Unauthorized")
    body = await request.json()
    body.pop("detail", None)
    save_settings(body)
    if "start_with_windows" in body:
        set_windows_autostart(body["start_with_windows"])
    return {"success": True}

@app_a.get("/api/cache/stats")
def get_cache_stats_route(request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    client_ip = request.client.host if request.client else ""
    if not verify_token(token) and not is_localhost_client(client_ip):
        raise HTTPException(status_code=401, detail="Unauthorized")
    stats = get_cache_stats()
    settings = load_settings()
    stats["smart_caching"] = settings.get("smart_caching", False)
    return stats

@app_a.post("/api/cache/clear")
def clear_cache_route(request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")
    return clear_all_caches()

@app_a.post("/api/emergency_kill")
def emergency_kill_route(request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")
    killed = job_manager.kill_all_node_processes()
    return {"success": True, "killed_processes": killed}

@app_a.get("/api/nodejs/status")
def get_nodejs_status_route(request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")
    return node_manager.check_all()

@app_a.post("/api/nodejs/check_update")
async def check_nodejs_update_route(request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")
    loop = asyncio.get_event_loop()
    info = await loop.run_in_executor(None, node_manager.check_all)
    return info

@app_a.post("/api/nodejs/install_update")
async def install_nodejs_update_route(request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")
    started = node_manager.download_and_install()
    return {
        "started": started,
        "version": node_manager.latest_version,
        "is_downloading": node_manager.is_downloading,
        "download_progress": node_manager.download_progress,
        "download_error": node_manager.download_error,
    }

class DirectDeployRequest(BaseModel):
    dir: str
    name: Optional[str] = None
    temp: bool = False

@app_a.post("/api/deploy")
async def direct_deploy_endpoint(req: DirectDeployRequest, request: Request):
    token = request.headers.get("x-flashx-auth") or request.headers.get("x-skynode-auth")
    if not verify_token(token):
        raise HTTPException(status_code=401, detail="Unauthorized")

    target_dir = Path(req.dir)
    if not target_dir.exists() or not target_dir.is_dir():
        raise HTTPException(status_code=400, detail="Provided directory does not exist")

    project_name = req.name or target_dir.name
    loop = asyncio.get_event_loop()
    result = await loop.run_in_executor(
        None,
        lambda: build_manager.run_build(
            source_path=target_dir,
            project_name=project_name,
            is_temp_build=req.temp
        )
    )
    if result.get("success"):
        write_project_instructions(target_dir, selected_port_a)
    return result

# Build Logs WebSocket
@app_a.websocket("/ws/build-logs")
async def ws_build_logs(websocket: WebSocket, token: Optional[str] = Query(None)):
    if not verify_token(token):
        await websocket.close(code=4003, reason="Unauthorized")
        return

    await websocket.accept()

    queue: asyncio.Queue = asyncio.Queue()

    def log_listener(event):
        try:
            queue.put_nowait(event)
        except Exception:
            pass

    build_manager.subscribe_logs(log_listener)

    try:
        while True:
            event = await queue.get()
            await websocket.send_json(event)
    except WebSocketDisconnect:
        pass
    finally:
        build_manager.unsubscribe_logs(log_listener)

# Mount Reverse Proxy Preview Router on Port A
app_a.include_router(preview_router)

# Serve Frontend static build on Port A if dist exists
def get_frontend_dist() -> Path:
    if getattr(sys, 'frozen', False):
        exe_dir = Path(sys.executable).resolve().parent
        # In PyInstaller onedir mode, the bundled frontend is placed in _internal/frontend/dist.
        # Always prioritize _internal first!
        for candidate in [exe_dir / "_internal" / "frontend" / "dist", exe_dir / "frontend" / "dist"]:
            if candidate.exists() and (candidate / "index.html").exists():
                return candidate
    src_dist = Path(__file__).resolve().parent.parent / "frontend" / "dist"
    if src_dist.exists() and (src_dist / "index.html").exists():
        return src_dist
    alt_dist = Path(__file__).resolve().parent / "frontend" / "dist"
    if alt_dist.exists() and (alt_dist / "index.html").exists():
        return alt_dist
    return src_dist

FRONTEND_DIST = get_frontend_dist()
if FRONTEND_DIST.exists():
    app_a.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="assets")

    @app_a.get("/{full_path:path}")
    async def serve_frontend_spa(full_path: str, request: Request):
        # Do not catch API or Preview routes
        if full_path.startswith("api/") or full_path.startswith("preview/"):
            raise HTTPException(status_code=404, detail="API route not found")
        file_path = FRONTEND_DIST / full_path
        if file_path.exists() and file_path.is_file():
            # Never cache sw.js or root assets to ensure instant live updates
            if full_path in ("sw.js", "manifest.json", "index.html", ""):
                resp = FileResponse(str(file_path))
                resp.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
                resp.headers["Pragma"] = "no-cache"
                resp.headers["Expires"] = "0"
                return resp
            resp = FileResponse(str(file_path))
            resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
            return resp
        # Serve SPA index.html with strict no-cache headers so browser always gets the latest asset hashes
        resp = FileResponse(str(FRONTEND_DIST / "index.html"))
        resp.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
        resp.headers["Pragma"] = "no-cache"
        resp.headers["Expires"] = "0"
        if request.query_params.get("v"):
            resp.headers["Clear-Site-Data"] = '"cache"'
        return resp

@app_a.post("/api/open-gui")
async def trigger_open_gui():
    open_gui_proc()
    return {"status": "ok", "message": "Desktop GUI opened"}

# ==========================================
# PORT B: Interactive Shell & Cloudflare Worker
# ==========================================
app_b = FastAPI(title="SkyNode Secondary Worker", version="1.0.0")

app_b.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app_b.get("/api/probe")
async def probe_b(request: Request):
    client_ip = request.client.host if request.client else ""
    if not is_localhost_client(client_ip) and not is_lan_client(client_ip):
        raise HTTPException(status_code=403, detail="Probe restricted to local network")
    return {
        "app": "FlashX_Worker",
        "status": "online",
        "port_a": selected_port_a,
        "port_b": selected_port_b,
        "session_token": session_token
    }

# ==========================================
# Multi-Browser Session & Dynamic Worker Engine
# ==========================================
MAX_DYNAMIC_WORKERS = 5
dynamic_workers: Dict[str, Dict[str, Any]] = {}
active_build_session: Optional[str] = None

@app_a.post("/api/session/handoff")
async def session_handoff(request: Request):
    try:
        body = await request.json()
    except Exception:
        body = {}
    sid = body.get("session_id", "").strip()
    if not sid:
        return {"needed": False}

    # If session already has an allocated worker
    if sid in dynamic_workers:
        dynamic_workers[sid]["last_active"] = time.time()
        return {"needed": True, "target_port": dynamic_workers[sid]["port"], "session_id": sid}

    # Check if primary port is busy with another session's build
    global active_build_session
    if build_manager.current_build_id and active_build_session and active_build_session != sid:
        if len(dynamic_workers) < MAX_DYNAMIC_WORKERS:
            active_ports = [selected_port_a, selected_port_b] + [w["port"] for w in dynamic_workers.values()]
            new_port = allocate_additional_port(active_ports)
            srv, tsk = await spawn_dynamic_worker(new_port, sid)
            dynamic_workers[sid] = {
                "port": new_port,
                "server": srv,
                "task": tsk,
                "last_active": time.time()
            }
            logger.info(f"[Multi-Browser] Assigned dynamic worker port {new_port} for new browser session {sid}")
            return {"needed": True, "target_port": new_port, "session_id": sid}

    return {"needed": False}

def create_dynamic_worker_app(port: int, session_id: str):
    from build_manager import BuildManager
    worker_mgr = BuildManager()
    worker_app = FastAPI(title=f"FlashX Dynamic Worker {port}", version="1.6.0")

    worker_app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @worker_app.middleware("http")
    async def worker_activity_middleware(request: Request, call_next):
        if session_id in dynamic_workers:
            dynamic_workers[session_id]["last_active"] = time.time()
        return await call_next(request)

    @worker_app.middleware("http")
    async def worker_preview_middleware(request: Request, call_next):
        return await handle_preview_fallback(request, call_next)

    @worker_app.get("/api/probe")
    async def worker_probe():
        return {
            "app": "FlashX_npmBuilder",
            "status": "online",
            "port_a": port,
            "port_b": selected_port_b,
            "active_ports": [selected_port_a, selected_port_b, port],
            "lan_ip": get_lan_ip(),
            "lan_ips": get_all_lan_ips(),
            "session_token": session_token,
            "is_dynamic_worker": True
        }

    @worker_app.get("/api/builds")
    def worker_get_builds(request: Request):
        return get_builds(request)

    @worker_app.post("/api/builds/check_duplicate")
    async def worker_check_dup(request: Request):
        return await check_duplicate(request)

    @worker_app.post("/api/builds/upload")
    async def worker_upload(
        request: Request,
        file: Optional[UploadFile] = File(None),
        folder_path: Optional[str] = Form(None),
        project_name: str = Form(""),
        is_temp: bool = Form(False),
        overwrite: bool = Form(False),
        overwrite_id: Optional[str] = Form(None),
        is_static: bool = Form(False)
    ):
        if not file and not folder_path:
            raise HTTPException(status_code=400, detail="Provide either a ZIP file or folder path")
        inferred = project_name.strip() or (Path(file.filename).stem if file and file.filename else "Project")
        temp_extract = TEMP_DIR / f"upload_worker_{port}_{hash(inferred)}"
        if temp_extract.exists():
            shutil.rmtree(temp_extract, ignore_errors=True)
        temp_extract.mkdir(parents=True, exist_ok=True)
        try:
            source_dir = None
            if file:
                zip_dest = temp_extract / (file.filename or "project.zip")
                with open(zip_dest, "wb") as buf:
                    shutil.copyfileobj(file.file, buf)
                extract_f = temp_extract / "unzipped"
                extract_f.mkdir(parents=True, exist_ok=True)
                with zipfile.ZipFile(zip_dest, "r") as zf:
                    for member in zf.infolist():
                        m_path = (extract_f / member.filename).resolve()
                        if not str(m_path).startswith(str(extract_f.resolve())):
                            raise HTTPException(status_code=400, detail="Security violation")
                    zf.extractall(extract_f)
                sub = [p for p in extract_f.iterdir() if p.name not in ("__MACOSX", ".DS_Store")]
                source_dir = sub[0] if len(sub) == 1 and sub[0].is_dir() else extract_f
            elif folder_path:
                source_dir = Path(folder_path)

            loop = asyncio.get_event_loop()
            res = await loop.run_in_executor(
                None,
                lambda: worker_mgr.run_build(
                    source_path=source_dir,
                    project_name=inferred,
                    is_temp_build=is_temp,
                    overwrite_existing_id=overwrite_id if overwrite else None,
                    is_static=is_static
                )
            )
            return res
        finally:
            if temp_extract.exists():
                shutil.rmtree(temp_extract, ignore_errors=True)

    @worker_app.post("/api/builds/cancel")
    def worker_cancel():
        worker_mgr.cancel_active_build()
        return {"success": True}

    @worker_app.get("/api/builds/status")
    def worker_build_status(since: float = 0.0):
        return worker_mgr.get_build_status(since=since)

    @worker_app.websocket("/ws/build-logs")
    async def worker_ws(websocket: WebSocket, token: Optional[str] = Query(None)):
        await websocket.accept()
        q = asyncio.Queue()
        def listener(ev):
            try: q.put_nowait(ev)
            except Exception: pass
        worker_mgr.subscribe_logs(listener)
        try:
            while True:
                ev = await q.get()
                await websocket.send_json(ev)
        except WebSocketDisconnect:
            pass
        finally:
            worker_mgr.unsubscribe_logs(listener)

    worker_app.include_router(preview_router)

    if FRONTEND_DIST.exists():
        worker_app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="worker_assets")
        @worker_app.get("/{full_path:path}")
        async def worker_frontend_serve(full_path: str):
            fp = FRONTEND_DIST / full_path
            if fp.exists() and fp.is_file():
                if full_path in ("sw.js", "manifest.json", "index.html", ""):
                    resp = FileResponse(str(fp))
                    resp.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
                    resp.headers["Pragma"] = "no-cache"
                    resp.headers["Expires"] = "0"
                    return resp
                return FileResponse(str(fp))
            resp = FileResponse(str(FRONTEND_DIST / "index.html"))
            resp.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
            resp.headers["Pragma"] = "no-cache"
            resp.headers["Expires"] = "0"
            return resp

    return worker_app, worker_mgr

async def spawn_dynamic_worker(port: int, session_id: str):
    worker_app, _ = create_dynamic_worker_app(port, session_id)
    cfg = uvicorn.Config(
        worker_app,
        host="0.0.0.0",
        port=port,
        log_config=None,
        log_level="warning",
        access_log=False
    )
    srv = uvicorn.Server(cfg)
    task = asyncio.create_task(srv.serve())
    await asyncio.sleep(0.3)
    return srv, task

async def dynamic_worker_reaper():
    while True:
        await asyncio.sleep(30)
        now = time.time()
        for sid, info in list(dynamic_workers.items()):
            # 5 minutes of inactivity (300 seconds)
            if now - info.get("last_active", 0) > 300:
                logger.info(f"[Multi-Browser] Reaping idle dynamic worker on port {info['port']} (Session {sid})")
                try:
                    info["server"].should_exit = True
                    info["task"].cancel()
                except Exception:
                    pass
                dynamic_workers.pop(sid, None)

# Mount Shell WebSocket and Cloudflare Router on Port B
app_b.include_router(shell_router)
app_b.include_router(cf_router)

# ==========================================
# Server Execution Orchestrator
# ==========================================
async def run_servers():
    config_a = uvicorn.Config(
        app_a,
        host="0.0.0.0",
        port=selected_port_a,
        log_config=None,
        log_level="warning",
        access_log=False
    )
    config_b = uvicorn.Config(
        app_b,
        host="0.0.0.0",
        port=selected_port_b,
        log_config=None,
        log_level="warning",
        access_log=False
    )

    server_a = uvicorn.Server(config_a)
    server_b = uvicorn.Server(config_b)

    reaper_task = asyncio.create_task(dynamic_worker_reaper())

    await asyncio.gather(server_a.serve(), server_b.serve(), reaper_task)

def open_gui_proc():
    try:
        if sys.platform == "win32":
            try:
                import ctypes
                user32 = ctypes.windll.user32
                for window_title in ["FlashX npmBuilder Manager", "FlashX npmBuilder Engine Manager"]:
                    hwnd = user32.FindWindowW(None, window_title)
                    if hwnd:
                        user32.ShowWindow(hwnd, 9)  # SW_RESTORE
                        user32.SetForegroundWindow(hwnd)
                        return
            except Exception:
                pass

        backend_dir = Path(__file__).resolve().parent
        exe_candidates = [
            backend_dir / "FlashXManager.exe",
            backend_dir.parent / "FlashXManager.exe",
            backend_dir / "dist" / "FlashXService" / "FlashXManager.exe"
        ]
        if getattr(sys, 'frozen', False):
            exe_dir = Path(sys.executable).resolve().parent
            exe_candidates.insert(0, exe_dir / "FlashXManager.exe")

        for cand in exe_candidates:
            if cand.exists():
                try:
                    os.startfile(str(cand))
                    return
                except Exception:
                    pass

        if not getattr(sys, 'frozen', False):
            main_script = str(backend_dir / "main.py")
            py_cmd = sys.executable
            if py_cmd.endswith("python.exe"):
                pyw = py_cmd[:-10] + "pythonw.exe"
                if os.path.exists(pyw):
                    py_cmd = pyw
            creationflags = 0
            if sys.platform == "win32":
                creationflags = 0x00000008 | 0x00000200  # DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP
            subprocess.Popen([py_cmd, main_script, "--gui"], cwd=str(backend_dir), creationflags=creationflags)
        else:
            creationflags = 0
            if sys.platform == "win32":
                creationflags = 0x00000008 | 0x00000200
            subprocess.Popen([sys.executable, "--gui"], cwd=str(backend_dir), creationflags=creationflags)
    except Exception as e:
        logger.warning(f"Could not spawn GUI process: {e}")

def main():
    if sys.platform == "win32":
        try:
            import ctypes
            ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("FlashX.npmBuilder.Service.1.5")
        except Exception:
            pass

    ensure_directories()
    clean_temp_dir()

    # Pre-flight system environment & PowerShell execution policy auto-heal
    node_manager.ensure_environment_ready()

    # AI Integration & CLI PATH registration
    register_global_path()
    register_claude_desktop_mcp()
    write_ai_instruction_files(selected_port_a)

    # Start Node.js version monitor in background
    node_manager.start_background_monitoring(interval_seconds=1800)

    # Prompt user on startup if Node.js runtime is missing on this computer
    node_manager.prompt_install_if_missing()

    # Start system tray icon
    tray = SkyNodeTray(selected_port_a, selected_port_b, gui_show_callback=open_gui_proc)
    tray.start_background()

    # Open dashboard in browser with version cache-buster (suppressed in silent/background mode)
    if "--silent" not in sys.argv and "--no-browser" not in sys.argv:
        threading.Timer(1.2, lambda: webbrowser.open(f"http://localhost:{selected_port_a}/?v=1.6.0")).start()

    try:
        asyncio.run(run_servers())
    except (KeyboardInterrupt, SystemExit):
        logger.info("FlashX npmBuilder shutting down...")
    finally:
        job_manager.kill_all_node_processes()

if __name__ == "__main__":
    main()
