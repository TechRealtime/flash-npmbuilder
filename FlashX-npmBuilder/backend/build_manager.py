import os
import sys
import json
import shutil
import subprocess
import zipfile
import time
import random
import string
import re
import asyncio
import hashlib
import logging
import threading
from pathlib import Path
from typing import Optional, Dict, Any, List, Callable

from send2trash import send2trash

from config import (
    BUILDS_DIR, TEMP_DIR, TRASH_DIR, CACHES_DIR, load_builds, save_builds, load_settings,
    get_lan_ip
)
from job_manager import job_manager

logger = logging.getLogger("FlashX.BuildManager")

def fast_create_zip(source_dir: Path, zip_dest: Path, emit_log_fn=None):
    """
    High-speed ZIP archiver using single-pass zipfile.ZIP_DEFLATED with compresslevel=1.
    Executes in a fraction of the time of standard shutil.make_archive.
    """
    t0 = time.time()
    temp_zip = zip_dest.with_suffix(".tmp_zip")
    if temp_zip.exists():
        temp_zip.unlink(missing_ok=True)
    try:
        with zipfile.ZipFile(temp_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=1) as zf:
            for root, dirs, files in os.walk(source_dir):
                for file in files:
                    file_path = Path(root) / file
                    arcname = file_path.relative_to(source_dir)
                    zf.write(file_path, arcname)
        if zip_dest.exists():
            zip_dest.unlink(missing_ok=True)
        temp_zip.replace(zip_dest)
        dur = round(time.time() - t0, 2)
        if emit_log_fn:
            emit_log_fn(f"[Fast Packaging] Generated {zip_dest.name} in {dur}s (Optimized Deflate)", "all")
    except Exception as e:
        logger.warning(f"Error in fast_create_zip: {e}")

def heal_package_json(work_dir: Path, emit_log_fn=None) -> Dict[str, Any]:
    """
    Sanitizes AI-generated package.json files from AI Studio, Claude, v0, etc.
    Fixes trailing commas, missing scripts, and conflicting peer dependencies.
    """
    pkg_file = work_dir / "package.json"
    if not pkg_file.exists():
        return {}

    try:
        raw_text = pkg_file.read_text(encoding="utf-8")
    except Exception:
        return {}

    # 1. Clean markdown artifacts or code blocks if AI wrapped the file
    cleaned = re.sub(r"^```json\s*", "", raw_text, flags=re.MULTILINE)
    cleaned = re.sub(r"^```\s*$", "", cleaned, flags=re.MULTILINE)

    # 2. Strip comments (single line // and block /* */)
    cleaned = re.sub(r"//.*?\n", "\n", cleaned)
    cleaned = re.sub(r"/\*.*?\*/", "", cleaned, flags=re.DOTALL)

    # 3. Strip trailing commas before closing braces/brackets
    cleaned = re.sub(r",\s*([}\]])", r"\1", cleaned)

    try:
        data = json.loads(cleaned)
    except Exception:
        try:
            data = json.loads(raw_text)
        except Exception:
            return {}

    modified = False

    # 4. Check for missing scripts
    if "scripts" not in data or not isinstance(data["scripts"], dict):
        data["scripts"] = {}
        modified = True

    scripts = data["scripts"]
    deps = {**data.get("dependencies", {}), **data.get("devDependencies", {})}

    if "build" not in scripts:
        if "next" in deps:
            scripts["build"] = "next build"
            modified = True
        elif "vite" in deps:
            scripts["build"] = "vite build"
            modified = True
        elif "react-scripts" in deps:
            scripts["build"] = "react-scripts build"
            modified = True
        elif "astro" in deps:
            scripts["build"] = "astro build"
            modified = True

    # 5. Harmonize conflicting peer dependencies (e.g. esbuild conflicting with Vite)
    dev_deps = data.get("devDependencies", {})
    if "vite" in deps and "esbuild" in dev_deps:
        esbuild_v = dev_deps.get("esbuild", "")
        if esbuild_v.startswith("^0.25") or esbuild_v.startswith("0.25") or esbuild_v.startswith("^0.26"):
            del dev_deps["esbuild"]
            modified = True
            if emit_log_fn:
                emit_log_fn("[Smart Self-Healing] Removed conflicting esbuild pin to let Vite bundle its native peer engine.", "all")

    if modified or cleaned != raw_text:
        try:
            pkg_file.write_text(json.dumps(data, indent=2), encoding="utf-8")
            if emit_log_fn:
                emit_log_fn("[Smart Self-Healing] Sanitized package.json syntax and scripts for build compatibility.", "all")
        except Exception as e:
            logger.warning(f"Could not save sanitized package.json: {e}")

    return data

