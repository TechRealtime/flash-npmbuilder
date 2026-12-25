import os
import sys

# Ensure sys.path includes backend directory
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# Prevent crash when spawned without console in Windows
if sys.stdout is None:
    sys.stdout = open(os.devnull, "w", encoding="utf-8")
if sys.stderr is None:
    sys.stderr = open(os.devnull, "w", encoding="utf-8")
if sys.stdin is None:
    sys.stdin = open(os.devnull, "r", encoding="utf-8")

import json
import webbrowser
import threading
import tkinter as tk
from tkinter import ttk, messagebox
from pathlib import Path
from typing import Optional
from PIL import Image, ImageTk, ImageDraw

from config import (
    load_settings, save_settings, LOG_FILE, get_app_data_root, get_icon_path
)
from job_manager import job_manager
from nodejs_manager import node_manager

# Stable High DPI awareness on Windows
if sys.platform == "win32":
    try:
        import ctypes
        try:
            # Value 1 = PROCESS_SYSTEM_DPI_AWARE
            ctypes.windll.shcore.SetProcessDpiAwareness(1)
        except Exception:
            ctypes.windll.user32.SetProcessDPIAware()
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("FlashX.npmBuilder.Manager.1.5")
    except Exception:
        pass


def create_checkbox_icons():
    """Generates crisp high-DPI custom checkbox icons matching the modern dark-accent design."""
    size = 18
    # Unchecked icon: clean rounded border, white fill
    im_un = Image.new("RGBA", (size, size), (255, 255, 255, 0))
    d_un = ImageDraw.Draw(im_un)
    d_un.rounded_rectangle([1, 1, size - 2, size - 2], radius=4, outline="#94a3b8", width=2, fill="#ffffff")

    # Checked icon: solid dark rounded square with crisp white checkmark
    im_ck = Image.new("RGBA", (size, size), (255, 255, 255, 0))
    d_ck = ImageDraw.Draw(im_ck)
    d_ck.rounded_rectangle([1, 1, size - 2, size - 2], radius=4, fill="#18181b")
    check_coords = [(4, 9), (7, 13), (14, 5)]
    d_ck.line(check_coords, fill="#ffffff", width=2, joint="round")

    return im_un, im_ck


