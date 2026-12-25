import os
import sys
import json
import socket
import shutil
import logging
from pathlib import Path
from typing import List, Tuple, Dict, Any, Optional

# Predefined ports strictly assigned for FlashX npmBuilder (16 ports pool)
ALLOWED_PORTS: List[int] = [
    4466, 4477, 4588, 5265, 3298, 9078, 4578,
    6124, 7349, 8192, 9214, 5842, 6791, 3847, 8564, 4921
]

# Base AppData Directory
def get_app_data_root() -> Path:
    local_app_data = os.environ.get("LOCALAPPDATA")
    if local_app_data:
        base = Path(local_app_data)
    else:
        base = Path.home() / "AppData" / "Local"
    return base / "FlashNodeWeb"

APP_DATA_DIR = get_app_data_root()
BUILDS_DIR = APP_DATA_DIR / "Builds"
TEMP_DIR = APP_DATA_DIR / "Temp"
CACHES_DIR = APP_DATA_DIR / "Caches"
CONFIG_DIR = APP_DATA_DIR / "Configurations"
LOGS_DIR = APP_DATA_DIR / "Logs"
UPDATES_DIR = APP_DATA_DIR / "Updates"
TRASH_DIR = APP_DATA_DIR / "Trash"

SETTINGS_FILE = CONFIG_DIR / "settings.json"
SESSION_FILE = CONFIG_DIR / "session.json"
BUILDS_FILE = BUILDS_DIR / "builds.json"
LOG_FILE = LOGS_DIR / "flashx_npmbuilder.log"

def get_icon_path() -> Path:
    """Resolve the main_app.ico icon path for adaptive system use."""
    # 1. PyInstaller bundled location
    if getattr(sys, 'frozen', False):
        if hasattr(sys, '_MEIPASS'):
            for name in ["main_app.ico", "main+setup_ico.ico", "flash-boltico.ico"]:
                ico = Path(sys._MEIPASS) / "Icons" / name
                if ico.exists():
                    return ico
        exe_dir = Path(sys.executable).resolve().parent
        for name in ["main_app.ico", "main+setup_ico.ico", "flash-boltico.ico"]:
            for d in [exe_dir / "Icons", exe_dir / "_internal" / "Icons"]:
                ico = d / name
                if ico.exists():
                    return ico

    # 2. Source development paths
    base = Path(__file__).resolve().parent
    candidates = [
        base / "Icons" / "main_app.ico",
        base.parent / "Icons" / "main_app.ico",
        Path(r"C:\Intel\Antigraity\FlashX npmBuilder\Icons\main_app.ico"),
        base / "Icons" / "main+setup_ico.ico",
        base.parent / "Icons" / "main+setup_ico.ico",
        base / "Icons" / "flash-boltico.ico",
        base.parent / "Icons" / "flash-boltico.ico",
    ]
    for c in candidates:
        if c.exists():
            return c
    return candidates[0]

DEFAULT_SETTINGS: Dict[str, Any] = {
    "auto_port": True,
    "port_a": 4466,
    "port_b": 4477,
    "hide_to_tray": True,
    "start_with_windows": False,
    "enable_temp_build": False,
    "smart_caching": False,
    "theme": "dark",
    "cf_project_branch": "production"
}

def ensure_directories():
    """Ensure all required AppData subdirectories and initial files exist."""
    for folder in [APP_DATA_DIR, BUILDS_DIR, TEMP_DIR, CACHES_DIR, CONFIG_DIR, LOGS_DIR, UPDATES_DIR, TRASH_DIR]:
        folder.mkdir(parents=True, exist_ok=True)

    if not SETTINGS_FILE.exists():
        save_settings(DEFAULT_SETTINGS)

    if not BUILDS_FILE.exists():
        save_builds([])

def clean_temp_dir():
    """Auto-clear the Temp directory on startup and purge temp entries from builds.json."""
    if TEMP_DIR.exists():
        for item in TEMP_DIR.iterdir():
            try:
                if item.is_dir():
                    shutil.rmtree(item, ignore_errors=True)
                else:
                    item.unlink(missing_ok=True)
            except Exception as e:
                logging.warning(f"Could not remove temp item {item}: {e}")

    # Purge temporary builds from builds.json on PC restart / service start
    try:
        builds = load_builds()
        persistent_builds = [b for b in builds if not b.get("is_temp", False)]
        if len(persistent_builds) != len(builds):
            save_builds(persistent_builds)
    except Exception:
        pass

