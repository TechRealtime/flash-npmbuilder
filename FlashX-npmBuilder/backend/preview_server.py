import os
import re
import time
import socket
import shutil
import asyncio
import threading
import mimetypes
import logging
from pathlib import Path
from typing import Optional, Dict, Any
from fastapi import APIRouter, Request, Response, HTTPException
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse
import requests

from config import load_builds
from job_manager import job_manager

logger = logging.getLogger("FlashX.PreviewServer")

preview_router = APIRouter()


class NextStandaloneManager:
    """Lazily manages background `node standalone/server.js` servers for Next.js SSR builds."""
    def __init__(self):
        self._lock = threading.Lock()
        self._servers: Dict[str, Dict[str, Any]] = {}
        self._last_errors: Dict[str, str] = {}

    @staticmethod
    def _find_free_port() -> int:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.bind(("127.0.0.1", 0))
            return s.getsockname()[1]

    def ensure_running(self, project_id: str, build_dir: Path) -> Optional[int]:
        standalone_dir = build_dir / "standalone"
        server_js = standalone_dir / "server.js"
        if not server_js.is_file():
            return None

        with self._lock:
            existing = self._servers.get(project_id)
            if existing:
                proc = existing["proc"]
                if proc.poll() is None:
                    existing["last_used"] = time.time()
                    return existing["port"]
                else:
                    self._servers.pop(project_id, None)

            # Ensure static assets are mirrored inside standalone/.next/static (fixes pre-existing builds like id-ck5dvrdy)
            src_static = build_dir / "static"
            dst_static = standalone_dir / ".next" / "static"
            if src_static.exists() and not dst_static.exists():
                try:
                    dst_static.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copytree(src_static, dst_static, dirs_exist_ok=True)
                except Exception as ex:
                    logger.warning(f"Could not sync standalone static dir: {ex}")

            port = self._find_free_port()
            env = os.environ.copy()
            env["PORT"] = str(port)
            env["HOSTNAME"] = "127.0.0.1"
            env["NODE_ENV"] = "production"

            proc = job_manager.create_process_in_job(
                "node server.js",
                cwd=str(standalone_dir),
                env=env,
                job_id=f"ssr_{project_id}"
            )
            self._servers[project_id] = {
                "port": port,
                "proc": proc,
                "last_used": time.time()
            }

        # Wait up to 8 seconds for Node standalone server socket to start listening
        deadline = time.time() + 8.0
        while time.time() < deadline:
            if proc.poll() is not None:
                err_tail = ""
                try:
                    if proc.stdout:
                        err_tail = proc.stdout.read().strip()[-1200:]
                except Exception:
                    pass
                self._last_errors[project_id] = err_tail or f"Node standalone server exited immediately (code {proc.returncode})"
                logger.error(f"Next.js standalone exited for {project_id}: {self._last_errors[project_id]}")
                with self._lock:
                    self._servers.pop(project_id, None)
                return None
            try:
                with socket.create_connection(("127.0.0.1", port), timeout=0.3):
                    self._last_errors.pop(project_id, None)
                    return port
            except OSError:
                time.sleep(0.15)
        return port

    def stop_project(self, project_id: str):
        """Stops any active Next.js standalone Node.js process holding handles to project_id's directory."""
        entry = None
        with self._lock:
            entry = self._servers.pop(project_id, None)
        if entry:
            proc = entry.get("proc")
            if proc and proc.poll() is None:
                try:
                    proc.terminate()
                    proc.wait(timeout=2.5)
                except Exception:
                    try:
                        proc.kill()
                        proc.wait(timeout=1.5)
                    except Exception:
                        pass
            try:
                if hasattr(job_manager, "kill_job"):
                    job_manager.kill_job(f"ssr_{project_id}")
            except Exception:
                pass


standalone_manager = NextStandaloneManager()

def get_project_build(project_id: str) -> Optional[dict]:
    builds = load_builds()
    for b in builds:
        if b.get("id") == project_id:
            return b
    return None

