import os
import sys
import json
import secrets
import base64
import time
from typing import Optional, Dict, Any
from fastapi import Request, HTTPException, status
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response, JSONResponse

from config import CONFIG_DIR, SESSION_FILE

# Windows DPAPI
try:
    import win32crypt
    HAS_DPAPI = True
except ImportError:
    HAS_DPAPI = False

_current_session_token: Optional[str] = None
_port_a: Optional[int] = None
_port_b: Optional[int] = None

def init_session(port_a: int, port_b: int, lan_ip: str) -> str:
    """Generate and store a new startup session token for mutual authentication."""
    global _current_session_token, _port_a, _port_b
    _port_a = port_a
    _port_b = port_b
    _current_session_token = f"flashx_sec_{secrets.token_hex(24)}"

    session_data = {
        "session_token": _current_session_token,
        "port_a": port_a,
        "port_b": port_b,
        "lan_ip": lan_ip,
        "created_at": time.time(),
        "pid": os.getpid()
    }

    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    with open(SESSION_FILE, "w", encoding="utf-8") as f:
        json.dump(session_data, f, indent=4)

    return _current_session_token

def get_current_session_token() -> Optional[str]:
    global _current_session_token
    if not _current_session_token and SESSION_FILE.exists():
        try:
            with open(SESSION_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                _current_session_token = data.get("session_token")
        except Exception:
            pass
    return _current_session_token

def verify_token(token: Optional[str]) -> bool:
    expected = get_current_session_token()
    if not expected or not token:
        return False
    return secrets.compare_digest(token.strip(), expected.strip())

def is_localhost_client(client_host: Optional[str]) -> bool:
    if not client_host:
        return False
    return client_host in ("127.0.0.1", "::1", "localhost", "testclient")

def is_lan_client(client_host: Optional[str]) -> bool:
    """Checks if client belongs to private network RFC 1918 (192.168.x.x, 10.x.x.x, 172.16-31.x.x) or localhost."""
    if not client_host:
        return False
    if is_localhost_client(client_host):
        return True
    host = client_host.strip()
    if host.startswith("192.168.") or host.startswith("10."):
        return True
    if host.startswith("172."):
        parts = host.split(".")
        if len(parts) >= 2 and parts[1].isdigit():
            sec = int(parts[1])
            if 16 <= sec <= 31:
                return True
    return False

def is_allowed_origin(origin: Optional[str]) -> bool:
    """Validate Origin header to protect against malicious cross-origin websites."""
    if not origin:
        return True
    origin_clean = origin.lower().strip()
    # Allow localhost, 127.0.0.1, or chrome/electron/webview origins
    if (origin_clean.startswith("http://localhost:") or 
        origin_clean.startswith("http://127.0.0.1:") or 
        origin_clean == "http://localhost" or 
        origin_clean == "http://127.0.0.1" or
        origin_clean.startswith("app://") or 
        origin_clean == "null"):
        return True
    # Allow LAN Origins for external device usage (RFC 1918)
    if (origin_clean.startswith("http://192.168.") or
        origin_clean.startswith("http://10.") or
        origin_clean.startswith("http://172.")):
        return True
    return False

# DPAPI Encrypt / Decrypt
def encrypt_dpapi(plain_text: str) -> str:
    """Encrypt a string with DPAPI tied to current Windows user account."""
    if not plain_text:
        return ""
    if HAS_DPAPI and sys.platform == "win32":
        try:
            raw_bytes = plain_text.encode("utf-8")
            encrypted = win32crypt.CryptProtectData(raw_bytes, "SkyNodeCredentials", None, None, None, 0)
            return base64.b64encode(encrypted).decode("utf-8")
        except Exception as e:
            pass
    # Fallback encoding
    return base64.b64encode(plain_text.encode("utf-8")).decode("utf-8")

def decrypt_dpapi(encrypted_b64: str) -> str:
    """Decrypt a DPAPI string."""
    if not encrypted_b64:
        return ""
    try:
        raw_encrypted = base64.b64decode(encrypted_b64.encode("utf-8"))
        if HAS_DPAPI and sys.platform == "win32":
            try:
                decrypted_bytes = win32crypt.CryptUnprotectData(raw_encrypted, None, None, None, 0)[1]
                return decrypted_bytes.decode("utf-8")
            except Exception:
                pass
        return raw_encrypted.decode("utf-8")
    except Exception:
        return ""