def load_settings() -> Dict[str, Any]:
    if SETTINGS_FILE.exists():
        try:
            with open(SETTINGS_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                merged = {**DEFAULT_SETTINGS, **data}
                return merged
        except Exception:
            return DEFAULT_SETTINGS.copy()
    return DEFAULT_SETTINGS.copy()

def save_settings(data: Dict[str, Any]):
    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    with open(SETTINGS_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=4)

def load_builds() -> List[Dict[str, Any]]:
    if BUILDS_FILE.exists():
        try:
            with open(BUILDS_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return []
    return []

def save_builds(builds: List[Dict[str, Any]]):
    BUILDS_DIR.mkdir(parents=True, exist_ok=True)
    with open(BUILDS_FILE, "w", encoding="utf-8") as f:
        json.dump(builds, f, indent=4)

def is_port_available(port: int, host: str = "127.0.0.1") -> bool:
    """Check if a port is free to bind on host."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            s.bind((host, port))
            return True
        except OSError:
            return False

def select_dual_ports() -> Tuple[int, int]:
    """
    Select 2 distinct ports from ALLOWED_PORTS strictly.
    Primary Service: Main Build / API / Web / Preview
    Secondary Service: Interactive Terminal / Cloudflare Worker
    """
    available = [p for p in ALLOWED_PORTS if is_port_available(p)]
    if len(available) >= 2:
        return available[0], available[1]
    elif len(available) == 1:
        # Fallback to an adjacent available port
        p1 = available[0]
        candidate = p1 + 10
        while not is_port_available(candidate):
            candidate += 1
        return p1, candidate
    else:
        # Fallback if all 16 ports occupied
        p1 = 4466
        while not is_port_available(p1):
            p1 += 1
        p2 = p1 + 1
        while not is_port_available(p2):
            p2 += 1
        return p1, p2

def allocate_additional_port(active_ports: Optional[List[int]] = None) -> int:
    """
    Dynamically allocates an additional available port from ALLOWED_PORTS pool
    when more than 2 ports are needed for parallel workloads.
    """
    if active_ports is None:
        settings = load_settings()
        active_ports = [settings.get("port_a", 4466), settings.get("port_b", 4477)]
        active_ports.extend(settings.get("additional_ports", []))

    for p in ALLOWED_PORTS:
        if p not in active_ports and is_port_available(p):
            return p

    # Fallback to next free port above max active
    base = max(active_ports) + 1 if active_ports else 4466
    while not is_port_available(base):
        base += 1
    return base

def get_all_lan_ips() -> List[str]:
    """
    Returns active non-loopback IPv4 addresses sorted by likelihood of being
    a real Wi-Fi / Hotspot / Ethernet LAN adapter (avoiding VPN/virtual adapters first).
    """
    candidates: List[Tuple[int, str]] = []
    vpn_or_virtual_keywords = (
        "tun", "tap", "wg", "wireguard", "warp", "tailscale", "zerotier",
        "vethernet", "hyper-v", "wsl", "vmware", "virtualbox", "vbox",
        "radmin", "hamachi", "nord", "proton", "openvpn", "cisco", "forti", "ppp", "loopback"
    )
    preferred_keywords = ("wi-fi", "wifi", "wlan", "wireless", "ethernet", "lan", "local area")

    try:
        import psutil
        stats = psutil.net_if_stats()
        addrs = psutil.net_if_addrs()
        for iface, addr_list in addrs.items():
            st = stats.get(iface)
            if st and not st.isup:
                continue
            low_name = iface.lower()
            is_virtual = any(k in low_name for k in vpn_or_virtual_keywords)
            is_pref = any(k in low_name for k in preferred_keywords)
            for snic in addr_list:
                if snic.family == socket.AF_INET:
                    ip = snic.address
                    if not ip or ip.startswith("127.") or ip.startswith("169.254."):
                        continue
                    score = 0
                    if is_virtual:
                        score -= 100
                    if is_pref:
                        score += 50
                    if ip.startswith("192.168."):
                        score += 40
                        # Typical Android/Windows hotspot subnets
                        if ip.startswith("192.168.43.") or ip.startswith("192.168.137."):
                            score += 10
                    elif ip.startswith("172.20.10."):  # Typical iPhone Personal Hotspot subnet
                        score += 45
                    elif ip.startswith("10."):
                        score += 15 if not is_virtual else -50
                    elif ip.startswith("172."):
                        score += 20
                    candidates.append((score, ip))
    except Exception:
        pass

    # Fallback via UDP outbound check
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            udp_ip = s.getsockname()[0]
            if udp_ip and not udp_ip.startswith("127.") and all(ip != udp_ip for _, ip in candidates):
                candidates.append((10, udp_ip))
    except Exception:
        pass

    candidates.sort(key=lambda x: x[0], reverse=True)
    result: List[str] = []
    for _, ip in candidates:
        if ip not in result:
            result.append(ip)
    return result or ["127.0.0.1"]


def get_lan_ip() -> str:
    """Retrieve the best real LAN IPv4 address dynamically (ignoring VPN/virtual tunnels when Wi-Fi/Hotspot exists)."""
    ips = get_all_lan_ips()
    return ips[0] if ips else "127.0.0.1"

def get_cache_stats() -> Dict[str, Any]:
    """Calculate storage consumed by global npm and project smart caches."""
    total_bytes = 0
    projects_count = 0
    if CACHES_DIR.exists():
        projects_dir = CACHES_DIR / "projects"
        if projects_dir.exists():
            projects_count = sum(1 for d in projects_dir.iterdir() if d.is_dir())
        for root, dirs, files in os.walk(CACHES_DIR):
            for f in files:
                try:
                    total_bytes += os.path.getsize(os.path.join(root, f))
                except OSError:
                    pass
    if total_bytes < 1024 * 1024:
        readable = f"{total_bytes / 1024:.1f} KB"
    elif total_bytes < 1024 * 1024 * 1024:
        readable = f"{total_bytes / (1024 * 1024):.1f} MB"
    else:
        readable = f"{total_bytes / (1024 * 1024 * 1024):.2f} GB"
    return {
        "cache_size_bytes": total_bytes,
        "cache_size_readable": readable,
        "cached_projects_count": projects_count
    }

def clear_all_caches() -> Dict[str, Any]:
    """Purge all cached project dependencies and npm caches to free disk space."""
    if CACHES_DIR.exists():
        for item in CACHES_DIR.iterdir():
            try:
                if item.is_dir():
                    shutil.rmtree(item, ignore_errors=True)
                else:
                    item.unlink(missing_ok=True)
            except Exception:
                pass
    CACHES_DIR.mkdir(parents=True, exist_ok=True)
    return {"success": True}
