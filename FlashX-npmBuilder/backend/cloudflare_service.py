import os
import sys
import json
import re
import shutil
import subprocess
import threading
import asyncio
import time
import logging
from pathlib import Path
from typing import Dict, Any, Optional, List
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from config import CONFIG_DIR, load_settings, save_settings
from job_manager import job_manager

logger = logging.getLogger("FlashX.CloudflareService")
cf_router = APIRouter(prefix="/api/cf")

class CFDeployRequest(BaseModel):
    project_id: str
    project_name: str
    branch: str = "production"

class CFTokenRequest(BaseModel):
    api_token: str
    account_id: Optional[str] = None

class CFLoginRequest(BaseModel):
    mode: str = "device"

class CloudflareService:
    def __init__(self):
        self.login_in_progress: bool = False
        self.login_url: Optional[str] = None
        self.device_code: Optional[str] = None
        self.login_mode: Optional[str] = None
        self._login_proc: Optional[subprocess.Popen] = None
        self.last_status: Dict[str, Any] = {
            "logged_in": False,
            "email": None,
            "account_id": None,
            "login_url": None,
            "device_code": None,
            "login_mode": None,
            "login_in_progress": False
        }

    def check_status(self, force_check: bool = False) -> Dict[str, Any]:
        """
        Checks Cloudflare authentication status.
        Supports both direct Cloudflare API Token and OAuth credentials.
        Strict verification: Must explicitly confirm valid logged-in session.
        Uses UTF-8 encoding with replace errors to prevent Windows charmap decode crashes.
        """
        settings = load_settings()
        api_token = settings.get("cf_api_token")
        account_id = settings.get("cf_account_id")

        # If OAuth login is currently in progress and not forced, return cached state to avoid competing processes
        if self.login_in_progress and not force_check:
            return self.last_status

        env = os.environ.copy()
        env["CI"] = "false"
        if api_token:
            env["CLOUDFLARE_API_TOKEN"] = api_token
            if account_id:
                env["CLOUDFLARE_ACCOUNT_ID"] = account_id

        try:
            res = subprocess.run(
                "npx -y wrangler whoami",
                shell=True,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                env=env,
                timeout=25
            )
            stdout = res.stdout or ""
            stderr = res.stderr or ""
            combined = stdout + "\n" + stderr

            # Explicit check for NOT logged in
            if (
                "not logged in" in combined.lower() or
                "no credentials found" in combined.lower() or
                "error: not logged in" in combined.lower() or
                "to log in, run: wrangler login" in combined.lower()
            ):
                self.last_status = {
                    "logged_in": False,
                    "email": None,
                    "account_id": None,
                    "login_url": self.login_url,
                    "login_in_progress": self.login_in_progress,
                    "output": "Not logged in"
                }
                return self.last_status

            # Strict logged in verification
            email_match = re.search(r'([a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+)', combined)
            acc_matches = re.findall(r'\b([a-f0-9]{32})\b', combined, re.IGNORECASE)
            # Deduplicate preserving order
            seen_accs = []
            for aid in acc_matches:
                if aid.lower() not in [x.lower() for x in seen_accs]:
                    seen_accs.append(aid)

            is_explicit_login = (
                "you are logged in" in combined.lower() or
                "logged in with" in combined.lower() or
                "account name" in combined.lower() or
                (len(seen_accs) > 0 and email_match is not None) or
                (api_token is not None and len(api_token) > 10 and "token permissions" in combined.lower())
            )

            if is_explicit_login:
                email = email_match.group(1).rstrip(".") if email_match else ("API Token (Connected)" if api_token else "Connected")
                if not account_id and len(seen_accs) > 0:
                    account_id = seen_accs[0]
                elif len(seen_accs) > 0 and account_id not in seen_accs:
                    # Stale account_id from a previous CF account — prefer active token's account
                    account_id = seen_accs[0]
                safe_output = re.sub(r'[^\x00-\x7F]+', ' ', combined).strip()
                self.login_url = None
                self.device_code = None
                self.login_mode = None
                self.last_status = {
                    "logged_in": True,
                    "email": email,
                    "account_id": account_id,
                    "accounts": seen_accs,
                    "has_pages_permission": True,
                    "login_url": None,
                    "device_code": None,
                    "login_mode": None,
                    "login_in_progress": False,
                    "output": safe_output
                }
            else:
                safe_output = re.sub(r'[^\x00-\x7F]+', ' ', combined).strip()
                self.last_status = {
                    "logged_in": False,
                    "email": None,
                    "account_id": None,
                    "login_url": self.login_url,
                    "device_code": self.device_code,
                    "login_mode": self.login_mode,
                    "login_in_progress": self.login_in_progress,
                    "output": safe_output
                }

            return self.last_status

        except Exception as e:
            self.last_status = {
                "logged_in": False,
                "email": None,
                "account_id": None,
                "login_url": self.login_url,
                "device_code": self.device_code,
                "login_mode": self.login_mode,
                "login_in_progress": self.login_in_progress,
                "output": f"Check status error: {str(e)}"
            }
            return self.last_status

    def cancel_login(self) -> Dict[str, Any]:
        """Cancels any active Cloudflare Wrangler login process cleanly."""
        proc = self._login_proc
        self._login_proc = None
        if proc and proc.poll() is None:
            try:
                proc.terminate()
            except Exception:
                pass
        self.login_in_progress = False
        self.login_url = None
        self.device_code = None
        self.login_mode = None
        self.last_status.update({
            "login_url": None,
            "device_code": None,
            "login_mode": None,
            "login_in_progress": False
        })
        return {"success": True, "message": "Cloudflare login cancelled."}

    def start_login(self, mode: str = "device") -> Dict[str, Any]:
        """Runs npx wrangler login without auto-opening external browsers; captures link and optional device code for in-UI confirmation."""
        norm_mode = "oauth_link" if mode == "oauth_link" else "device"

        if self.login_in_progress and self.login_mode == norm_mode:
            return {
                "success": True,
                "status": "in_progress",
                "mode": self.login_mode,
                "auth_url": self.login_url,
                "device_code": self.device_code,
                "message": "Login is already in progress. Open the link below to authorize."
            }

        # Switch login mode cleanly if user chooses a different method mid-flow
        if self.login_in_progress:
            self.cancel_login()

        self.login_in_progress = True
        self.login_url = None
        self.device_code = None
        self.login_mode = norm_mode

        def _login_thread():
            proc = None
            try:
                env = os.environ.copy()
                env["CI"] = "false"
                env["WRANGLER_HIDE_BANNER"] = "true"
                cmd = (
                    "npx --yes wrangler login --device --browser false"
                    if norm_mode == "device"
                    else "npx --yes wrangler login --browser false"
                )

                proc = subprocess.Popen(
                    cmd,
                    shell=True,
                    stdin=subprocess.DEVNULL,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.STDOUT,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    bufsize=1,
                    env=env
                )
                self._login_proc = proc

                expecting_code = False
                for line in proc.stdout:
                    if not self.login_in_progress or self._login_proc is not proc:
                        break
                    clean_line = strip_ansi(line).strip()
                    if not clean_line:
                        continue
                    logger.info(f"[Wrangler Login:{norm_mode}] {clean_line}")

                    # Capture verification / OAuth link without forced webbrowser.open()
                    if "https://" in clean_line and "cloudflare.com" in clean_line:
                        match = re.search(r'(https://[^\s\'"<>]+cloudflare\.com[^\s\'"<>]*)', clean_line)
                        if match and not self.login_url:
                            self.login_url = match.group(1).rstrip(".")

                    if norm_mode == "device":
                        inline_code = re.search(r'enter the code:\s*([A-Za-z0-9-]{4,20})', clean_line, re.IGNORECASE)
                        if inline_code:
                            self.device_code = inline_code.group(1).strip()
                            expecting_code = False
                        elif "enter the code" in clean_line.lower():
                            expecting_code = True
                        elif expecting_code and re.match(r'^[A-Za-z0-9-]{4,20}$', clean_line):
                            self.device_code = clean_line
                            expecting_code = False

                if proc.poll() is None:
                    proc.wait()
            except Exception as ex:
                logger.warning(f"Error during wrangler login ({norm_mode}): {ex}")
            finally:
                if self._login_proc is proc:
                    self._login_proc = None
                self.login_in_progress = False
                self.check_status(force_check=True)

        threading.Thread(target=_login_thread, daemon=True).start()

        # Wait briefly (up to 4.5s) so URL & Device Code are immediately returned on first response
        deadline = time.time() + 4.5
        while time.time() < deadline:
            if not self.login_in_progress:
                break
            if norm_mode == "device" and self.login_url and self.device_code:
                break
            if norm_mode == "oauth_link" and self.login_url:
                break
            time.sleep(0.15)

        return {
            "success": True,
            "status": "initiated",
            "mode": self.login_mode,
            "auth_url": self.login_url,
            "device_code": self.device_code,
            "message": "Cloudflare authentication link generated. Open it in a new tab to approve."
        }

    def set_api_token(self, token: str, account_id: Optional[str] = None) -> Dict[str, Any]:
        """Saves Cloudflare API token and optional account ID to settings, clearing stale IDs from previous accounts."""
        settings = load_settings()
        settings["cf_api_token"] = token.strip()
        if account_id and account_id.strip():
            settings["cf_account_id"] = account_id.strip()
        else:
            settings.pop("cf_account_id", None)
        save_settings(settings)
        status = self.check_status(force_check=True)
        # If token check succeeded and discovered an Account ID, check Pages list permission
        if status.get("logged_in"):
            try:
                env = os.environ.copy()
                env["CLOUDFLARE_API_TOKEN"] = settings["cf_api_token"]
                if status.get("account_id"):
                    env["CLOUDFLARE_ACCOUNT_ID"] = status["account_id"]
                chk = subprocess.run(
                    "npx -y wrangler pages project list",
                    shell=True,
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    env=env,
                    timeout=20
                )
                comb = ((chk.stdout or "") + "\n" + (chk.stderr or "")).lower()
                if chk.returncode != 0 and ("10000" in comb or "permission" in comb or "unauthorized" in comb or "authentication error" in comb):
                    status["has_pages_permission"] = False
                    status["permission_warning"] = (
                        "Token connected, but lacks 'Account -> Cloudflare Pages -> Edit' permission "
                        "or Account ID does not match this account."
                    )
            except Exception:
                pass
        return status

    def list_pages_projects(self) -> List[Dict[str, Any]]:
        """List active Cloudflare Pages projects using wrangler."""
        if not self.last_status.get("logged_in"):
            return []

        settings = load_settings()
        api_token = settings.get("cf_api_token")
        account_id = settings.get("cf_account_id")

        env = os.environ.copy()
        if api_token:
            env["CLOUDFLARE_API_TOKEN"] = api_token
            if account_id:
                env["CLOUDFLARE_ACCOUNT_ID"] = account_id

        try:
            res = subprocess.run(
                "npx -y wrangler pages project list",
                shell=True,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                env=env,
                timeout=25
            )
            output = res.stdout or ""
            projects = []
            
            for line in output.splitlines():
                line = line.strip()
                if "│" in line:
                    parts = [p.strip() for p in line.split("│") if p.strip()]
                    if len(parts) >= 2 and parts[0].lower() not in ("project name", "name", "---"):
                        projects.append({
                            "name": parts[0],
                            "domains": parts[1] if len(parts) > 1 else "",
                            "created_on": parts[2] if len(parts) > 2 else ""
                        })
                elif line.startswith("- "):
                    p_name = line.replace("- ", "").split()[0]
                    projects.append({"name": p_name, "domains": f"{p_name}.pages.dev"})

            return projects
        except Exception as e:
            logger.warning(f"Error listing CF projects: {e}")
            return []

    def logout(self) -> Dict[str, Any]:
        """Logs out from Cloudflare via npx wrangler logout, clears stored API tokens, and resets status."""
        settings = load_settings()
        if "cf_api_token" in settings:
            del settings["cf_api_token"]
        if "cf_account_id" in settings:
            del settings["cf_account_id"]
        save_settings(settings)

        env = os.environ.copy()
        env["CI"] = "false"
        try:
            subprocess.run(
                "npx -y wrangler logout",
                shell=True,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                env=env,
                timeout=20
            )
        except Exception as e:
            logger.warning(f"Error during wrangler logout: {e}")

        self.cancel_login()
        self.last_status = {
            "logged_in": False,
            "email": None,
            "account_id": None,
            "login_url": None,
            "device_code": None,
            "login_mode": None,
            "login_in_progress": False,
            "output": "Logged out"
        }
        return {"success": True, "message": "Logged out from Cloudflare Pages."}