def find_matching_file(base_dir: Path, relative_path: str) -> Optional[Path]:
    """
    Resolves relative_path against base_dir with:
    1. Direct file match (e.g. feedback.html, assets/logo.png, index.html)
    2. Direct file match with .html appended (e.g. feedback -> feedback.html)
    3. Directory index.html (e.g. blog -> blog/index.html)
    4. Case-insensitive file match (e.g. Feedback -> feedback.html, FAQ -> faq.html)
    5. Case-insensitive directory with index.html (e.g. Blog -> blog/index.html)
    """
    clean = relative_path.strip("/\\")
    if not clean:
        return None

    # 1. Direct file match
    direct = base_dir / clean
    if direct.is_file():
        return direct

    # 2. Direct with .html appended
    direct_html = base_dir / f"{clean}.html"
    if direct_html.is_file():
        return direct_html

    # 3. Direct directory with index.html
    if direct.is_dir():
        idx = direct / "index.html"
        if idx.is_file():
            return idx

    # 4. Case-insensitive search on disk
    parts = Path(clean).parts
    current = base_dir
    for i, part in enumerate(parts):
        part_lower = part.lower()
        matched = None
        try:
            if not current.is_dir():
                break
            for entry in current.iterdir():
                if i == len(parts) - 1:
                    # Last segment: match exact name or name + .html
                    if entry.name.lower() in (part_lower, f"{part_lower}.html"):
                        matched = entry
                        break
                else:
                    if entry.name.lower() == part_lower and entry.is_dir():
                        matched = entry
                        break
        except Exception:
            break

        if matched:
            current = matched
        else:
            break

    if current != base_dir:
        if current.is_file():
            return current
        if current.is_dir():
            idx = current / "index.html"
            if idx.is_file():
                return idx

    return None

def process_html_for_preview(html_content: str, project_id: str) -> str:
    """
    1. Injects <base href="/preview/{project_id}/">
    2. Injects client-side History & Link Router Guard to keep client-side SPAs / Next.js
       subpages inside the /preview/{project_id}/ boundary.
    3. Rewrites root-relative URLs (src="/assets/...", href="/assets/...")
       to explicitly prefix with /preview/{project_id}/.
    """
    base_prefix = f"/preview/{project_id}/"

    guard_script = f"""
    <script id="flashx-preview-router-guard">
    (function() {{
        var prefix = "/preview/{project_id}";
        var origPushState = history.pushState;
        history.pushState = function(state, title, url) {{
            if (url && typeof url === "string") {{
                if (url.startsWith("/") && !url.startsWith("/preview/") && !url.startsWith("/p/")) {{
                    url = prefix + url;
                }}
            }}
            return origPushState.apply(this, [state, title, url]);
        }};
        var origReplaceState = history.replaceState;
        history.replaceState = function(state, title, url) {{
            if (url && typeof url === "string") {{
                if (url.startsWith("/") && !url.startsWith("/preview/") && !url.startsWith("/p/")) {{
                    url = prefix + url;
                }}
            }}
            return origReplaceState.apply(this, [state, title, url]);
        }};
        document.addEventListener("click", function(e) {{
            var el = e.target;
            while (el && el.tagName !== "A") {{
                el = el.parentElement;
            }}
            if (el && el.getAttribute) {{
                var href = el.getAttribute("href");
                if (href && href.startsWith("/") && !href.startsWith("//") && !href.startsWith("/preview/") && !href.startsWith("/p/")) {{
                    el.setAttribute("href", prefix + href);
                }}
            }}
        }}, true);
    }})();
    </script>
    """

    # Inject <base> tag and Router Guard script
    if "<base " not in html_content:
        tag = f'<base href="{base_prefix}">\n{guard_script}'
        if "<head>" in html_content:
            html_content = html_content.replace("<head>", f"<head>\n    {tag}", 1)
        elif "<head " in html_content:
            html_content = re.sub(r"(<head[^>]*>)", r"\1\n    " + tag, html_content, count=1, flags=re.IGNORECASE)
        elif "<html" in html_content:
            html_content = re.sub(r"(<html[^>]*>)", r"\1\n<head>" + tag + "</head>", html_content, count=1, flags=re.IGNORECASE)
        else:
            html_content = tag + "\n" + html_content
    elif "flashx-preview-router-guard" not in html_content:
        if "<head>" in html_content:
            html_content = html_content.replace("<head>", f"<head>\n    {guard_script}", 1)
        elif "<head " in html_content:
            html_content = re.sub(r"(<head[^>]*>)", r"\1\n    " + guard_script, html_content, count=1, flags=re.IGNORECASE)

    # Rewrite root-relative src="/..." and href="/..."
    html_content = re.sub(r'(src=["\'])/(?!/|http|preview/|p/)', rf'\1{base_prefix}', html_content)
    html_content = re.sub(r'(href=["\'])/(?!/|http|preview/|p/)', rf'\1{base_prefix}', html_content)

    return html_content

