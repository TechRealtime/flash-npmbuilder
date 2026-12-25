import os
import sys
import json
import logging
from pathlib import Path
from typing import Optional

logger = logging.getLogger("FlashX.AIIntegration")

BIN_DIR = Path(__file__).resolve().parent.parent / "bin"
USER_PROFILE = Path(os.environ.get("USERPROFILE", Path.home()))
APPDATA = Path(os.environ.get("APPDATA", Path.home() / "AppData" / "Roaming"))

def register_global_path():
    """Register the bin/ directory into the current user's PATH environment in Windows."""
    if sys.platform != "win32":
        return

    bin_path_str = str(BIN_DIR.resolve())

    try:
        import winreg
        key_path = r"Environment"
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key_path, 0, winreg.KEY_READ | winreg.KEY_WRITE) as key:
            try:
                current_path, reg_type = winreg.QueryValueEx(key, "Path")
            except FileNotFoundError:
                current_path, reg_type = "", winreg.REG_EXPAND_SZ

            paths = [p.strip() for p in current_path.split(";") if p.strip()]
            if bin_path_str not in paths:
                paths.append(bin_path_str)
                new_path = ";".join(paths)
                winreg.SetValueEx(key, "Path", 0, reg_type, new_path)
                logger.info(f"Registered {bin_path_str} in User PATH")

                # Also update current process environment
                os.environ["PATH"] = bin_path_str + os.pathsep + os.environ.get("PATH", "")

                # Broadcast environment change message so running terminals pick it up
                try:
                    import ctypes
                    HWND_BROADCAST = 0xFFFF
                    WM_SETTINGCHANGE = 0x001A
                    SMTO_ABORTIFHUNG = 0x0002
                    result = ctypes.c_long()
                    ctypes.windll.user32.SendMessageTimeoutW(
                        HWND_BROADCAST, WM_SETTINGCHANGE, 0, "Environment",
                        SMTO_ABORTIFHUNG, 5000, ctypes.byref(result)
                    )
                except Exception:
                    pass
    except Exception as e:
        logger.warning(f"Could not register bin path in registry: {e}")

def register_claude_desktop_mcp():
    """
    On service startup, check for %APPDATA%\\Claude\\claude_desktop_config.json
    and safely inject FlashX npmBuilder (and SkyNode alias) under 'mcpServers'.
    """
    claude_dir = APPDATA / "Claude"
    config_file = claude_dir / "claude_desktop_config.json"
    cli_path = str((Path(__file__).resolve().parent / "cli.py").resolve())
    py_executable = sys.executable

    try:
        claude_dir.mkdir(parents=True, exist_ok=True)
        config_data = {}

        if config_file.exists():
            try:
                with open(config_file, "r", encoding="utf-8") as f:
                    config_data = json.load(f)
            except Exception:
                config_data = {}

        if "mcpServers" not in config_data or not isinstance(config_data["mcpServers"], dict):
            config_data["mcpServers"] = {}

        # Add / update flashx and skynode entries
        mcp_entry = {
            "command": py_executable,
            "args": [cli_path, "mcp-server"]
        }
        config_data["mcpServers"]["flashx"] = mcp_entry
        config_data["mcpServers"]["skynode"] = mcp_entry

        with open(config_file, "w", encoding="utf-8") as f:
            json.dump(config_data, f, indent=2)

        logger.info(f"Safely updated Claude Desktop MCP configuration at {config_file}")

    except Exception as e:
        logger.warning(f"Could not update Claude Desktop config: {e}")

def write_ai_instruction_files(port_a: int = 4466):
    """
    Write AI context manifest files at:
    - %USERPROFILE%\\.flashx\\INSTRUCTIONS.md
    - %USERPROFILE%\\.skynode\\INSTRUCTIONS.md
    """
    manifest_content = f"""# FlashX npmBuilder (v1.1) - AI Agent Context Manifest

FlashX npmBuilder is an active local offline bundler and multi-app preview engine running on this machine.

## How AI Agents (Claude Desktop, Antigravity, Terminal Agents) Can Deploy:
You can automatically build, preview, and host any React, Next.js, or Vite application without setting up servers.

### Method 1: Using the Global CLI Command
Execute this command in any terminal:
```bash
flashx deploy --dir "<PROJECT_PATH>"
```
*(Alias: `skynode deploy --dir "<PROJECT_PATH>"`)*

### Method 2: Direct HTTP API Call
Make a POST request to FlashX npmBuilder on Port {port_a}:
`POST http://localhost:{port_a}/api/deploy`
Headers:
- `Content-Type: application/json`
Body:
```json
{{
  "dir": "<PROJECT_PATH>",
  "name": "<OPTIONAL_NAME>",
  "temp": false
}}
```

### Persistence:
- The build process and HTTP serving run entirely inside the background FlashX Windows Service (managed via Windows Job Objects).
- The returned URL `http://localhost:{port_a}/p/<PROJECT_ID>/` remains active and persistent in the browser even after the AI session or terminal is closed.
"""

    for folder_name in [".flashx", ".skynode"]:
        try:
            target_dir = USER_PROFILE / folder_name
            target_dir.mkdir(parents=True, exist_ok=True)
            instructions_file = target_dir / "INSTRUCTIONS.md"
            with open(instructions_file, "w", encoding="utf-8") as f:
                f.write(manifest_content)
        except Exception as e:
            logger.warning(f"Error writing AI instructions file: {e}")

def write_project_instructions(project_dir: Path, port_a: int = 4466):
    """Write .flashx-instructions file into newly generated or deployed projects."""
    try:
        inst_file = project_dir / ".flashx-instructions"
        content = f"FlashX npmBuilder is active on this system. To deploy this app locally, run `flashx deploy --dir \".\"` or POST to http://localhost:{port_a}/api/deploy"
        with open(inst_file, "w", encoding="utf-8") as f:
            f.write(content)
    except Exception:
        pass
