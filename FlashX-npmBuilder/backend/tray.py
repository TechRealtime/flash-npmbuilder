import os
import sys
import threading
import webbrowser
import logging
from pathlib import Path
from typing import Optional, Callable
from PIL import Image

import pystray
from pystray import MenuItem as item

from config import load_settings, save_settings, load_builds, get_icon_path
from job_manager import job_manager
from nodejs_manager import node_manager

logger = logging.getLogger("FlashX.Tray")

def set_windows_autostart(enable: bool):
    """Enable or disable Windows startup registry key."""
    if sys.platform != "win32":
        return
    try:
        import winreg
        key_path = r"Software\Microsoft\Windows\CurrentVersion\Run"
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key_path, 0, winreg.KEY_SET_VALUE) as key:
            if enable:
                app_path = sys.executable
                if not getattr(sys, 'frozen', False):
                    main_py = os.path.abspath(os.path.join(os.path.dirname(__file__), "main.py"))
                    app_cmd = f'"{app_path}" "{main_py}"'
                else:
                    app_cmd = f'"{app_path}"'
                winreg.SetValueEx(key, "FlashX npmBuilder", 0, winreg.REG_SZ, app_cmd)
                # Clean up legacy registry key if present
                try:
                    winreg.DeleteValue(key, "SkyNode")
                except FileNotFoundError:
                    pass
            else:
                for key_name in ["FlashX npmBuilder", "SkyNode"]:
                    try:
                        winreg.DeleteValue(key, key_name)
                    except FileNotFoundError:
                        pass
    except Exception as e:
        logger.warning(f"Failed to update Windows autostart registry: {e}")

def get_tray_icon_image() -> Image.Image:
    """Load high-res adaptive icon from main_app.ico."""
    try:
        ico_path = get_icon_path()
        if ico_path.exists():
            im = Image.open(str(ico_path))
            return im.resize((64, 64), Image.Resampling.LANCZOS)
    except Exception as e:
        logger.warning(f"Could not load tray icon: {e}")
    # Fallback to high-contrast blue badge
    return Image.new("RGBA", (64, 64), (37, 99, 235, 255))

