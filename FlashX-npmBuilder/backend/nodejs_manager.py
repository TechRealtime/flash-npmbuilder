import os
import sys
import re
import json
import urllib.request
import subprocess
import threading
import time
import logging
from pathlib import Path
from typing import Optional, Tuple, Callable

from config import TEMP_DIR, CONFIG_DIR

logger = logging.getLogger("FlashX.NodeManager")

class NodeManager:
    def __init__(self):
        self.local_version: Optional[str] = None
        self.latest_version: Optional[str] = None
        self.is_downloading: bool = False
        self.download_progress: int = 0
        self.download_error: Optional[str] = None
        self.last_check_time: float = 0
        self._bg_thread: Optional[threading.Thread] = None
        self._cache_file = CONFIG_DIR / "node_cache.json"
        self._load_cache()

    def _load_cache(self):
        try:
            if self._cache_file.exists():
                with open(self._cache_file, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    self.local_version = data.get("local_version")
                    self.latest_version = data.get("latest_version")
                    self.last_check_time = data.get("last_check_time", 0)
        except Exception:
            pass

    def _save_cache(self):
        try:
            CONFIG_DIR.mkdir(parents=True, exist_ok=True)
            with open(self._cache_file, "w", encoding="utf-8") as f:
                json.dump({
                    "local_version": self.local_version,
                    "latest_version": self.latest_version,
                    "last_check_time": self.last_check_time
                }, f)
        except Exception:
            pass

    def refresh_windows_path_environment(self):
        """
        Refreshes current process os.environ['PATH'] from the Windows Registry
        and standard installation folders so newly installed Node.js/npm is detected instantly
        without requiring a system reboot.
        """
        if sys.platform != "win32":
            return
        try:
            import winreg
            system_path = ""
            user_path = ""
            try:
                with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment") as k:
                    system_path = winreg.QueryValueEx(k, "Path")[0]
            except Exception:
                pass
            try:
                with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Environment") as k:
                    user_path = winreg.QueryValueEx(k, "Path")[0]
            except Exception:
                pass

            seen = set()
            parts = []
            # Proactively append standard Node.js & npm locations
            default_node_dirs = [
                r"C:\Program Files\nodejs",
                r"C:\Program Files (x86)\nodejs",
                os.path.expandvars(r"%APPDATA%\npm"),
                os.path.expandvars(r"%LOCALAPPDATA%\Programs\nodejs")
            ]
            for p in default_node_dirs:
                if os.path.exists(p) and p.lower() not in seen:
                    parts.append(p)
                    seen.add(p.lower())

            combined = f"{user_path};{system_path};{os.environ.get('PATH', '')}"
            for item in combined.split(";"):
                clean = item.strip()
                if clean and clean.lower() not in seen:
                    seen.add(clean.lower())
                    parts.append(clean)

            os.environ["PATH"] = ";".join(parts)
        except Exception as ex:
            logger.warning(f"Could not refresh PATH environment: {ex}")

    def ensure_windows_execution_policy(self):
        """
        Ensures PowerShell ExecutionPolicy for CurrentUser is configured to RemoteSigned,
        preventing 'running scripts is disabled on this system' errors with npm.ps1 / vite.ps1.
        """
        if sys.platform != "win32":
            return
        try:
            startupinfo = subprocess.STARTUPINFO()
            startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW
            res = subprocess.run(
                ["powershell", "-NoProfile", "-Command", "Get-ExecutionPolicy -Scope CurrentUser"],
                capture_output=True,
                text=True,
                startupinfo=startupinfo,
                timeout=4
            )
            policy = (res.stdout or "").strip()
            if policy in ("Restricted", "Undefined", ""):
                # Check machine policy as well
                res_mach = subprocess.run(
                    ["powershell", "-NoProfile", "-Command", "Get-ExecutionPolicy"],
                    capture_output=True,
                    text=True,
                    startupinfo=startupinfo,
                    timeout=4
                )
                mach_policy = (res_mach.stdout or "").strip()
                if mach_policy in ("Restricted", "Undefined", ""):
                    logger.info(f"PowerShell ExecutionPolicy is {policy or mach_policy}. Configuring RemoteSigned for CurrentUser...")
                    set_cmd = ["powershell", "-NoProfile", "-Command", "Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser -Force"]
                    subprocess.run(set_cmd, capture_output=True, text=True, startupinfo=startupinfo, timeout=5)
                    logger.info("PowerShell ExecutionPolicy configured to RemoteSigned successfully.")
        except Exception as ex:
            logger.warning(f"Could not verify/set PowerShell execution policy: {ex}")

    def ensure_environment_ready(self):
        """Runs pre-flight system fixes: environment PATH refresh and execution policy configuration."""
        self.refresh_windows_path_environment()
        self.ensure_windows_execution_policy()

    def get_local_version(self) -> Optional[str]:
        """Detect locally installed Node.js version."""
        self.refresh_windows_path_environment()
        try:
            startupinfo = None
            if sys.platform == "win32":
                startupinfo = subprocess.STARTUPINFO()
                startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW
            res = subprocess.run(
                ["node", "--version"],
                capture_output=True,
                text=True,
                startupinfo=startupinfo,
                timeout=3
            )
            out = res.stdout.strip()
            if out.startswith("v"):
                self.local_version = out
                self._save_cache()
                return out
        except Exception:
            pass
        self.local_version = None
        return None

    def get_latest_version(self) -> Optional[str]:
        """Fetch latest stable Node.js release from official nodejs.org API."""
        try:
            req = urllib.request.Request(
                "https://nodejs.org/dist/index.json",
                headers={"User-Agent": "FlashX/1.5"}
            )
            with urllib.request.urlopen(req, timeout=5) as response:
                data = json.loads(response.read().decode("utf-8"))
                if data and len(data) > 0:
                    for entry in data:
                        ver = entry.get("version", "")
                        if ver and not re.search(r'-(alpha|beta|rc|nightly|test)', ver, re.IGNORECASE):
                            self.latest_version = ver
                            self.last_check_time = time.time()
                            self._save_cache()
                            return ver
        except Exception as e:
            logger.warning(f"Could not check latest Node.js version: {e}")
        return self.latest_version

    @staticmethod
    def parse_version_tuple(v_str: str) -> Tuple[int, ...]:
        clean = v_str.lstrip("v").strip()
        parts = clean.split(".")
        nums = []
        for p in parts:
            try:
                nums.append(int(p))
            except ValueError:
                nums.append(0)
        return tuple(nums)

    def is_update_available(self) -> bool:
        """Check if an update is available comparing local vs latest."""
        if not self.local_version or not self.latest_version:
            return False
        local_t = self.parse_version_tuple(self.local_version)
        latest_t = self.parse_version_tuple(self.latest_version)
        return latest_t > local_t

    def check_all(self, fast: bool = False) -> dict:
        if fast:
            if not self.local_version:
                self.get_local_version()
            if not self.latest_version or (time.time() - self.last_check_time > 3600):
                threading.Thread(target=self.get_latest_version, daemon=True).start()
        else:
            self.get_local_version()
            self.get_latest_version()

        update_avail = self.is_update_available()
        return {
            "installed": self.local_version is not None,
            "local_version": self.local_version,
            "latest_version": self.latest_version,
            "update_available": update_avail,
            "is_downloading": self.is_downloading,
            "download_progress": self.download_progress,
            "download_error": self.download_error,
        }

    def download_and_install(self, progress_callback: Optional[Callable[[int], None]] = None) -> bool:
        """
        Directly downloads official Node.js 64-bit Windows MSI installer
        with progress and executes the installer.
        """
        if self.is_downloading:
            return False

        self.download_error = None
        if not self.latest_version:
            self.get_latest_version()
        version = self.latest_version or "v22.14.0"
        if not version.startswith("v"):
            version = "v" + version

        # 64-bit Windows MSI URL
        msi_url = f"https://nodejs.org/dist/{version}/node-{version}-x64.msi"
        target_msi = TEMP_DIR / f"node-{version}-x64.msi"

        self.is_downloading = True
        self.download_progress = 0

        def _download_thread():
            try:
                TEMP_DIR.mkdir(parents=True, exist_ok=True)
                logger.info(f"Downloading Node.js installer from {msi_url}")

                def _reporthook(count, block_size, total_size):
                    if total_size > 0:
                        pct = int((count * block_size * 100) / total_size)
                        pct = min(100, pct)
                        self.download_progress = pct
                        if progress_callback:
                            try:
                                progress_callback(pct)
                            except Exception:
                                pass

                urllib.request.urlretrieve(msi_url, str(target_msi), reporthook=_reporthook)

                self.download_progress = 100
                if progress_callback:
                    progress_callback(100)

                logger.info(f"Node.js installer downloaded to {target_msi}. Launching setup...")
                if sys.platform == "win32":
                    os.startfile(str(target_msi))
                else:
                    subprocess.Popen(["msiexec", "/i", str(target_msi)])

            except Exception as ex:
                logger.error(f"Error downloading Node.js: {ex}")
                self.download_error = str(ex)
            finally:
                self.is_downloading = False

        threading.Thread(target=_download_thread, daemon=True).start()
        return True

    def prompt_install_if_missing(self):
        """If Node.js is not installed, prompt user on Windows with a native dialog to download and install."""
        info = self.check_all()
        if not info.get("installed") and sys.platform == "win32":
            def _ask():
                try:
                    import ctypes
                    user32 = ctypes.windll.user32
                    latest = info.get("latest_version") or "Latest LTS"
                    res = user32.MessageBoxW(
                        0,
                        f"Node.js runtime was not detected on this computer.\n\n"
                        f"FlashX npmBuilder requires Node.js to install dependencies and run offline preview.\n\n"
                        f"Would you like to download and launch the official Node.js installer ({latest}) now?",
                        "FlashX npmBuilder - Node.js Required",
                        0x4 | 0x30
                    )
                    if res == 6:  # IDYES
                        self.download_and_install()
                        user32.MessageBoxW(
                            0,
                            "Downloading official Node.js installer in the background.\n"
                            "The setup wizard will appear as soon as the download finishes.",
                            "FlashX npmBuilder - Downloading Node.js",
                            0x0 | 0x40
                        )
                except Exception as e:
                    logger.warning(f"Error prompting for Node.js install: {e}")

            threading.Thread(target=_ask, daemon=True).start()

    def start_background_monitoring(self, interval_seconds: int = 1800):
        """Runs periodic version checking every 30 minutes in background."""
        def _monitor():
            while True:
                try:
                    self.check_all()
                except Exception:
                    pass
                time.sleep(interval_seconds)

        self._bg_thread = threading.Thread(target=_monitor, daemon=True)
        self._bg_thread.start()

node_manager = NodeManager()
