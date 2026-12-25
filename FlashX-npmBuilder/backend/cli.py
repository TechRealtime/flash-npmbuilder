import os
import sys
import json
import argparse
import urllib.request
import urllib.error
from pathlib import Path

CONFIG_SESSION_FILE = Path(os.environ.get("LOCALAPPDATA", Path.home() / "AppData" / "Local")) / "FlashNodeWeb" / "Configurations" / "session.json"

def get_active_session():
    if not CONFIG_SESSION_FILE.exists():
        print("[!] FlashX npmBuilder service is not running or session.json not found.", file=sys.stderr)
        print("    Please start FlashX npmBuilder service first.", file=sys.stderr)
        sys.exit(1)
    try:
        with open(CONFIG_SESSION_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        print(f"[!] Error reading session config: {e}", file=sys.stderr)
        sys.exit(1)

def cmd_status(args):
    session = get_active_session()
    port_a = session.get("port_a")
    port_b = session.get("port_b")
    lan_ip = session.get("lan_ip")
    token = session.get("session_token")

    url = f"http://localhost:{port_a}/api/probe"
    try:
        req = urllib.request.Request(url, headers={"X-FlashX-Auth": token, "X-SkyNode-Auth": token})
        with urllib.request.urlopen(req, timeout=3) as resp:
            data = json.loads(resp.read().decode())
            print("==================================================")
            print("             FlashX npmBuilder (v1.5)              ")
            print("==================================================")
            print(f"Status:       Service Online")
            print(f"Active Ports: {port_a}, {port_b}")
            print(f"LAN IP:       {lan_ip}")
            print(f"Dashboard:    http://localhost:{port_a}/")
            print("==================================================")
    except Exception as e:
        print(f"[!] Could not connect to FlashX server on port {port_a}: {e}")

def cmd_deploy(args):
    session = get_active_session()
    port_a = session.get("port_a")
    token = session.get("session_token")

    target_dir = Path(args.dir).resolve()
    if not target_dir.exists():
        print(f"[!] Error: Target directory does not exist: {target_dir}", file=sys.stderr)
        sys.exit(1)

    project_name = args.name or target_dir.name
    is_temp = str(args.temp).lower() in ("true", "1", "yes")

    print(f"[*] Deploying '{project_name}' from: {target_dir}")
    print(f"[*] Communicating with FlashX Service on Port {port_a}...")

    payload = {
        "dir": str(target_dir),
        "name": project_name,
        "temp": is_temp
    }
    json_bytes = json.dumps(payload).encode("utf-8")

    req = urllib.request.Request(
        f"http://localhost:{port_a}/api/deploy",
        data=json_bytes,
        headers={
            "Content-Type": "application/json",
            "X-FlashX-Auth": token,
            "X-SkyNode-Auth": token
        },
        method="POST"
    )

    try:
        with urllib.request.urlopen(req, timeout=900) as resp:
            res_data = json.loads(resp.read().decode("utf-8"))
            if res_data.get("success"):
                p = res_data.get("project", {})
                live_url = p.get("local_url") or f"http://localhost:{port_a}/p/{p.get('id')}/"
                lan_url = p.get("lan_url") or f"http://{session.get('lan_ip')}:{port_a}/p/{p.get('id')}/"
                print("\n==================================================")
                print("   [+] Project Deployed Successfully!")
                print(f"   Project ID:  {p.get('id')}")
                print(f"   Live URL:    {live_url}")
                print(f"   LAN URL:     {lan_url}")
                print("==================================================")
                print("Hosting runs persistently in the background.")
            else:
                print(f"[!] Deployment failed: {res_data.get('error')}", file=sys.stderr)
                sys.exit(1)
    except urllib.error.HTTPError as he:
        print(f"[!] HTTP Error {he.code}: {he.read().decode('utf-8')}", file=sys.stderr)
        sys.exit(1)
    except Exception as e:
        print(f"[!] Request error: {e}", file=sys.stderr)
        sys.exit(1)

def run_mcp_server():
    """
    Standard Model Context Protocol (MCP) JSON-RPC 2.0 stdio server
    enabling Claude Desktop & AI agents to invoke FlashX tools natively.
    """
    while True:
        try:
            line = sys.stdin.readline()
            if not line:
                break
            line = line.strip()
            if not line:
                continue

            req = json.loads(line)
            req_id = req.get("id")
            method = req.get("method")

            if method == "initialize":
                res = {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "protocolVersion": "2024-11-05",
                        "serverInfo": {
                            "name": "flashx-npmbuilder",
                            "version": "1.5.0"
                        },
                        "capabilities": {
                            "tools": {}
                        }
                    }
                }
                sys.stdout.write(json.dumps(res) + "\n")
                sys.stdout.flush()

            elif method == "tools/list":
                res = {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "tools": [
                            {
                                "name": "deploy_project",
                                "description": "Deploy a React, Vite, or Next.js web application to FlashX npmBuilder local server and get an instant live persistent URL.",
                                "inputSchema": {
                                    "type": "object",
                                    "properties": {
                                        "dir": {
                                            "type": "string",
                                            "description": "Absolute or relative directory path containing package.json"
                                        },
                                        "name": {
                                            "type": "string",
                                            "description": "Optional custom project display name"
                                        },
                                        "temp": {
                                            "type": "boolean",
                                            "description": "Whether this is a temporary session build (default false)"
                                        }
                                    },
                                    "required": ["dir"]
                                }
                            },
                            {
                                "name": "get_status",
                                "description": "Get current FlashX npmBuilder status, ports, and stored builds.",
                                "inputSchema": {
                                    "type": "object",
                                    "properties": {}
                                }
                            }
                        ]
                    }
                }
                sys.stdout.write(json.dumps(res) + "\n")
                sys.stdout.flush()

            elif method == "tools/call":
                params = req.get("params", {})
                tool_name = params.get("name")
                arguments = params.get("arguments", {})

                if tool_name == "deploy_project":
                    target_dir = arguments.get("dir")
                    proj_name = arguments.get("name")
                    is_temp = arguments.get("temp", False)

                    session = get_active_session()
                    port_a = session.get("port_a")
                    token = session.get("session_token")

                    payload = {
                        "dir": str(Path(target_dir).resolve()),
                        "name": proj_name or Path(target_dir).name,
                        "temp": bool(is_temp)
                    }
                    data_bytes = json.dumps(payload).encode("utf-8")
                    http_req = urllib.request.Request(
                        f"http://localhost:{port_a}/api/deploy",
                        data=data_bytes,
                        headers={"Content-Type": "application/json", "X-FlashX-Auth": token, "X-SkyNode-Auth": token},
                        method="POST"
                    )
                    with urllib.request.urlopen(http_req, timeout=300) as h_resp:
                        h_data = json.loads(h_resp.read().decode())
                        p = h_data.get("project", {})
                        live_url = p.get("local_url")

                    res = {
                        "jsonrpc": "2.0",
                        "id": req_id,
                        "result": {
                            "content": [
                                {
                                    "type": "text",
                                    "text": f"Successfully built and deployed project '{p.get('name')}'. Live URL: {live_url}"
                                }
                            ]
                        }
                    }
                    sys.stdout.write(json.dumps(res) + "\n")
                    sys.stdout.flush()

                elif tool_name == "get_status":
                    session = get_active_session()
                    res = {
                        "jsonrpc": "2.0",
                        "id": req_id,
                        "result": {
                            "content": [
                                {
                                    "type": "text",
                                    "text": f"FlashX npmBuilder is Online on active service ports: {session.get('port_a')}, {session.get('port_b')}."
                                }
                            ]
                        }
                    }
                    sys.stdout.write(json.dumps(res) + "\n")
                    sys.stdout.flush()

        except Exception as e:
            err_res = {
                "jsonrpc": "2.0",
                "id": req_id if "req_id" in locals() else None,
                "error": {
                    "code": -32603,
                    "message": str(e)
                }
            }
            sys.stdout.write(json.dumps(err_res) + "\n")
            sys.stdout.flush()

def main():
    parser = argparse.ArgumentParser(description="FlashX npmBuilder CLI")
    subparsers = parser.add_subparsers(dest="command")

    # deploy
    deploy_parser = subparsers.add_parser("deploy", help="Deploy project directory to FlashX npmBuilder")
    deploy_parser.add_argument("--dir", required=True, help="Directory path to project")
    deploy_parser.add_argument("--name", help="Optional project name")
    deploy_parser.add_argument("--temp", default=False, help="Enable temporary build")

    # status
    subparsers.add_parser("status", help="Get service status and active ports")

    # mcp-server
    subparsers.add_parser("mcp-server", help="Run Model Context Protocol server on stdio for Claude Desktop")

    args = parser.parse_args()

    if args.command == "deploy":
        cmd_deploy(args)
    elif args.command == "status":
        cmd_status(args)
    elif args.command == "mcp-server":
        run_mcp_server()
    else:
        parser.print_help()

if __name__ == "__main__":
    main()
