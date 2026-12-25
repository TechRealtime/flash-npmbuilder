import os
import sys
import json
import webbrowser
import threading
from pathlib import Path
from typing import Optional

# Prevent crash when spawned without console in Windows
if sys.stdout is None:
    sys.stdout = open(os.devnull, "w", encoding="utf-8")
if sys.stderr is None:
    sys.stderr = open(os.devnull, "w", encoding="utf-8")
if sys.stdin is None:
    sys.stdin = open(os.devnull, "r", encoding="utf-8")

# Windows Taskbar Grouping & High DPI awareness
if sys.platform == "win32":
    try:
        import ctypes
        try:
            ctypes.windll.shcore.SetProcessDpiAwareness(1)
        except Exception:
            ctypes.windll.user32.SetProcessDPIAware()
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("FlashX.npmBuilder.Manager.1.1")
    except Exception:
        pass

import webview
from config import load_settings, save_settings, LOG_FILE, get_icon_path, SESSION_FILE
from job_manager import job_manager
from nodejs_manager import node_manager
from tray import set_windows_autostart


class ManagerApi:
    def __init__(self, port_a: int, port_b: int, lan_ip: str):
        self.port_a = port_a
        self.port_b = port_b
        self.lan_ip = lan_ip
        self.window = None

    def set_window(self, window):
        self.window = window

    def get_state(self):
        # Fast non-blocking load: uses local cached status instantly
        settings = load_settings()
        node_info = node_manager.check_all(fast=True)
        return {
            "port_a": self.port_a,
            "port_b": self.port_b,
            "lan_ip": self.lan_ip,
            "node_info": node_info,
            "settings": settings
        }

    def copy_to_clipboard(self, text: str):
        try:
            import win32clipboard
            win32clipboard.OpenClipboard()
            win32clipboard.EmptyClipboard()
            win32clipboard.SetClipboardText(str(text), win32clipboard.CF_UNICODETEXT)
            win32clipboard.CloseClipboard()
            return True
        except Exception:
            return False

    def open_dashboard(self):
        try:
            webbrowser.open(f"http://localhost:{self.port_a}/")
            return True
        except Exception:
            return False

    def open_log_file(self):
        try:
            if LOG_FILE.exists():
                os.startfile(str(LOG_FILE))
                return True
        except Exception:
            pass
        return False

    def kill_node_processes(self):
        try:
            killed = job_manager.kill_all_node_processes()
            return killed
        except Exception:
            return 0

    def refresh_node_status(self):
        # Full refresh when user explicitly clicks Refresh Status
        return node_manager.check_all(fast=False)

    def start_node_update(self):
        def _on_progress(pct):
            if self.window:
                try:
                    self.window.evaluate_js(f"window.onNodeDownloadProgress({pct});")
                except Exception:
                    pass

        def _worker():
            node_manager.download_and_install(progress_callback=_on_progress)

        threading.Thread(target=_worker, daemon=True).start()
        return True

    def set_preference(self, key: str, value: bool):
        try:
            settings = load_settings()
            settings[key] = bool(value)
            save_settings(settings)
            if key == "start_with_windows":
                set_windows_autostart(bool(value))
            return True
        except Exception:
            return False

    def toggle_logs_panel(self, is_open: bool):
        """Dynamically expands or collapses the window width to reveal the side logs panel cleanly."""
        if not self.window:
            return
        try:
            import ctypes
            user32 = ctypes.windll.user32
            screen_w = user32.GetSystemMetrics(0)  # SM_CXSCREEN

            cur_x = self.window.x
            cur_y = self.window.y

            if is_open:
                target_w = 900
                target_h = 550
                # If window extends past right edge of screen, move left so it remains fully visible
                if cur_x + target_w > screen_w:
                    new_x = max(10, screen_w - target_w - 20)
                    self.window.move(new_x, cur_y)
                self.window.resize(target_w, target_h)
            else:
                target_w = 500
                target_h = 550
                self.window.resize(target_w, target_h)
        except Exception:
            pass

    def minimize_window(self):
        if self.window:
            self.window.minimize()

    def close_window(self):
        if self.window:
            self.window.destroy()


def setup_native_taskbar_icon():
    """Safely notifies Windows shell / taskbar of the application icon using non-blocking Win32 calls."""
    try:
        icon_path = get_icon_path()
        if not icon_path or not icon_path.exists() or sys.platform != "win32":
            return

        import ctypes
        user32 = ctypes.windll.user32
        WM_SETICON = 0x0080
        ICON_SMALL = 0
        ICON_BIG = 1
        IMAGE_ICON = 1
        LR_LOADFROMFILE = 0x00000010
        LR_DEFAULTSIZE = 0x00000040

        h_icon = user32.LoadImageW(
            None,
            str(icon_path),
            IMAGE_ICON,
            0, 0,
            LR_LOADFROMFILE | LR_DEFAULTSIZE
        )

        if h_icon:
            for title in ["FlashX npmBuilder Manager", "FlashX npmBuilder Engine Manager"]:
                hwnd = user32.FindWindowW(None, title)
                if hwnd:
                    # PostMessageW is non-blocking (asynchronous) - posts to the queue and returns immediately
                    user32.PostMessageW(hwnd, WM_SETICON, ICON_BIG, h_icon)
                    user32.PostMessageW(hwnd, WM_SETICON, ICON_SMALL, h_icon)
                    break
    except Exception:
        pass


def launch_webview_gui(port_a: int = 4466, port_b: int = 4477, lan_ip: str = "127.0.0.1"):
    # Read active session ports if available
    if SESSION_FILE.exists():
        try:
            with open(SESSION_FILE, "r", encoding="utf-8") as f:
                sdata = json.load(f)
                port_a = sdata.get("port_a", port_a)
                port_b = sdata.get("port_b", port_b)
                lan_ip = sdata.get("lan_ip", lan_ip)
        except Exception:
            pass

    backend_dir = Path(__file__).resolve().parent
    html_path = backend_dir / "gui_web" / "index.html"

    # Single-instance check: if already open, restore to foreground immediately
    if sys.platform == "win32":
        try:
            import ctypes
            user32 = ctypes.windll.user32
            for title in ["FlashX npmBuilder Manager", "FlashX npmBuilder Engine Manager"]:
                hwnd = user32.FindWindowW(None, title)
                if hwnd:
                    user32.ShowWindow(hwnd, 9)  # SW_RESTORE
                    user32.SetForegroundWindow(hwnd)
                    sys.exit(0)
        except Exception:
            pass

    api = ManagerApi(port_a, port_b, lan_ip)
    icon_path = get_icon_path()
    icon_str = str(icon_path.resolve()) if icon_path and icon_path.exists() else None

    # Base compact window: 500px width, 550px height
    window = webview.create_window(
        title="FlashX npmBuilder Manager",
        url=str(html_path.resolve()),
        js_api=api,
        width=500,
        height=550,
        resizable=False,
        frameless=True,
        easy_drag=True,
        background_color="#f3f3f3"
    )
    api.set_window(window)

    # Post taskbar icon asynchronously after DOM is ready
    window.events.loaded += lambda: threading.Thread(target=setup_native_taskbar_icon, daemon=True).start()

    webview.start(icon=icon_str, gui="winforms", debug=False)


if __name__ == "__main__":
    launch_webview_gui()