cf_service = CloudflareService()

def strip_ansi(text: str) -> str:
    """Strips terminal ANSI escape sequences for clean, readable error reporting."""
    ansi_escape = re.compile(r'\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])')
    return ansi_escape.sub('', text)

@cf_router.get("/status")
def get_cf_status(force_check: bool = False):
    return cf_service.check_status(force_check=force_check)

@cf_router.post("/login")
def login_cf(req: Optional[CFLoginRequest] = None):
    mode = req.mode if req else "device"
    return cf_service.start_login(mode=mode)

@cf_router.post("/login/cancel")
def cancel_cf_login():
    return cf_service.cancel_login()

@cf_router.post("/token")
def set_cf_token(req: CFTokenRequest):
    return cf_service.set_api_token(req.api_token, req.account_id)

@cf_router.post("/logout")
def logout_cf():
    return cf_service.logout()

@cf_router.get("/projects")
def get_cf_projects():
    return {"projects": cf_service.list_pages_projects()}

def _execute_deploy(req: CFDeployRequest) -> Dict[str, Any]:
    from build_manager import build_manager
    from config import load_builds, save_builds

    # Strict check that user is authenticated before deployment
    status = cf_service.check_status()
    if not status.get("logged_in"):
        raise HTTPException(status_code=401, detail="Cloudflare login required. Please connect your Cloudflare account first.")

    builds = load_builds()
    target_build = next((b for b in builds if b["id"] == req.project_id), None)
    if not target_build:
        raise HTTPException(status_code=404, detail="Build ID not found")

    build_path = target_build.get("path")
    if not build_path or not os.path.exists(build_path):
        raise HTTPException(status_code=400, detail="Build directory missing on disk")

    # Cloudflare Pages Directory Resolution & Sanitization:
    # If the build generated a nested 'out' or 'dist' folder, target that directly
    build_dir_path = Path(build_path)
    deploy_dir = build_dir_path
    if (build_dir_path / "out").exists() and (build_dir_path / "out" / "index.html").exists():
        deploy_dir = build_dir_path / "out"
    elif (build_dir_path / "dist").exists() and (build_dir_path / "dist" / "index.html").exists():
        deploy_dir = build_dir_path / "dist"

    # Next.js Static Export Fallback: Ensure root index.html exists
    if not (deploy_dir / "index.html").exists():
        for cand in [
            deploy_dir / "server" / "app" / "page.html",
            deploy_dir / "server" / "app" / "index.html",
            deploy_dir / "server" / "pages" / "index.html"
        ]:
            if cand.exists() and cand.is_file():
                shutil.copy2(cand, deploy_dir / "index.html")
                build_manager.emit_log(f"[CF Deploy] Generated root index.html from Next.js build ({cand.name})", "all")
                break

    # Ensure Next.js static assets are under _next/static for Cloudflare Pages
    if (deploy_dir / "static").exists() and not (deploy_dir / "_next" / "static").exists():
        (deploy_dir / "_next").mkdir(parents=True, exist_ok=True)
        shutil.copytree(deploy_dir / "static", deploy_dir / "_next" / "static", dirs_exist_ok=True)
        build_manager.emit_log("[CF Deploy] Configured Next.js _next/static assets", "all")

    # Purge non-deployable compiler cache files and diagnostics
    # (Prevents "Pages only supports files up to 25 MiB in size" errors caused by .next/cache/*.pack)
    for junk in ["cache", "diagnostics", "trace", ".cache", "standalone"]:
        junk_path = deploy_dir / junk
        if junk_path.exists():
            try:
                if junk_path.is_dir():
                    shutil.rmtree(junk_path, ignore_errors=True)
                else:
                    junk_path.unlink(missing_ok=True)
                build_manager.emit_log(f"[CF Deploy] Cleaned unnecessary build artifact: {junk}", "all")
            except Exception as e:
                logger.warning(f"Could not clean {junk_path}: {e}")

    # Remove any stray *.pack or *.map files over 25 MiB
    try:
        for f in deploy_dir.rglob("*"):
            if f.is_file() and f.stat().st_size > 25 * 1024 * 1024:
                build_manager.emit_log(f"[CF Deploy] Removing oversized non-asset file: {f.name} ({round(f.stat().st_size / (1024 * 1024), 1)} MiB)", "all")
                f.unlink(missing_ok=True)
    except Exception as e:
        logger.warning(f"Error checking file sizes: {e}")

    # Sanitize project name and branch for safety
    safe_name = re.sub(r'[^a-z0-9-]', '-', req.project_name.lower().strip()).strip('-')
    branch = re.sub(r'[^a-zA-Z0-9_.-]', '', req.branch.strip()) or "production"

    settings = load_settings()
    api_token = settings.get("cf_api_token")
    account_id = settings.get("cf_account_id")
    deploy_env = os.environ.copy()
    if api_token:
        deploy_env["CLOUDFLARE_API_TOKEN"] = api_token
        if account_id:
            deploy_env["CLOUDFLARE_ACCOUNT_ID"] = account_id

    cmd = f'npx -y wrangler pages deploy "{deploy_dir}" --project-name "{safe_name}" --branch "{branch}"'
    build_manager.emit_log(f"\n> [Cloudflare Deploy] {cmd}", "all")

    proc = job_manager.create_process_in_job(
        cmd,
        env=deploy_env,
        job_id=f"deploy_{req.project_id}"
    )

    cf_url = None
    output_lines = []

    for line in proc.stdout:
        stripped = strip_ansi(line.strip())
        if stripped:
            output_lines.append(stripped)
            build_manager.emit_log(f"[CF] {stripped}", "all")
            if "https://" in stripped and ".pages.dev" in stripped:
                m = re.search(r'(https://[a-zA-Z0-9.-]+\.pages\.dev)', stripped)
                if m:
                    cf_url = m.group(1)

    proc.wait()

    # If the Pages project does not exist yet, automatically create it with --force and retry!
    full_output = "\n".join(output_lines)
    if proc.returncode != 0 and ("does not exist" in full_output.lower() or "project create" in full_output.lower()):
        build_manager.emit_log(f"\n[CF] Project '{safe_name}' does not exist on Cloudflare Pages. Creating automatically with --force...", "all")
        create_cmd = f'npx -y wrangler pages project create "{safe_name}" --production-branch "{branch}" --force'
        build_manager.emit_log(f"> [CF Create] {create_cmd}", "all")
        create_proc = job_manager.create_process_in_job(create_cmd, env=deploy_env, job_id=f"create_{req.project_id}")
        for cline in create_proc.stdout:
            cstripped = strip_ansi(cline.strip())
            if cstripped:
                build_manager.emit_log(f"[CF] {cstripped}", "all")
        create_proc.wait()

        # Re-run deployment now that the project has been created!
        build_manager.emit_log(f"\n[CF] Re-executing deployment to '{safe_name}'...", "all")
        proc = job_manager.create_process_in_job(cmd, env=deploy_env, job_id=f"deploy_retry_{req.project_id}")
        output_lines = []
        for line in proc.stdout:
            stripped = strip_ansi(line.strip())
            if stripped:
                output_lines.append(stripped)
                build_manager.emit_log(f"[CF] {stripped}", "all")
                if "https://" in stripped and ".pages.dev" in stripped:
                    m = re.search(r'(https://[a-zA-Z0-9.-]+\.pages\.dev)', stripped)
                    if m:
                        cf_url = m.group(1)
        proc.wait()

    if proc.returncode == 0:
        # Canonical production working URL without deployment hash ID
        canonical_url = f"https://{safe_name}.pages.dev"

        # Update build in builds.json with this new Cloudflare production URL
        updated_project = None
        for b in builds:
            if b["id"] == req.project_id:
                b["cf_url"] = canonical_url
                b["cf_project_name"] = safe_name
                updated_project = dict(b)
                break
        if updated_project:
            save_builds(builds)

        build_manager.emit_log(f"\n--- Cloudflare Deployment Successful! ---", "success")
        build_manager.emit_log(f"Published Production URL: {canonical_url}", "success")
        if cf_url and cf_url != canonical_url:
            build_manager.emit_log(f"Deployment Preview URL: {cf_url}", "all")

        return {
            "success": True,
            "url": canonical_url,
            "preview_url": cf_url,
            "project": updated_project,
            "project_id": req.project_id
        }
    else:
        build_manager.emit_log(f"\n--- Cloudflare Deployment Failed ---", "error")
        clean_err = strip_ansi("\n".join(output_lines[-8:]))
        low = clean_err.lower()
        if "10000" in low or "authentication error" in low or "permission" in low or "unauthorized" in low or "does not have access" in low:
            hint = (
                "Cloudflare Permissions Error (Code 10000): This usually happens on a 2nd Cloudflare account when:\n"
                "1. An API Token lacks 'Account -> Cloudflare Pages -> Edit' permission.\n"
                "2. A cached Account ID does not match the newly connected account.\n"
                "Fix: Open the Cloudflare drawer, click Logout, then reconnect using an API Token with 'Cloudflare Pages: Edit' and its matching Account ID."
            )
            build_manager.emit_log(f"\n[Cloudflare Permission Hint] {hint}", "error")
            return {"success": False, "error": f"{clean_err}\n\n{hint}"}
        return {"success": False, "error": clean_err}

@cf_router.post("/deploy")
async def deploy_project(req: CFDeployRequest):
    # Offload deployment to a worker thread so the main asyncio event loop is never blocked!
    return await asyncio.to_thread(_execute_deploy, req)