class BuildManager:
    def __init__(self):
        self.current_build_id: Optional[str] = None
        self.stop_requested: bool = False
        self.active_log_listeners: List[Callable[[Dict[str, Any]], None]] = []
        self.deleted_history: List[Dict[str, Any]] = []
        self.redo_history: List[Dict[str, Any]] = []
        self.last_progress: int = 0
        self.last_status: str = ""
        self.last_project: Optional[Dict[str, Any]] = None
        self.recent_events: List[Dict[str, Any]] = []

    def subscribe_logs(self, listener: Callable[[Dict[str, Any]], None]):
        self.active_log_listeners.append(listener)

    def unsubscribe_logs(self, listener: Callable[[Dict[str, Any]], None]):
        if listener in self.active_log_listeners:
            self.active_log_listeners.remove(listener)

    def emit_event(self, event: Dict[str, Any]):
        self.recent_events.append(event)
        if len(self.recent_events) > 250:
            self.recent_events = self.recent_events[-250:]
        for listener in self.active_log_listeners:
            try:
                listener(event)
            except Exception:
                pass

    def emit_log(self, message: str, category: str = "all", detail: bool = False):
        payload = {
            "type": "log",
            "category": category,
            "message": message,
            "detail": detail,
            "timestamp": time.time()
        }
        self.emit_event(payload)

    def emit_diagnostics(self, stage: str, issues: List[Dict[str, str]]):
        payload = {
            "type": "diagnostics",
            "stage": stage,
            "issues": issues,
            "timestamp": time.time()
        }
        self.emit_event(payload)

    def emit_progress(self, percent: int, status_text: str, project: Optional[Dict[str, Any]] = None):
        self.last_progress = percent
        self.last_status = status_text
        if project is not None:
            self.last_project = project
        payload = {
            "type": "progress",
            "percent": percent,
            "status": status_text,
            "project": project,
            "timestamp": time.time()
        }
        self.emit_event(payload)

    def get_build_status(self, since: float = 0.0) -> Dict[str, Any]:
        """Returns snapshot of current build progress & recent events (HTTP polling fallback)."""
        events = [e for e in self.recent_events if e.get("timestamp", 0) > since]
        return {
            "is_building": self.current_build_id is not None,
            "build_id": self.current_build_id,
            "percent": self.last_progress,
            "status": self.last_status,
            "project": self.last_project,
            "events": events,
            "server_time": time.time()
        }

    def diagnose_build_failure(self, work_dir: Path, log_lines: List[str], stage: str) -> List[Dict[str, str]]:
        """Analyze build logs & workspace to detect common AI-generated code issues and suggest fixes."""
        combined = "\n".join(log_lines[-120:]).lower()
        issues: List[Dict[str, str]] = []

        if "eresolve" in combined or "could not resolve dependency" in combined or "peer dependency" in combined:
            issues.append({
                "title": "Peer Dependency Conflict (ERESOLVE)",
                "cause": "AI-generated package.json pinned incompatible library versions (e.g., React 19 vs React 18 plugin, or Vite vs esbuild).",
                "fix": "FlashX automatically retried with --legacy-peer-deps and --force, but a deep version clash remained. Try removing pinned devDependencies like 'esbuild' or aligning React versions in package.json."
            })

        if "cannot find module" in combined or "module not found" in combined or "failed to resolve import" in combined:
            issues.append({
                "title": "Missing Module or Broken Import Path",
                "cause": "Code references a package not listed in package.json, or an AI-generated file path/component is missing.",
                "fix": "Check that all imported packages exist in package.json dependencies and that relative file paths match the exact case and folder structure."
            })

        if "error ts" in combined or "typescript" in combined and "type '" in combined:
            issues.append({
                "title": "TypeScript Type-Check Error",
                "cause": "Strict TypeScript checks failed on AI-generated types or props.",
                "fix": "Set 'noEmitOnError': false in tsconfig.json or add 'typescript: { ignoreBuildErrors: true }' in next.config, or fix the reported type error."
            })

        if "cookies(" in combined or "headers(" in combined or "getserversideprops" in combined or "output: 'export'" in combined or "dynamic = 'force-dynamic'" in combined:
            issues.append({
                "title": "Next.js Server-Only Feature in Static Build",
                "cause": "The project uses SSR-only APIs (cookies, headers, or dynamic server routes) that cannot be exported as static HTML.",
                "fix": "Switch data fetching to client-side hooks (useEffect/fetch) or remove server-only route handlers for static previewing."
            })

        if "api_key" in combined or "missing environment" in combined or "env" in combined and "undefined" in combined:
            issues.append({
                "title": "Missing Environment Variable (.env)",
                "cause": "The app expects an API key or environment variable (e.g. VITE_API_KEY or NEXT_PUBLIC_*) that is not set.",
                "fix": "Add a .env or .env.local file with placeholder values before building."
            })

        if "enoent" in combined and "package.json" in combined:
            issues.append({
                "title": "Missing package.json at Project Root",
                "cause": "FlashX could not locate package.json in the selected folder or ZIP root.",
                "fix": "Ensure you zipped the folder containing package.json directly, or use 'Static HTML Site' mode for plain HTML/CSS/JS."
            })

        if not issues:
            issues.append({
                "title": f"Build Failed During {stage}",
                "cause": "The underlying Node.js / bundler process exited with a non-zero status code.",
                "fix": "Enable 'Detailed Log' above to inspect the exact npm/compiler error lines, then verify package.json scripts and Node.js version in Settings."
            })

        return issues

    def prepare_nextjs_workspace(self, work_dir: Path, project_type: str) -> bool:
        """
        Configures Next.js projects for static export (`output: 'export'`) when possible,
        preserving explicit `output: 'standalone'` or SSR API/middleware apps for standalone runtime.
        Returns True if we injected `output: 'export'`.
        """
        if project_type != "Next.js":
            return False

        # Detect server-only features (API routes / middleware) or explicit standalone output
        has_api_or_mw = any([
            (work_dir / "middleware.ts").exists(),
            (work_dir / "middleware.js").exists(),
            (work_dir / "src" / "middleware.ts").exists(),
            (work_dir / "src" / "middleware.js").exists(),
            (work_dir / "app" / "api").exists(),
            (work_dir / "src" / "app" / "api").exists(),
            (work_dir / "pages" / "api").exists(),
        ])

        next_configs = ["next.config.ts", "next.config.mjs", "next.config.js"]
        for cfg in next_configs:
            cfg_path = work_dir / cfg
            if cfg_path.exists():
                try:
                    content = cfg_path.read_text(encoding="utf-8", errors="replace")
                    if "standalone" in content or "export" in content or has_api_or_mw:
                        return False
                    orig = content
                    content = re.sub(
                        r'(const\s+nextConfig\s*(?::\s*NextConfig\s*)?=\s*\{)',
                        r"\1\n  output: 'export',\n  images: { unoptimized: true },",
                        content
                    )
                    if content == orig:
                        content = re.sub(
                            r'(module\.exports\s*=\s*\{)',
                            r"\1\n  output: 'export',\n  images: { unoptimized: true },",
                            content
                        )
                    if content != orig:
                        cfg_path.write_text(content, encoding="utf-8")
                        self.emit_log(f"[Next.js Optimizer] Enabled static export in {cfg} for instant preview.", "all")
                        return True
                except Exception as ex:
                    logger.warning(f"Could not inspect {cfg}: {ex}")
                return False

        if not has_api_or_mw:
            try:
                (work_dir / "next.config.mjs").write_text(
                    "/** @type {import('next').NextConfig} */\n"
                    "const nextConfig = {\n"
                    "  output: 'export',\n"
                    "  images: { unoptimized: true },\n"
                    "  typescript: { ignoreBuildErrors: true },\n"
                    "  eslint: { ignoreDuringBuilds: true },\n"
                    "};\n"
                    "export default nextConfig;\n",
                    encoding="utf-8"
                )
                self.emit_log("[Next.js Optimizer] Created next.config.mjs with static export enabled.", "all")
                return True
            except Exception as ex:
                logger.warning(f"Could not create next.config.mjs: {ex}")
        return False

    def detect_project_type(self, path: Path) -> str:
        package_json = path / "package.json"
        if not package_json.exists():
            if (path / "index.html").exists():
                return "Static Site"
            return "Web App"
        try:
            with open(package_json, "r", encoding="utf-8") as f:
                data = json.load(f)
                deps = {**data.get("dependencies", {}), **data.get("devDependencies", {})}
                if "next" in deps:
                    return "Next.js"
                elif "react" in deps or "react-dom" in deps or "vite" in deps or "react-scripts" in deps:
                    return "React App"
                elif "astro" in deps:
                    return "Astro"
                elif "svelte" in deps or "@sveltejs/kit" in deps:
                    return "Svelte"
                elif "vue" in deps:
                    return "Vue"
                else:
                    return "Web App"
        except Exception as e:
            logger.warning(f"Error reading package.json: {e}")
            if (path / "index.html").exists():
                return "Static Site"
            return "Web App"

    def locate_build_output(self, project_dir: Path) -> Optional[Path]:
        common_dirs = ["dist", "build", "out", ".next", "public"]
        for d in common_dirs:
            candidate = project_dir / d
            if candidate.exists() and candidate.is_dir():
                return candidate

        # Recursive search for index.html as fallback
        for root, dirs, files in os.walk(project_dir):
            if "node_modules" in root or ".git" in root:
                continue
            if "index.html" in files:
                return Path(root)

        return None

    def cancel_active_build(self):
        if self.current_build_id:
            self.stop_requested = True
            job_manager.terminate_job(self.current_build_id)
            self.emit_log("--- Build Cancelled by User ---", "error")
            self.emit_progress(0, "Build Cancelled")
            self.current_build_id = None

    def run_build(
        self,
        source_path: Path,
        project_name: str,
        is_temp_build: bool = False,
        overwrite_existing_id: Optional[str] = None,
        is_static: bool = False
    ) -> Dict[str, Any]:
        """
        Executes complete build lifecycle synchronously or inside worker thread:
        npm install -> npm run build -> detect output -> package ZIP -> update metadata.
        For Static Sites (HTML/CSS/JS), directly packages and publishes without compilation.
        """
        self.stop_requested = False
        if is_temp_build:
            project_id = "temp_workspace"
        else:
            project_id = overwrite_existing_id or f"id-{''.join(random.choices(string.ascii_lowercase + string.digits, k=8))}"
        self.current_build_id = project_id

        settings = load_settings()
        port_a = settings.get("port_a", 4466)
        lan_ip = get_lan_ip()

        try:
            self.emit_progress(5, "Initializing workspace...")
            self.emit_log(f"--- Starting Process for '{project_name}' ({project_id}) ---", "all")
            
            # Target Workspace
            work_dir = TEMP_DIR / f"workspace_{project_id}"
            if work_dir.exists():
                shutil.rmtree(work_dir, ignore_errors=True)
            work_dir.mkdir(parents=True, exist_ok=True)

            # Copy source files (excluding node_modules & .git)
            self.emit_log(f"Copying project files to isolated workspace: {work_dir}", "all")
            for item in source_path.iterdir():
                if item.name in ("node_modules", ".git", ".next", "dist", "build"):
                    continue
                dest = work_dir / item.name
                if item.is_dir():
                    shutil.copytree(item, dest, dirs_exist_ok=True)
                else:
                    shutil.copy2(item, dest)

            # Performance Optimization: Reuse existing node_modules via fast directory junction if available
            source_nm = source_path / "node_modules"
            dest_nm = work_dir / "node_modules"
            settings = load_settings()
            smart_caching = settings.get("smart_caching", False)
            dep_hash = None
            cache_nm = None
            cache_hit = False

            if source_nm.exists() and source_nm.is_dir() and not dest_nm.exists():
                try:
                    subprocess.run(
                        f'cmd.exe /c mklink /J "{dest_nm}" "{source_nm}"',
                        shell=True,
                        capture_output=True
                    )
                    if dest_nm.exists():
                        self.emit_log("Linked existing node_modules cache for ultra-fast build acceleration.", "all")
                except Exception as ex:
                    logger.warning(f"Could not link node_modules: {ex}")

            # Smart Caching: Check if dependency cache exists for identical/similar project
            pkg_json_file = work_dir / "package.json"
            if smart_caching and not dest_nm.exists() and pkg_json_file.exists():
                try:
                    with open(pkg_json_file, "r", encoding="utf-8") as f:
                        pkg_data = json.load(f)
                    deps = pkg_data.get("dependencies", {})
                    dev_deps = pkg_data.get("devDependencies", {})
                    lock_data = ""
                    for lock_name in ["package-lock.json", "yarn.lock", "pnpm-lock.yaml"]:
                        lock_file = work_dir / lock_name
                        if lock_file.exists():
                            try:
                                lock_data = lock_file.read_bytes()[:4096]
                            except Exception:
                                pass
                            break
                    dep_str = json.dumps({"d": deps, "dev": dev_deps}, sort_keys=True)
                    hasher = hashlib.sha256(dep_str.encode("utf-8"))
                    if lock_data:
                        hasher.update(lock_data if isinstance(lock_data, bytes) else lock_data.encode("utf-8"))
                    dep_hash = hasher.hexdigest()[:16]
                    cache_nm = CACHES_DIR / "projects" / f"deps_{dep_hash}" / "node_modules"

                    if cache_nm.exists() and cache_nm.is_dir():
                        try:
                            subprocess.run(
                                f'cmd.exe /c mklink /J "{dest_nm}" "{cache_nm}"',
                                shell=True,
                                capture_output=True
                            )
                            if dest_nm.exists():
                                cache_hit = True
                                self.emit_log(f"[Smart Cache] Cache HIT! Restored project dependencies ({dep_hash}) in 0.1s. Skipping download.", "all")
                        except Exception as ex:
                            logger.warning(f"Could not junction cached node_modules: {ex}")
                    else:
                        self.emit_log(f"[Smart Cache] Smart Caching active (Signature: {dep_hash}). Will cache dependencies upon completion.", "all")
                except Exception as ex:
                    logger.warning(f"Error checking smart cache: {ex}")

            if self.stop_requested:
                return {"success": False, "error": "Build cancelled"}

            # Determine Project Type
            project_type = self.detect_project_type(work_dir)
            if is_static:
                project_type = "Static Site"

            self.emit_log(f"Detected Project Type: {project_type}", "all")

            # Fast-path for Static Sites (HTML/CSS/JS without package.json)
            if project_type == "Static Site" or not (work_dir / "package.json").exists():
                self.emit_progress(50, "Packaging Static Site...")
                safe_name = re.sub(r"[^a-zA-Z0-9_-]", "_", project_name)
                target_storage_dir = TEMP_DIR if is_temp_build else BUILDS_DIR
                final_build_dir = target_storage_dir / f"{safe_name}_{project_id}"
                
                if final_build_dir.exists():
                    shutil.rmtree(final_build_dir, ignore_errors=True)
                shutil.copytree(work_dir, final_build_dir)

                # Generate ZIP package
                zip_filename = f"{safe_name}_{project_id}.zip"
                final_zip_path = target_storage_dir / zip_filename
                if final_zip_path.exists():
                    final_zip_path.unlink(missing_ok=True)

                local_url = f"http://localhost:{port_a}/preview/{project_id}/"
                lan_url = f"http://{lan_ip}:{port_a}/preview/{project_id}/"

                metadata = {
                    "id": project_id,
                    "name": project_name,
                    "type": "Static Site",
                    "path": str(final_build_dir),
                    "zip_path": str(final_zip_path),
                    "is_temp": is_temp_build,
                    "status": "Ready",
                    "local_url": local_url,
                    "lan_url": lan_url,
                    "timestamp": time.time(),
                    "created_at_readable": time.strftime("%Y-%m-%d %H:%M:%S")
                }

                builds = load_builds()
                existing_idx = next((i for i, b in enumerate(builds) if b["id"] == project_id), None)
                if existing_idx is not None:
                    builds[existing_idx] = metadata
                else:
                    builds.insert(0, metadata)
                save_builds(builds)

                # Emit ready immediately so links display with ZERO delay!
                self.emit_progress(100, "Static Site ready!", project=metadata)
                self.emit_log("\n--- Static Site Published Successfully ---", "success")
                self.emit_log(f"Localhost Preview: {local_url}", "all")
                self.emit_log(f"LAN Preview: {lan_url}", "all")

                # Asynchronous Fast ZIP packaging
                self.emit_log("[Fast Packaging] Compressing build package in background...", "all")
                threading.Thread(
                    target=fast_create_zip,
                    args=(final_build_dir, final_zip_path, self.emit_log),
                    daemon=True
                ).start()

                return {"success": True, "project": metadata}

            # Standard Node.js / React / Next.js Build Pipeline
            self.emit_progress(15, "Project detected. Running dependencies install...")

            # Smart AI Package Sanitizer (Trailing commas, missing scripts, conflicting peer dependencies)
            heal_package_json(work_dir, self.emit_log)

            # Tiered npm install execution with automated fallback
            tiers = [
                ("npm install --prefer-offline --no-audit" if (cache_hit or smart_caching) else "npm install --no-audit", "Standard Fast-Path"),
                ("npm install --legacy-peer-deps --prefer-offline --no-audit", "Auto-Fallback: --legacy-peer-deps"),
                ("npm install --force --no-audit", "Aggressive Fallback: --force")
            ]

            install_success = False
            env = os.environ.copy()
            # Do NOT set CI=true as that forces npm to abort immediately on benign peer warnings
            env.pop("CI", None)
            env["FORCE_COLOR"] = "0"
            env["npm_config_loglevel"] = "error"
            if smart_caching:
                npm_cache_dir = CACHES_DIR / "npm"
                npm_cache_dir.mkdir(parents=True, exist_ok=True)
                env["npm_config_cache"] = str(npm_cache_dir)

            recent_logs: List[str] = []
            for cmd_install, tier_name in tiers:
                self.emit_log(f"\n> {cmd_install} ({tier_name})", "install", detail=False)
                install_proc = job_manager.create_process_in_job(
                    cmd_install,
                    cwd=str(work_dir),
                    env=env,
                    job_id=project_id
                )

                for line in install_proc.stdout:
                    if self.stop_requested:
                        break
                    stripped = line.strip()
                    if stripped:
                        recent_logs.append(stripped)
                        self.emit_log(stripped, "install", detail=True)

                install_proc.wait()
                if self.stop_requested:
                    return {"success": False, "error": "Build cancelled"}

                if install_proc.returncode == 0:
                    install_success = True
                    break
                else:
                    self.emit_log(f"[Smart Self-Healing] Install tier '{tier_name}' returned code {install_proc.returncode}. Engaging next resilience tier...", "install", detail=False)

            if not install_success:
                self.emit_log("\n[Error] All npm install recovery tiers failed.", "error", detail=False)
                diagnostics = self.diagnose_build_failure(work_dir, recent_logs, "Dependency Installation")
                self.emit_diagnostics("Dependency Installation", diagnostics)
                self.emit_progress(0, "npm install failed")
                return {"success": False, "error": "npm install failed", "diagnostics": diagnostics}

            # Save newly installed node_modules to Smart Cache
            if smart_caching and dep_hash and cache_nm and not cache_hit and dest_nm.exists():
                try:
                    cache_nm.parent.mkdir(parents=True, exist_ok=True)
                    if not cache_nm.exists():
                        shutil.copytree(dest_nm, cache_nm, dirs_exist_ok=True)
                        self.emit_log(f"[Smart Cache] Saved dependency footprint ({dep_hash}) to cache. Future builds will be instantaneous!", "all", detail=False)
                except Exception as ce:
                    logger.warning(f"Could not persist to smart cache: {ce}")

            self.emit_progress(50, "npm install complete. Compiling project...")

            # Auto-configure Next.js static export when safe
            injected_export = self.prepare_nextjs_workspace(work_dir, project_type)

            # Run npm run build
            self.emit_log("\n> npm run build", "build", detail=False)
            build_proc = job_manager.create_process_in_job(
                "npm run build",
                cwd=str(work_dir),
                env=env,
                job_id=project_id
            )

            build_logs_tail: List[str] = []
            for line in build_proc.stdout:
                if self.stop_requested:
                    break
                stripped = line.strip()
                if stripped:
                    build_logs_tail.append(stripped)
                    self.emit_log(stripped, "build", detail=True)

            build_proc.wait()
            if self.stop_requested:
                return {"success": False, "error": "Build cancelled"}

            # Fallback: if injected static export failed on Next.js, revert and try standard build
            if build_proc.returncode != 0 and injected_export:
                self.emit_log("\n[Next.js Optimizer] Static export unavailable for dynamic routes; falling back to standard Next.js build...", "build", detail=False)
                for cfg in ["next.config.ts", "next.config.mjs", "next.config.js"]:
                    cfg_path = work_dir / cfg
                    if cfg_path.exists():
                        try:
                            c = cfg_path.read_text(encoding="utf-8", errors="replace")
                            c = c.replace("output: 'export',", "")
                            c = c.replace("output: 'export'", "")
                            cfg_path.write_text(c, encoding="utf-8")
                        except Exception:
                            pass
                build_logs_tail = []
                build_proc = job_manager.create_process_in_job(
                    "npm run build",
                    cwd=str(work_dir),
                    env=env,
                    job_id=project_id
                )
                for line in build_proc.stdout:
                    if self.stop_requested:
                        break
                    stripped = line.strip()
                    if stripped:
                        build_logs_tail.append(stripped)
                        self.emit_log(stripped, "build", detail=True)
                build_proc.wait()
                if self.stop_requested:
                    return {"success": False, "error": "Build cancelled"}

            if build_proc.returncode != 0:
                self.emit_log(f"\n[Error] npm run build failed with exit code {build_proc.returncode}", "error", detail=False)
                diagnostics = self.diagnose_build_failure(work_dir, build_logs_tail, "Project Compilation")
                self.emit_diagnostics("Project Compilation", diagnostics)
                self.emit_progress(0, "npm run build failed")
                return {"success": False, "error": "npm run build failed", "diagnostics": diagnostics}

            self.emit_progress(85, "Compilation finished. Locating output...")

            output_dir = self.locate_build_output(work_dir)
            if not output_dir or not output_dir.exists():
                self.emit_log("[Error] Could not find build output directory (dist, build, out, .next)", "error")
                self.emit_progress(0, "Build output not found")
                return {"success": False, "error": "Build output not found"}

            self.emit_log(f"Located output directory: {output_dir.name}", "all")

            # Store Build Output
            safe_name = re.sub(r"[^a-zA-Z0-9_-]", "_", project_name)
            target_storage_dir = TEMP_DIR if is_temp_build else BUILDS_DIR
            final_build_dir = target_storage_dir / f"{safe_name}_{project_id}"
            
            if final_build_dir.exists():
                shutil.rmtree(final_build_dir, ignore_errors=True)
            
            # Exclude compiler cache/trace ONLY at build root (never delete node_modules/next/dist/trace!)
            def _copy_ignore(dirpath: str, names: List[str]) -> List[str]:
                ignored = []
                is_root = Path(dirpath).resolve() == output_dir.resolve()
                in_nm = "node_modules" in Path(dirpath).parts
                for n in names:
                    if n.endswith((".pack", ".map", ".tsbuildinfo")) or n == ".cache":
                        ignored.append(n)
                    elif is_root and n in ("cache", "diagnostics", "trace"):
                        ignored.append(n)
                    elif not in_nm and n == "cache":
                        ignored.append(n)
                return ignored

            shutil.copytree(output_dir, final_build_dir, ignore=_copy_ignore)

            # Copy public assets if not already present in output directory
            src_public = work_dir / "public"
            if src_public.exists() and src_public.is_dir():
                for item in src_public.iterdir():
                    dest_item = final_build_dir / item.name
                    if not dest_item.exists():
                        try:
                            if item.is_dir():
                                shutil.copytree(item, dest_item, dirs_exist_ok=True)
                            else:
                                shutil.copy2(item, dest_item)
                        except Exception:
                            pass

            # Next.js Standalone Prep: ensure standalone/.next/static and standalone/public exist
            standalone_dir = final_build_dir / "standalone"
            static_dir = final_build_dir / "static"
            if (standalone_dir / "server.js").exists():
                if static_dir.exists():
                    st_dest = standalone_dir / ".next" / "static"
                    st_dest.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copytree(static_dir, st_dest, dirs_exist_ok=True)
                if src_public.exists() and src_public.is_dir():
                    shutil.copytree(src_public, standalone_dir / "public", dirs_exist_ok=True)
                self.emit_log("[Next.js Standalone] Bundled server.js + static assets for live SSR preview.", "all")

            # Next.js Static Export & Cloudflare Pages Harmonization:
            # If project is Next.js or output was .next/ lacking a root index.html:
            if not (final_build_dir / "index.html").exists():
                for cand in [
                    final_build_dir / "server" / "app" / "page.html",
                    final_build_dir / "server" / "app" / "index.html",
                    final_build_dir / "server" / "pages" / "index.html"
                ]:
                    if cand.exists() and cand.is_file():
                        shutil.copy2(cand, final_build_dir / "index.html")
                        self.emit_log(f"Configured root index.html from Next.js ({cand.name})", "all")
                        break

            # Map Next.js static assets to _next/static for Cloudflare Pages and preview server
            next_static_dir = final_build_dir / "_next" / "static"
            if static_dir.exists() and not next_static_dir.exists():
                next_static_dir.parent.mkdir(parents=True, exist_ok=True)
                shutil.copytree(static_dir, next_static_dir, dirs_exist_ok=True)
                self.emit_log("Configured Next.js _next/static asset route", "all")

            has_static_index = (final_build_dir / "index.html").exists()
            has_standalone = (standalone_dir / "server.js").exists()
            runtime_mode = "nextjs_standalone" if has_standalone else ("static" if has_static_index else "missing_index")

            if runtime_mode == "missing_index":
                self.emit_log("[Warning] No index.html or standalone server.js found in build output.", "error", detail=False)
                self.emit_diagnostics("Output Verification", [{
                    "title": "Index File Missing in Build Output",
                    "cause": "This project compiled into server-only Next.js artifacts without static HTML export or standalone server.js.",
                    "fix": "Add output: 'export' (for static hosting) or output: 'standalone' (for FlashX live SSR runtime) in next.config.* and rebuild."
                }])

            # Generate ZIP archive path
            zip_filename = f"{safe_name}_{project_id}.zip"
            final_zip_path = target_storage_dir / zip_filename
            if final_zip_path.exists():
                final_zip_path.unlink(missing_ok=True)

            # Save Metadata
            local_url = f"http://localhost:{port_a}/preview/{project_id}/"
            lan_url = f"http://{lan_ip}:{port_a}/preview/{project_id}/"

            metadata = {
                "id": project_id,
                "name": project_name,
                "type": project_type,
                "path": str(final_build_dir),
                "zip_path": str(final_zip_path),
                "is_temp": is_temp_build,
                "runtime_mode": runtime_mode,
                "status": "Ready" if runtime_mode != "missing_index" else "No Index HTML",
                "local_url": local_url,
                "lan_url": lan_url,
                "timestamp": time.time(),
                "created_at_readable": time.strftime("%Y-%m-%d %H:%M:%S")
            }

            builds = load_builds()
            # If overwrite, replace old item
            existing_idx = next((i for i, b in enumerate(builds) if b["id"] == project_id), None)
            if existing_idx is not None:
                builds[existing_idx] = metadata
            else:
                builds.insert(0, metadata)
            save_builds(builds)

            # Emit progress WITH project payload so frontend renders immediately with zero delay!
            self.emit_progress(100, f"{project_type} ready!", project=metadata)
            self.emit_log("\n--- Build Completed Successfully ---", "success")
            self.emit_log(f"Localhost Preview: {local_url}", "all")
            self.emit_log(f"LAN Preview: {lan_url}", "all")

            # Asynchronous Fast ZIP packaging
            self.emit_log("[Fast Packaging] Compressing build package in background...", "all")
            threading.Thread(
                target=fast_create_zip,
                args=(final_build_dir, final_zip_path, self.emit_log),
                daemon=True
            ).start()

            return {"success": True, "project": metadata}

        except Exception as e:
            logger.exception("Unexpected error in build")
            self.emit_log(f"\n[Fatal Error] {e}", "error")
            self.emit_progress(0, f"Error: {e}")
            return {"success": False, "error": str(e)}

        finally:
            self.current_build_id = None
            if "work_dir" in locals() and work_dir.exists():
                try:
                    dest_nm = work_dir / "node_modules"
                    if dest_nm.exists():
                        try:
                            os.rmdir(dest_nm)
                        except Exception:
                            pass
                    shutil.rmtree(work_dir, ignore_errors=True)
                except Exception:
                    pass

    def delete_build(self, project_id: str) -> bool:
        """Move build files to TRASH_DIR stage, record in undo stack, and update builds.json."""
        builds = load_builds()
        item_to_delete = None
        new_builds = []

        for b in builds:
            if b["id"] == project_id:
                item_to_delete = b
            else:
                new_builds.append(b)

        if not item_to_delete:
            return False

        build_path = item_to_delete.get("path")
        zip_path = item_to_delete.get("zip_path")

        # Release any running Next.js standalone server.js handle so Windows folder deletion/move never fails with WinError 32
        try:
            from preview_server import standalone_manager
            standalone_manager.stop_project(project_id)
        except Exception:
            pass

        staged_build_path = None
        staged_zip_path = None

        TRASH_DIR.mkdir(parents=True, exist_ok=True)

        # Stage directory to TRASH_DIR using instant O(1) move on same volume (avoids 20s freeze copying node_modules)
        if build_path and os.path.exists(build_path):
            folder_name = Path(build_path).name
            staged_build_path = TRASH_DIR / folder_name
            if staged_build_path.exists():
                shutil.rmtree(staged_build_path, ignore_errors=True)
            has_heavy_nm = (Path(build_path) / "standalone" / "node_modules").exists() or (Path(build_path) / "node_modules").exists()
            try:
                if has_heavy_nm:
                    # Instant move to TRASH_DIR for fast delete & instant Undo without hanging on 10,000+ node_modules files
                    shutil.move(str(build_path), str(staged_build_path))
                else:
                    shutil.copytree(build_path, str(staged_build_path), dirs_exist_ok=True)
                    try:
                        send2trash(os.path.abspath(str(build_path)))
                    except Exception:
                        shutil.rmtree(build_path, ignore_errors=True)
            except Exception as e:
                logger.warning(f"Fast trash staging fallback for {build_path}: {e}")
                shutil.rmtree(build_path, ignore_errors=True)

        if zip_path and os.path.exists(zip_path):
            zip_name = Path(zip_path).name
            staged_zip_path = TRASH_DIR / zip_name
            if staged_zip_path.exists():
                staged_zip_path.unlink(missing_ok=True)
            try:
                shutil.copy2(zip_path, str(staged_zip_path))
            except Exception as e:
                logger.warning(f"Could not copy zip to trash stage: {e}")

            try:
                abs_zp = os.path.abspath(str(zip_path))
                send2trash(abs_zp)
                logger.info(f"Successfully moved {abs_zp} to Windows Recycle Bin")
            except Exception as e:
                logger.warning(f"send2trash failed for {zip_path}: {e}")
                try:
                    os.unlink(zip_path)
                except Exception:
                    pass

        # Save to Undo history stack
        history_entry = {
            "metadata": dict(item_to_delete),
            "original_build_path": build_path,
            "original_zip_path": zip_path,
            "staged_build_path": str(staged_build_path) if staged_build_path else None,
            "staged_zip_path": str(staged_zip_path) if staged_zip_path else None
        }
        self.deleted_history.append(history_entry)
        self.redo_history.clear()

        save_builds(new_builds)
        return True

    def undo_delete(self) -> Optional[Dict[str, Any]]:
        """Restores the most recently deleted build folder and metadata back to BUILDS_DIR and builds.json."""
        if not self.deleted_history:
            return None
        entry = self.deleted_history.pop()
        restored_meta = entry["metadata"]
        staged_build = entry.get("staged_build_path")
        staged_zip = entry.get("staged_zip_path")
        orig_build = entry.get("original_build_path")
        orig_zip = entry.get("original_zip_path")

        # Physically restore folder from TRASH_DIR back to BUILDS_DIR
        if staged_build and os.path.exists(staged_build) and orig_build:
            dest_dir = Path(orig_build)
            if dest_dir.exists():
                shutil.rmtree(dest_dir, ignore_errors=True)
            try:
                shutil.move(staged_build, str(dest_dir))
            except Exception as e:
                logger.warning(f"Could not move back from trash stage: {e}")

        if staged_zip and os.path.exists(staged_zip) and orig_zip:
            dest_zip = Path(orig_zip)
            if dest_zip.exists():
                dest_zip.unlink(missing_ok=True)
            try:
                shutil.move(staged_zip, str(dest_zip))
            except Exception as e:
                logger.warning(f"Could not move back zip from trash stage: {e}")

        builds = load_builds()
        builds = [b for b in builds if b["id"] != restored_meta["id"]]
        builds.insert(0, restored_meta)
        save_builds(builds)
        self.redo_history.append(entry)
        return restored_meta

    def redo_delete(self) -> Optional[Dict[str, Any]]:
        """Re-applies deletion for previously undone build (moves folder back to trash stage)."""
        if not self.redo_history:
            return None
        entry = self.redo_history.pop()
        restored_meta = entry["metadata"]
        staged_build = entry.get("staged_build_path")
        staged_zip = entry.get("staged_zip_path")
        orig_build = entry.get("original_build_path")
        orig_zip = entry.get("original_zip_path")

        if orig_build and os.path.exists(orig_build) and staged_build:
            dest_stage = Path(staged_build)
            if dest_stage.exists():
                shutil.rmtree(dest_stage, ignore_errors=True)
            try:
                shutil.copytree(orig_build, str(dest_stage), dirs_exist_ok=True)
            except Exception as e:
                logger.warning(f"Could not copy to stage on redo: {e}")
            try:
                send2trash(os.path.abspath(str(orig_build)))
                logger.info(f"Redo moved {orig_build} to Windows Recycle Bin")
            except Exception as e:
                shutil.rmtree(orig_build, ignore_errors=True)

        if orig_zip and os.path.exists(orig_zip) and staged_zip:
            dest_stage_zip = Path(staged_zip)
            if dest_stage_zip.exists():
                dest_stage_zip.unlink(missing_ok=True)
            try:
                shutil.copy2(orig_zip, str(dest_stage_zip))
            except Exception as e:
                logger.warning(f"Could not copy zip to stage on redo: {e}")
            try:
                send2trash(os.path.abspath(str(orig_zip)))
                logger.info(f"Redo moved {orig_zip} to Windows Recycle Bin")
            except Exception as e:
                try:
                    os.unlink(orig_zip)
                except Exception:
                    pass

        builds = load_builds()
        builds = [b for b in builds if b["id"] != restored_meta["id"]]
        save_builds(builds)
        self.deleted_history.append(entry)
        return restored_meta

    def scan_unindexed_builds(self) -> List[Dict[str, Any]]:
        """
        Scans BUILDS_DIR for folders that exist on disk but are missing from builds.json.
        This detects projects restored from Windows Recycle Bin or copied manually into Builds.
        """
        builds = load_builds()
        indexed_paths = {Path(b.get("path", "")).resolve() for b in builds}
        unindexed = []

        if not BUILDS_DIR.exists():
            return []

        for item in BUILDS_DIR.iterdir():
            if item.is_dir() and item.resolve() not in indexed_paths:
                # Check if it has an index.html or package.json
                has_index = (item / "index.html").exists() or any(item.glob("**/index.html"))
                has_pkg = (item / "package.json").exists()
                if has_index or has_pkg:
                    folder_name = item.name
                    clean_name = folder_name.rsplit("_", 1)[0] if "_" in folder_name else folder_name
                    mtime = item.stat().st_mtime
                    unindexed.append({
                        "folder_name": folder_name,
                        "name": clean_name,
                        "path": str(item),
                        "has_index": bool(has_index),
                        "mtime": mtime,
                        "date_readable": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(mtime))
                    })

        return unindexed

    def restore_unindexed_build(self, folder_name: str) -> Optional[Dict[str, Any]]:
        """Restores an unindexed build folder back into builds.json with active preview URLs."""
        target_dir = BUILDS_DIR / folder_name
        if not target_dir.exists() or not target_dir.is_dir():
            return None

        settings = load_settings()
        port_a = settings.get("port_a", 4466)
        lan_ip = get_lan_ip()

        parts = folder_name.rsplit("_", 1)
        if len(parts) == 2 and (parts[1].startswith("id-") or parts[1] == "temp_workspace"):
            proj_name = parts[0]
            proj_id = parts[1]
        else:
            proj_name = folder_name
            proj_id = f"id-{''.join(random.choices(string.ascii_lowercase + string.digits, k=8))}"

        project_type = self.detect_project_type(target_dir)
        zip_path = BUILDS_DIR / f"{folder_name}.zip"

        local_url = f"http://localhost:{port_a}/preview/{proj_id}/"
        lan_url = f"http://{lan_ip}:{port_a}/preview/{proj_id}/"

        metadata = {
            "id": proj_id,
            "name": proj_name,
            "type": project_type,
            "path": str(target_dir),
            "zip_path": str(zip_path) if zip_path.exists() else "",
            "is_temp": False,
            "status": "Ready",
            "local_url": local_url,
            "lan_url": lan_url,
            "timestamp": time.time(),
            "created_at_readable": time.strftime("%Y-%m-%d %H:%M:%S")
        }

        builds = load_builds()
        builds = [b for b in builds if b["id"] != proj_id]
        builds.insert(0, metadata)
        save_builds(builds)
        return metadata

    def rename_build(self, project_id: str, new_name: str) -> bool:
        """Rename project display name in builds metadata."""
        if not new_name.strip():
            return False
        builds = load_builds()
        updated = False
        for b in builds:
            if b["id"] == project_id:
                b["name"] = new_name.strip()
                updated = True
                break
        if updated:
            save_builds(builds)
        return updated

    def toggle_build_persistence(self, project_id: str, is_temp: bool) -> Optional[Dict[str, Any]]:
        """
        Toggle per-project persistence between Always Keep (is_temp=False) and Auto-Clean (is_temp=True).
        When promoting a Temp build to Always Keep, moves its output from TEMP_DIR to BUILDS_DIR.
        """
        builds = load_builds()
        target = next((b for b in builds if b["id"] == project_id), None)
        if not target:
            return None

        old_path = Path(target.get("path", ""))
        old_zip = Path(target.get("zip_path", "")) if target.get("zip_path") else None

        if not is_temp and target.get("is_temp", False):
            # Promote from Temp to Persistent Builds
            new_id = f"id-{''.join(random.choices(string.ascii_lowercase + string.digits, k=8))}"
            safe_name = re.sub(r'[^a-zA-Z0-9_-]', '_', target.get("name", "Project"))
            new_dir = BUILDS_DIR / f"{safe_name}_{new_id}"
            new_zip = BUILDS_DIR / f"{safe_name}_{new_id}.zip"

            if old_path.exists():
                shutil.copytree(old_path, new_dir, dirs_exist_ok=True)
                target["path"] = str(new_dir)
            if old_zip and old_zip.exists():
                shutil.copy2(old_zip, new_zip)
                target["zip_path"] = str(new_zip)
            elif new_dir.exists():
                threading.Thread(target=fast_create_zip, args=(new_dir, new_zip), daemon=True).start()
                target["zip_path"] = str(new_zip)

            settings = load_settings()
            port_a = settings.get("port_a", 4466)
            lan_ip = get_lan_ip()
            target["id"] = new_id
            target["local_url"] = f"http://localhost:{port_a}/preview/{new_id}/"
            target["lan_url"] = f"http://{lan_ip}:{port_a}/preview/{new_id}/"

        target["is_temp"] = is_temp
        save_builds(builds)
        return target

build_manager = BuildManager()