def process_css_for_preview(css_content: str, project_id: str) -> str:
    """Rewrites root-relative url(/...) in CSS files to /preview/{project_id}/..."""
    base_prefix = f"/preview/{project_id}/"
    return re.sub(
        r'url\(\s*(["\']?)/(?!/|http|data:|preview/|p/)',
        rf'url(\1{base_prefix}',
        css_content,
        flags=re.IGNORECASE,
    )

async def proxy_standalone_request(
    project_id: str,
    build_dir: Path,
    request: Request,
    clean_subpath: str
) -> Optional[Response]:
    """Proxies request to Next.js standalone Node.js runtime if standalone/server.js exists."""
    port = await asyncio.to_thread(standalone_manager.ensure_running, project_id, build_dir)
    if not port:
        return None

    target_url = f"http://127.0.0.1:{port}/{clean_subpath}"
    if request.url.query:
        target_url += f"?{request.url.query}"

    req_headers = {
        k: v for k, v in request.headers.items()
        if k.lower() not in ("host", "connection", "content-length")
    }
    body = await request.body()

    def _do_req():
        return requests.request(
            method=request.method,
            url=target_url,
            headers=req_headers,
            data=body if body else None,
            allow_redirects=False,
            timeout=15
        )

    try:
        upstream = await asyncio.to_thread(_do_req)
    except Exception as ex:
        logger.warning(f"Standalone proxy error for {project_id}: {ex}")
        return None

    # Handle Next.js SSR redirects (e.g. / -> /en from next-intl middleware)
    if upstream.status_code in (301, 302, 303, 307, 308):
        loc = upstream.headers.get("location", "")
        if loc.startswith("/") and not loc.startswith(f"/preview/{project_id}") and not loc.startswith(f"/p/{project_id}"):
            loc = f"/preview/{project_id}{loc}"
        resp = RedirectResponse(url=loc or f"/preview/{project_id}/", status_code=upstream.status_code)
        resp.set_cookie(key="flashx_preview_project", value=project_id, path="/", max_age=86400)
        return resp

    ctype = upstream.headers.get("content-type", "")
    if "text/html" in ctype.lower():
        html = process_html_for_preview(upstream.text, project_id)
        resp = HTMLResponse(content=html, status_code=upstream.status_code)
        resp.set_cookie(key="flashx_preview_project", value=project_id, path="/", max_age=86400)
        return resp
    if "text/css" in ctype.lower():
        css = process_css_for_preview(upstream.text, project_id)
        resp = Response(content=css, status_code=upstream.status_code, media_type="text/css")
        resp.set_cookie(key="flashx_preview_project", value=project_id, path="/", max_age=86400)
        return resp

    resp = Response(
        content=upstream.content,
        status_code=upstream.status_code,
        media_type=ctype.split(";")[0].strip() if ctype else "application/octet-stream"
    )
    resp.set_cookie(key="flashx_preview_project", value=project_id, path="/", max_age=86400)
    return resp