class FlashXTray:
    def __init__(self, port_a: int, port_b: int, gui_show_callback: Optional[Callable] = None, on_exit_callback: Optional[Callable] = None):
        self.port_a = port_a
        self.port_b = port_b
        self.gui_show_callback = gui_show_callback
        self.on_exit_callback = on_exit_callback
        self.icon: Optional[pystray.Icon] = None
        self._thread: Optional[threading.Thread] = None
        self._running = False

    def open_dashboard(self):
        try:
            webbrowser.open(f"http://localhost:{self.port_a}/")
        except Exception as e:
            logger.warning(f"Error opening dashboard: {e}")

    def show_desktop_gui(self):
        try:
            if self.gui_show_callback:
                self.gui_show_callback()
        except Exception as e:
            logger.warning(f"Error showing desktop GUI: {e}")

    def check_node_version_action(self):
        def _check():
            try:
                info = node_manager.check_all()
                if sys.platform == "win32":
                    import ctypes
                    user32 = ctypes.windll.user32
                    # MB_OK = 0x0, MB_YESNO = 0x4, MB_ICONINFORMATION = 0x40, MB_ICONQUESTION = 0x20, MB_ICONWARNING = 0x30, IDYES = 6
                    if not info.get("installed"):
                        latest = info.get("latest_version") or "Latest LTS"
                        res = user32.MessageBoxW(
                            0,
                            f"Node.js is not currently installed on your PC.\n\nLatest available release: {latest}\n\nWould you like to download and launch the installer now?",
                            "FlashX npmBuilder - Node.js Setup",
                            0x4 | 0x30
                        )
                        if res == 6:  # IDYES
                            node_manager.download_and_install()
                            user32.MessageBoxW(
                                0,
                                "Downloading official Node.js installer in the background.\nThe installer wizard will appear momentarily.",
                                "FlashX npmBuilder - Node.js Download",
                                0x0 | 0x40
                            )
                    elif info.get("update_available"):
                        local_v = info.get("local_version", "Unknown")
                        latest_v = info.get("latest_version", "Unknown")
                        res = user32.MessageBoxW(
                            0,
                            f"A newer version of Node.js is available!\n\nCurrent Version: {local_v}\nLatest Available: {latest_v}\n\nWould you like to download and launch the update installer now?",
                            "FlashX npmBuilder - Node.js Update Available",
                            0x4 | 0x20
                        )
                        if res == 6:  # IDYES
                            node_manager.download_and_install()
                            user32.MessageBoxW(
                                0,
                                "Downloading Node.js update in the background.\nThe installer wizard will appear momentarily.",
                                "FlashX npmBuilder - Node.js Update",
                                0x0 | 0x40
                            )
                    else:
                        local_v = info.get("local_version", "Installed")
                        user32.MessageBoxW(
                            0,
                            f"Node.js is Already Updated to the Latest Version!\n\nCurrent Version: {local_v}\nLatest Release: {info.get('latest_version') or local_v}",
                            "FlashX npmBuilder - Node.js Status",
                            0x0 | 0x40
                        )
                else:
                    if self.icon:
                        if info.get("update_available"):
                            self.icon.notify("Node.js Update Available", f"A new version ({info['latest_version']}) is available.")
                        else:
                            self.icon.notify("Node.js Up to Date", "Already updated to the latest version.")
            except Exception as e:
                logger.warning(f"Error checking node version: {e}")

        threading.Thread(target=_check, daemon=True).start()

    def toggle_autostart(self, icon, item):
        try:
            settings = load_settings()
            new_state = not settings.get("start_with_windows", False)
            settings["start_with_windows"] = new_state
            save_settings(settings)
            set_windows_autostart(new_state)
        except Exception as e:
            logger.warning(f"Error toggling autostart: {e}")

    def is_autostart_checked(self, item):
        settings = load_settings()
        return settings.get("start_with_windows", False)

    def toggle_hide_to_tray(self, icon, item):
        try:
            settings = load_settings()
            new_state = not settings.get("hide_to_tray", True)
            settings["hide_to_tray"] = new_state
            save_settings(settings)
        except Exception as e:
            logger.warning(f"Error toggling hide_to_tray: {e}")

    def is_hide_to_tray_checked(self, item):
        settings = load_settings()
        return settings.get("hide_to_tray", True)

    def emergency_kill_node(self):
        try:
            killed = job_manager.kill_all_node_processes()
            if self.icon:
                self.icon.notify("Emergency Kill Triggered", f"Terminated {killed} Node.js process(es).")
        except Exception as e:
            logger.warning(f"Error in emergency kill: {e}")

    def get_builds_count_text(self, item):
        try:
            builds = load_builds()
            return f"Stored Builds: {len(builds)}"
        except Exception:
            return "Stored Builds: 0"

    def get_ports_text(self, item):
        return f"Active Ports: {self.port_a}, {self.port_b}"

    def exit_app(self, icon, item):
        self._running = False
        try:
            if self.icon:
                self.icon.stop()
        except Exception:
            pass

        job_manager.kill_all_node_processes()

        if self.on_exit_callback:
            try:
                self.on_exit_callback()
            except Exception:
                pass
        os._exit(0)

    def run(self):
        menu = pystray.Menu(
            item("FlashX npmBuilder: Online", None, enabled=False),
            item(self.get_ports_text, None, enabled=False),
            pystray.Menu.SEPARATOR,
            item("Open Web Dashboard", lambda icon, item: self.open_dashboard(), default=True),
            item("Open Desktop Service GUI", lambda icon, item: self.show_desktop_gui()),
            item("Check Node.js Update", lambda icon, item: self.check_node_version_action()),
            pystray.Menu.SEPARATOR,
            item(self.get_builds_count_text, None, enabled=False),
            item("Emergency Kill All Node Processes", lambda icon, item: self.emergency_kill_node()),
            pystray.Menu.SEPARATOR,
            item("Start with Windows", self.toggle_autostart, checked=self.is_autostart_checked),
            item("Hide to Tray Instead of Closing", self.toggle_hide_to_tray, checked=self.is_hide_to_tray_checked),
            pystray.Menu.SEPARATOR,
            item("Quit FlashX npmBuilder", self.exit_app)
        )

        try:
            self.icon = pystray.Icon(
                "FlashX",
                get_tray_icon_image(),
                "FlashX npmBuilder",
                menu
            )
            self._running = True
            self.icon.run()
        except Exception as e:
            logger.warning(f"Pystray icon loop error: {e}")

    def start_background(self):
        if self._thread and self._thread.is_alive():
            return
        self._thread = threading.Thread(target=self.run, daemon=True)
        self._thread.start()

# Backward compatibility alias
SkyNodeTray = FlashXTray