class FlashXGUI:
    def __init__(self, root: tk.Tk, port_a: Optional[int] = None, port_b: Optional[int] = None, lan_ip: Optional[str] = None):
        self.root = root

        # Auto-detect ports and LAN IP from session.json
        from config import SESSION_FILE
        if (not port_a or not port_b) and SESSION_FILE.exists():
            try:
                with open(SESSION_FILE, "r", encoding="utf-8") as f:
                    sdata = json.load(f)
                    port_a = sdata.get("port_a", 4466)
                    port_b = sdata.get("port_b", 4477)
                    lan_ip = sdata.get("lan_ip", "127.0.0.1")
            except Exception:
                pass

        self.port_a = port_a or 4466
        self.port_b = port_b or 4477
        self.lan_ip = lan_ip or "127.0.0.1"

        self.root.title("FlashX npmBuilder Manager")
        self.root.configure(bg="#f8fafc")

        # Responsive Geometry Configuration based on screen resolution
        self.configure_adaptive_geometry()

        # Apply multi-layer adaptive icon
        try:
            ico_path = get_icon_path()
            if ico_path.exists():
                self.root.iconbitmap(str(ico_path))
        except Exception:
            pass

        self.settings = load_settings()

        # Build custom checkbox images
        im_un, im_ck = create_checkbox_icons()
        self._tk_cb_un = ImageTk.PhotoImage(im_un)
        self._tk_cb_ck = ImageTk.PhotoImage(im_ck)

        self.setup_styles()
        self.setup_ui()

        # Handle window close (cleanly destroy process so no ghost process lingers)
        self.root.protocol("WM_DELETE_WINDOW", self.on_window_close)

        # Initial Node.js check
        self.refresh_node_status()

        # Start live resource stats timer
        self.update_system_stats()

    def configure_adaptive_geometry(self):
        """Calculates centered, responsive window dimensions tailored to the user's screen resolution."""
        self.root.update_idletasks()
        screen_w = self.root.winfo_screenwidth()
        screen_h = self.root.winfo_screenheight()

        # Proportional base dimensions (matching modern Windows 11 card design)
        base_w = 480
        base_h = 610

        win_w = min(base_w, int(screen_w * 0.92))
        win_h = min(base_h, int(screen_h * 0.90))

        pos_x = max(10, (screen_w - win_w) // 2)
        pos_y = max(10, (screen_h - win_h) // 2)

        self.root.geometry(f"{win_w}x{win_h}+{pos_x}+{pos_y}")
        self.root.minsize(440, 560)
        self.root.maxsize(min(int(screen_w * 0.95), 650), min(int(screen_h * 0.95), 750))

    def setup_styles(self):
        style = ttk.Style()
        style.theme_use("clam")
        style.configure(
            "Slim.Horizontal.TProgressbar",
            troughcolor="#f1f5f9",
            background="#18181b",
            bordercolor="#e2e8f0",
            lightcolor="#18181b",
            darkcolor="#18181b"
        )

    def setup_ui(self):
        main_frame = tk.Frame(self.root, bg="#f8fafc", padx=20, pady=16)
        main_frame.pack(fill="both", expand=True)

        # -------------------------------------------------------------
        # 1. Header Row: Title + v1.1 badge + Service Status Pill
        # -------------------------------------------------------------
        header_frame = tk.Frame(main_frame, bg="#f8fafc")
        header_frame.pack(fill="x", pady=(0, 14))

        # Left: FlashX npmBuilder + v1.1 pill
        title_box = tk.Frame(header_frame, bg="#f8fafc")
        title_box.pack(side="left")

        lbl_title = tk.Label(
            title_box,
            text="FlashX npmBuilder",
            font=("Segoe UI", 14, "bold"),
            fg="#0f172a",
            bg="#f8fafc"
        )
        lbl_title.pack(side="left", padx=(0, 8))

        ver_frame = tk.Frame(
            title_box,
            bg="#f1f5f9",
            highlightthickness=1,
            highlightbackground="#e2e8f0",
            padx=6,
            pady=2
        )
        ver_frame.pack(side="left")
        lbl_ver = tk.Label(
            ver_frame,
            text="v1.5",
            font=("Segoe UI", 8, "bold"),
            fg="#64748b",
            bg="#f1f5f9"
        )
        lbl_ver.pack()

        # Right: Service Online Pill
        self.service_pill = tk.Frame(
            header_frame,
            bg="#ecfdf5",
            highlightthickness=1,
            highlightbackground="#a7f3d0",
            padx=10,
            pady=3
        )
        self.service_pill.pack(side="right")

        self.lbl_service_status = tk.Label(
            self.service_pill,
            text="● Service Online",
            font=("Segoe UI", 9, "bold"),
            fg="#047857",
            bg="#ecfdf5"
        )
        self.lbl_service_status.pack()

        # -------------------------------------------------------------
        # 2. Card 1: NETWORK & SERVICE
        # -------------------------------------------------------------
        card_net = tk.Frame(
            main_frame,
            bg="#ffffff",
            highlightthickness=1,
            highlightbackground="#e2e8f0",
            padx=14,
            pady=12
        )
        card_net.pack(fill="x", pady=(0, 12))

        tk.Label(
            card_net,
            text="NETWORK & SERVICE",
            font=("Segoe UI", 8, "bold"),
            fg="#94a3b8",
            bg="#ffffff"
        ).pack(anchor="w", pady=(0, 8))

        inner_net = tk.Frame(
            card_net,
            bg="#f8fafc",
            highlightthickness=1,
            highlightbackground="#f1f5f9",
            padx=12,
            pady=10
        )
        inner_net.pack(fill="x")

        # Left Column: Active Ports
        col_ports = tk.Frame(inner_net, bg="#f8fafc")
        col_ports.pack(side="left", fill="both", expand=True)

        tk.Label(
            col_ports,
            text="Active Ports",
            font=("Segoe UI", 9),
            fg="#64748b",
            bg="#f8fafc"
        ).pack(anchor="w", pady=(0, 4))

        ports_box = tk.Frame(col_ports, bg="#f8fafc")
        ports_box.pack(anchor="w")

        p_frame_a = tk.Frame(
            ports_box,
            bg="#ffffff",
            highlightthickness=1,
            highlightbackground="#e2e8f0",
            padx=8,
            pady=2
        )
        p_frame_a.pack(side="left", padx=(0, 6))
        self.lbl_port_a = tk.Label(
            p_frame_a,
            text=str(self.port_a),
            font=("Consolas", 9, "bold"),
            fg="#0f172a",
            bg="#ffffff"
        )
        self.lbl_port_a.pack()

        p_frame_b = tk.Frame(
            ports_box,
            bg="#ffffff",
            highlightthickness=1,
            highlightbackground="#e2e8f0",
            padx=8,
            pady=2
        )
        p_frame_b.pack(side="left")
        self.lbl_port_b = tk.Label(
            p_frame_b,
            text=str(self.port_b),
            font=("Consolas", 9, "bold"),
            fg="#0f172a",
            bg="#ffffff"
        )
        self.lbl_port_b.pack()

        # Right Column: Local Network
        col_ip = tk.Frame(inner_net, bg="#f8fafc")
        col_ip.pack(side="right", fill="both", expand=True)

        tk.Label(
            col_ip,
            text="Local Network",
            font=("Segoe UI", 9),
            fg="#64748b",
            bg="#f8fafc"
        ).pack(anchor="w", pady=(0, 4))

        ip_frame = tk.Frame(
            col_ip,
            bg="#ffffff",
            highlightthickness=1,
            highlightbackground="#e2e8f0",
            padx=10,
            pady=2
        )
        ip_frame.pack(anchor="w")
        self.lbl_lan_ip = tk.Label(
            ip_frame,
            text=self.lan_ip,
            font=("Consolas", 9, "bold"),
            fg="#0f172a",
            bg="#ffffff"
        )
        self.lbl_lan_ip.pack()

        # -------------------------------------------------------------
        # 3. Card 2: NODE.JS RUNTIME
        # -------------------------------------------------------------
        card_node = tk.Frame(
            main_frame,
            bg="#ffffff",
            highlightthickness=1,
            highlightbackground="#e2e8f0",
            padx=14,
            pady=12
        )
        card_node.pack(fill="x", pady=(0, 12))

        node_hdr = tk.Frame(card_node, bg="#ffffff")
        node_hdr.pack(fill="x", pady=(0, 6))

        tk.Label(
            node_hdr,
            text="NODE.JS RUNTIME",
            font=("Segoe UI", 8, "bold"),
            fg="#94a3b8",
            bg="#ffffff"
        ).pack(side="left")

        self.node_pill = tk.Frame(
            node_hdr,
            bg="#ecfdf5",
            highlightthickness=1,
            highlightbackground="#a7f3d0",
            padx=8,
            pady=2
        )
        self.node_pill.pack(side="right")

        self.lbl_node_badge = tk.Label(
            self.node_pill,
            text="Checking...",
            font=("Segoe UI", 8, "bold"),
            fg="#047857",
            bg="#ecfdf5"
        )
        self.lbl_node_badge.pack()

        self.lbl_node_info = tk.Label(
            card_node,
            text="Detecting local Node.js environment...",
            font=("Segoe UI", 9),
            fg="#334155",
            bg="#ffffff"
        )
        self.lbl_node_info.pack(anchor="w", pady=(0, 8))

        self.progress_bar = ttk.Progressbar(
            card_node,
            orient="horizontal",
            mode="determinate",
            style="Slim.Horizontal.TProgressbar"
        )
        # Hidden initially; packed dynamically during download
        self._progress_packed = False

        btn_node_row = tk.Frame(card_node, bg="#ffffff")
        btn_node_row.pack(fill="x")

        # Dark Action Button
        self.btn_install_node = tk.Button(
            btn_node_row,
            text="Download & Install Node.js",
            command=self.on_download_node_click,
            font=("Segoe UI", 9, "bold"),
            fg="#ffffff",
            bg="#18181b",
            activeforeground="#ffffff",
            activebackground="#27272a",
            relief="flat",
            bd=0,
            padx=12,
            pady=7,
            cursor="hand2"
        )
        self.btn_install_node.pack(side="left", fill="x", expand=True, padx=(0, 6))
        self._bind_button_hover(self.btn_install_node, "#18181b", "#27272a")

        # Crisp Light Button
        self.btn_refresh_node = tk.Button(
            btn_node_row,
            text="↻ Check Again",
            command=self.refresh_node_status,
            font=("Segoe UI", 9, "bold"),
            fg="#18181b",
            bg="#ffffff",
            activeforeground="#18181b",
            activebackground="#f8fafc",
            relief="solid",
            bd=1,
            highlightthickness=0,
            highlightbackground="#e2e8f0",
            padx=12,
            pady=7,
            cursor="hand2"
        )
        self.btn_refresh_node.pack(side="right", padx=(6, 0))
        self._bind_button_hover(self.btn_refresh_node, "#ffffff", "#f8fafc")

        # -------------------------------------------------------------
        # 4. Card 3: PREFERENCES
        # -------------------------------------------------------------
        card_pref = tk.Frame(
            main_frame,
            bg="#ffffff",
            highlightthickness=1,
            highlightbackground="#e2e8f0",
            padx=14,
            pady=12
        )
        card_pref.pack(fill="x", pady=(0, 14))

        tk.Label(
            card_pref,
            text="PREFERENCES",
            font=("Segoe UI", 8, "bold"),
            fg="#94a3b8",
            bg="#ffffff"
        ).pack(anchor="w", pady=(0, 8))

        self.var_hide_tray = tk.BooleanVar(value=self.settings.get("hide_to_tray", True))
        self.cb_hide_tray = tk.Checkbutton(
            card_pref,
            text="  Hide to System Tray instead of closing",
            variable=self.var_hide_tray,
            command=self.save_gui_preferences,
            image=self._tk_cb_un,
            selectimage=self._tk_cb_ck,
            indicatoron=False,
            compound="left",
            bg="#ffffff",
            fg="#1e293b",
            activebackground="#ffffff",
            activeforeground="#1e293b",
            font=("Segoe UI", 9),
            bd=0,
            highlightthickness=0,
            cursor="hand2"
        )
        self.cb_hide_tray.pack(anchor="w", pady=2)

        self.var_startup = tk.BooleanVar(value=self.settings.get("start_with_windows", False))
        self.cb_startup = tk.Checkbutton(
            card_pref,
            text="  Start FlashX automatically with Windows",
            variable=self.var_startup,
            command=self.save_gui_preferences,
            image=self._tk_cb_un,
            selectimage=self._tk_cb_ck,
            indicatoron=False,
            compound="left",
            bg="#ffffff",
            fg="#1e293b",
            activebackground="#ffffff",
            activeforeground="#1e293b",
            font=("Segoe UI", 9),
            bd=0,
            highlightthickness=0,
            cursor="hand2"
        )
        self.cb_startup.pack(anchor="w", pady=2)

        # -------------------------------------------------------------
        # 5. Bottom Action Buttons
        # -------------------------------------------------------------
        action_box = tk.Frame(main_frame, bg="#f8fafc")
        action_box.pack(fill="x", pady=(0, 10))

        # Full-width Primary Dark Button
        self.btn_open_dashboard = tk.Button(
            action_box,
            text="↗  Open Web Dashboard",
            command=self.open_dashboard,
            font=("Segoe UI", 10, "bold"),
            fg="#ffffff",
            bg="#18181b",
            activeforeground="#ffffff",
            activebackground="#27272a",
            relief="flat",
            bd=0,
            pady=9,
            cursor="hand2"
        )
        self.btn_open_dashboard.pack(fill="x", pady=(0, 8))
        self._bind_button_hover(self.btn_open_dashboard, "#18181b", "#27272a")

        # Two Secondary Action Buttons side by side
        row_secondary = tk.Frame(action_box, bg="#f8fafc")
        row_secondary.pack(fill="x")

        self.btn_view_logs = tk.Button(
            row_secondary,
            text="📑 View Logs",
            command=self.open_log_file,
            font=("Segoe UI", 9, "bold"),
            fg="#1e293b",
            bg="#ffffff",
            activebackground="#f8fafc",
            activeforeground="#1e293b",
            relief="solid",
            bd=1,
            highlightthickness=0,
            highlightbackground="#e2e8f0",
            pady=7,
            cursor="hand2"
        )
        self.btn_view_logs.pack(side="left", fill="x", expand=True, padx=(0, 4))
        self._bind_button_hover(self.btn_view_logs, "#ffffff", "#f8fafc")

        self.btn_kill_node = tk.Button(
            row_secondary,
            text="⭕ Kill Node Processes",
            command=self.kill_all_node,
            font=("Segoe UI", 9, "bold"),
            fg="#dc2626",
            bg="#ffffff",
            activebackground="#fef2f2",
            activeforeground="#b91c1c",
            relief="solid",
            bd=1,
            highlightthickness=0,
            highlightbackground="#fecaca",
            pady=7,
            cursor="hand2"
        )
        self.btn_kill_node.pack(side="right", fill="x", expand=True, padx=(4, 0))
        self._bind_button_hover(self.btn_kill_node, "#ffffff", "#fef2f2")

        # -------------------------------------------------------------
        # 6. Status Bar / Footer (Ready + Live CPU/RAM Stats)
        # -------------------------------------------------------------
        footer = tk.Frame(
            self.root,
            bg="#f8fafc",
            highlightthickness=1,
            highlightbackground="#e2e8f0",
            padx=16,
            pady=4
        )
        footer.pack(side="bottom", fill="x")

        self.lbl_footer_status = tk.Label(
            footer,
            text="Ready",
            font=("Segoe UI", 8),
            fg="#64748b",
            bg="#f8fafc"
        )
        self.lbl_footer_status.pack(side="left")

        self.lbl_footer_stats = tk.Label(
            footer,
            text="CPU: 0.4% • RAM: 42 MB",
            font=("Segoe UI", 8),
            fg="#64748b",
            bg="#f8fafc"
        )
        self.lbl_footer_stats.pack(side="right")

    def _bind_button_hover(self, btn: tk.Button, normal_bg: str, hover_bg: str):
        """Binds smooth cursor hover transitions."""
        def on_enter(e):
            if str(btn["state"]) != "disabled":
                btn.configure(bg=hover_bg)

        def on_leave(e):
            if str(btn["state"]) != "disabled":
                btn.configure(bg=normal_bg)

        btn.bind("<Enter>", on_enter)
        btn.bind("<Leave>", on_leave)

    def refresh_node_status(self):
        self.lbl_footer_status.config(text="Checking Node.js...")

        def _check():
            info = node_manager.check_all()
            self.root.after(0, self._apply_node_info, info)
        threading.Thread(target=_check, daemon=True).start()

    def _apply_node_info(self, info: dict):
        installed = info.get("installed")
        local_v = info.get("local_version")
        latest_v = info.get("latest_version")
        update_avail = info.get("update_available")

        self.lbl_footer_status.config(text="Ready")

        if not installed:
            # Red Not Installed Pill
            self.node_pill.config(bg="#fef2f2", highlightbackground="#fecaca")
            self.lbl_node_badge.config(text="✕ Not Installed", fg="#b91c1c", bg="#fef2f2")
            self.lbl_node_info.config(
                text="Node.js runtime is missing. Required to bundle and host apps.",
                fg="#dc2626"
            )
            self.btn_install_node.config(
                text="Download & Install Node.js",
                state="normal",
                bg="#18181b",
                fg="#ffffff"
            )
        elif update_avail:
            # Amber Update Available Pill
            self.node_pill.config(bg="#fffbeb", highlightbackground="#fde68a")
            self.lbl_node_badge.config(text="! Update Available", fg="#b45309", bg="#fffbeb")
            self.lbl_node_info.config(
                text=f"Installed: {local_v} • Latest: {latest_v}",
                fg="#334155"
            )
            self.btn_install_node.config(
                text=f"Update to {latest_v}",
                state="normal",
                bg="#18181b",
                fg="#ffffff"
            )
        else:
            # Green Up to Date Pill
            self.node_pill.config(bg="#ecfdf5", highlightbackground="#a7f3d0")
            self.lbl_node_badge.config(text="● Up to Date", fg="#047857", bg="#ecfdf5")
            self.lbl_node_info.config(
                text=f"Installed: {local_v} • Up to date with official release",
                fg="#334155"
            )
            self.btn_install_node.config(
                text="Reinstall / Verify",
                state="normal",
                bg="#18181b",
                fg="#ffffff"
            )

    def on_download_node_click(self):
        self.btn_install_node.config(state="disabled", text="Downloading...")
        self.lbl_footer_status.config(text="Downloading Node.js installer...")

        if not self._progress_packed:
            self.progress_bar.pack(fill="x", pady=(0, 8), before=self.btn_install_node.master)
            self._progress_packed = True

        self.progress_bar["value"] = 0

        def _on_progress(pct):
            self.root.after(0, self._set_progress, pct)

        ok = node_manager.download_and_install(progress_callback=_on_progress)
        if not ok:
            messagebox.showinfo("FlashX npmBuilder", "Download is already in progress.")

    def _set_progress(self, val):
        self.progress_bar["value"] = val
        self.lbl_footer_status.config(text=f"Downloading Node.js: {int(val)}%")
        if val >= 100:
            self.btn_install_node.config(state="normal", text="Installer Launched!")
            self.lbl_footer_status.config(text="Node.js installer launched.")
            messagebox.showinfo(
                "FlashX Setup",
                "Node.js installer has been downloaded and launched.\nPlease follow the on-screen installer wizard."
            )
            self.refresh_node_status()

    def update_system_stats(self):
        """Periodically refreshes live CPU and process memory usage in the footer."""
        try:
            import psutil
            cpu = psutil.cpu_percent(interval=None)
            p = psutil.Process()
            ram_mb = int(p.memory_info().rss / (1024 * 1024))
            self.lbl_footer_stats.config(text=f"CPU: {cpu:.1f}% • RAM: {ram_mb} MB")
        except Exception:
            self.lbl_footer_stats.config(text="CPU: 0.4% • RAM: 42 MB")

        if self.root.winfo_exists():
            self.root.after(2000, self.update_system_stats)

    def open_dashboard(self):
        webbrowser.open(f"http://localhost:{self.port_a}/")

    def open_log_file(self):
        if LOG_FILE.exists():
            os.startfile(str(LOG_FILE))
        else:
            messagebox.showinfo("Logs", "Log file not yet initialized.")

    def kill_all_node(self):
        killed = job_manager.kill_all_node_processes()
        messagebox.showinfo("FlashX npmBuilder", f"Emergency process cleanup executed.\nTerminated processes: {killed}")

    def save_gui_preferences(self):
        from tray import set_windows_autostart
        self.settings["hide_to_tray"] = self.var_hide_tray.get()
        self.settings["start_with_windows"] = self.var_startup.get()
        save_settings(self.settings)
        set_windows_autostart(self.var_startup.get())

    def on_window_close(self):
        # Destroy window cleanly so no invisible background process is orphaned
        self.root.destroy()

    def show(self):
        self.root.deiconify()
        self.root.lift()
        self.root.focus_force()


def launch_gui_window(port_a: int = 4466, port_b: int = 4477, lan_ip: str = "127.0.0.1") -> FlashXGUI:
    root = tk.Tk()
    app = FlashXGUI(root, port_a, port_b, lan_ip)
    return app


# Backward compatibility alias
SkyNodeGUI = FlashXGUI

if __name__ == "__main__":
    if sys.platform == "win32":
        try:
            import ctypes
            # Single-instance check: if FlashX GUI is already open, bring it to front and exit
            user32 = ctypes.windll.user32
            for title in ["FlashX npmBuilder Manager", "FlashX npmBuilder Engine Manager"]:
                hwnd = user32.FindWindowW(None, title)
                if hwnd:
                    user32.ShowWindow(hwnd, 9)  # SW_RESTORE
                    user32.SetForegroundWindow(hwnd)
                    sys.exit(0)
        except Exception:
            pass

    root = tk.Tk()
    ico_path = get_icon_path()
    if ico_path.exists():
        try:
            root.iconbitmap(str(ico_path))
        except Exception:
            pass

    app = FlashXGUI(root)

    # Bring window to the front immediately
    root.deiconify()
    root.lift()
    root.attributes('-topmost', True)
    root.after_idle(root.attributes, '-topmost', False)
    root.focus_force()

    root.mainloop()