def render_missing_index_diagnostic(project: dict, build_dir: Path, project_id: str = "") -> HTMLResponse:
    """Renders an informative HTML diagnostic page instead of raw JSON 404."""
    name = project.get("name", "Project")
    ptype = project.get("type", "Web App")
    entries = []
    try:
        all_entries = sorted(build_dir.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower()))
        entries = [p.name + ("/" if p.is_dir() else "") for p in all_entries[:25]]
    except Exception:
        pass
    entries_html = "".join(f"<li><code>{e}</code></li>" for e in entries) or "<li><i>Empty folder</i></li>"
    standalone_err = standalone_manager._last_errors.get(project_id, "")
    err_box = ""
    if standalone_err:
        safe_err = standalone_err.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        err_box = f"""<div class="box"><b>Next.js Standalone Runtime Error:</b><pre style="white-space:pre-wrap;color:#fca5a5;margin:6px 0 0;font-size:11px;">{safe_err}</pre></div>"""
    html = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Preview Unavailable — {name}</title>
<style>
  body {{ font-family: system-ui, -apple-system, sans-serif; background:#0e0f12; color:#e4e4e7; margin:0; padding:32px 16px; display:flex; justify-content:center; }}
  .card {{ max-width:640px; width:100%; background:#18181b; border:1px solid #27272a; border-radius:16px; padding:24px; }}
  h1 {{ font-size:18px; margin:0 0 8px; color:#f87171; }}
  p {{ font-size:13px; color:#a1a1aa; line-height:1.6; }}
  .box {{ background:#09090b; border:1px solid #27272a; border-radius:10px; padding:12px 14px; margin:14px 0; font-size:12px; }}
  ul {{ margin:6px 0 0; padding-left:18px; color:#d4d4d8; columns:2; }}
  code {{ color:#60a5fa; font-family: ui-monospace, monospace; }}
</style>
</head>
<body>
  <div class="card">
    <h1>{"Next.js Standalone Startup Failed" if standalone_err else "Index File Not Found in Build"}</h1>
    <p><b>{name}</b> ({ptype}) {"has a standalone server.js runtime that failed to start." if standalone_err else "compiled without a working static index.html or standalone server.js entrypoint."}</p>
    {err_box}
    <div class="box">
      <b>How to Fix:</b>
      <ul>
        <li>Rebuild the project cleanly in FlashX npmBuilder so standalone runtime modules are refreshed.</li>
        <li>For <b>Next.js</b>: set <code>output: 'standalone'</code> (recommended for SSR/middleware) or <code>output: 'export'</code> in <code>next.config</code>.</li>
        <li>For <b>Vite / React</b>: ensure <code>npm run build</code> emits <code>dist/index.html</code>.</li>
      </ul>
    </div>
    <div class="box">
      <b>Files found in build directory:</b>
      <ul>{entries_html}</ul>
    </div>
  </div>
</body>
</html>"""
    return HTMLResponse(content=html, status_code=404 if not standalone_err else 500)


@preview_router.api_route("/preview/{project_id}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"])
@preview_router.api_route("/preview/{project_id}/", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"])
@preview_router.api_route("/preview/{project_id}/{subpath:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"])
@preview_router.api_route("/p/{project_id}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"])
@preview_router.api_route("/p/{project_id}/", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"])
@preview_router.api_route("/p/{project_id}/{subpath:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"])
async def serve_preview(project_id: str, request: Request, subpath: str = ""):
    project = get_project_build(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Preview project not found")

    build_dir = Path(project["path"])
    if not build_dir.exists():
        raise HTTPException(status_code=404, detail="Project build folder missing on disk")

    clean_subpath = subpath.strip("/\\")

    # Security Guard: Path Traversal Prevention
    try:
        resolved_build = build_dir.resolve()
        target_check = (build_dir / clean_subpath).resolve()
        if not str(target_check).startswith(str(resolved_build)):
            raise HTTPException(status_code=403, detail="Access denied: Path traversal attempt")
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=403, detail="Invalid path")

    has_standalone = (build_dir / "standalone" / "server.js").is_file()

    # Root serving: prefer live Next.js Standalone SSR runtime when available
    if clean_subpath == "":
        if has_standalone:
            proxied = await proxy_standalone_request(project_id, build_dir, request, "")
            if proxied is not None:
                return proxied
            return render_missing_index_diagnostic(project, build_dir, project_id)

        index_candidates = [
            build_dir / "index.html",
            build_dir / "server" / "app" / "page.html",
            build_dir / "server" / "app" / "index.html",
            build_dir / "server" / "pages" / "index.html"
        ]
        chosen_index = None
        for cand in index_candidates:
            if cand.exists() and cand.is_file():
                chosen_index = cand
                break

        if chosen_index:
            with open(chosen_index, "r", encoding="utf-8", errors="replace") as f:
                content = f.read()

            processed_html = process_html_for_preview(content, project_id)
            response = HTMLResponse(content=processed_html)
            response.set_cookie(key="flashx_preview_project", value=project_id, path="/", max_age=86400)
            return response

        return render_missing_index_diagnostic(project, build_dir, project_id)

    # Next.js static asset mapping for _next/
    if clean_subpath.startswith("_next/"):
        target_path = build_dir / clean_subpath
        if not target_path.exists():
            rel_path = clean_subpath[len("_next/"):]
            alt = build_dir / rel_path
            if alt.exists():
                target_path = alt
        if target_path.exists() and target_path.is_file():
            mime_type, _ = mimetypes.guess_type(str(target_path))
            if target_path.suffix.lower() == ".js":
                mime_type = "application/javascript"
            elif target_path.suffix.lower() == ".css":
                with open(target_path, "r", encoding="utf-8", errors="replace") as f:
                    css_text = f.read()
                resp = Response(content=process_css_for_preview(css_text, project_id), media_type="text/css")
                resp.set_cookie(key="flashx_preview_project", value=project_id, path="/", max_age=86400)
                return resp
            resp = FileResponse(str(target_path), media_type=mime_type or "application/octet-stream")
            resp.set_cookie(key="flashx_preview_project", value=project_id, path="/", max_age=86400)
            return resp

    # Smart File & Subpage Resolution (handles Feedback, feedback.html, FAQ, faq.html, terms, about, images, css, js)
    matched_file = find_matching_file(build_dir, clean_subpath)
    if matched_file and matched_file.is_file():
        mime_type, _ = mimetypes.guess_type(str(matched_file))
        if matched_file.suffix.lower() == ".html":
            with open(matched_file, "r", encoding="utf-8", errors="replace") as f:
                content = f.read()
            resp = HTMLResponse(content=process_html_for_preview(content, project_id))
            resp.set_cookie(key="flashx_preview_project", value=project_id, path="/", max_age=86400)
            return resp

        if matched_file.suffix.lower() == ".js":
            mime_type = "application/javascript"
        elif matched_file.suffix.lower() == ".css":
            with open(matched_file, "r", encoding="utf-8", errors="replace") as f:
                css_text = f.read()
            resp = Response(content=process_css_for_preview(css_text, project_id), media_type="text/css")
            resp.set_cookie(key="flashx_preview_project", value=project_id, path="/", max_age=86400)
            return resp

        resp = FileResponse(str(matched_file), media_type=mime_type or "application/octet-stream")
        resp.set_cookie(key="flashx_preview_project", value=project_id, path="/", max_age=86400)
        return resp

    # Live Next.js Standalone SSR fallback BEFORE static SPA fallback
    if has_standalone:
        proxied = await proxy_standalone_request(project_id, build_dir, request, clean_subpath)
        if proxied is not None:
            return proxied

    # Fallback to SPA index.html for client-side routing
    if "." not in Path(clean_subpath).name:
        index_file = build_dir / "index.html"
        if index_file.exists():
            with open(index_file, "r", encoding="utf-8", errors="replace") as f:
                content = f.read()
            resp = HTMLResponse(content=process_html_for_preview(content, project_id))
            resp.set_cookie(key="flashx_preview_project", value=project_id, path="/", max_age=86400)
            return resp

    raise HTTPException(status_code=404, detail=f"Resource '{clean_subpath}' not found in project")
