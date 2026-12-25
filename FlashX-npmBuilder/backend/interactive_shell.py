import os
import sys
import subprocess
import asyncio
import logging
from typing import Dict, Any, Optional
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, HTTPException, Query

from security import verify_token
from job_manager import job_manager

logger = logging.getLogger("FlashX.InteractiveShell")
shell_router = APIRouter()

@shell_router.websocket("/ws/shell")
async def websocket_shell_endpoint(websocket: WebSocket, token: Optional[str] = Query(None)):
    # Verify session handshake token
    if not verify_token(token):
        await websocket.close(code=4003, reason="Unauthorized Handshake")
        return

    await websocket.accept()

    await websocket.send_json({
        "type": "system",
        "message": "Connected to FlashX Interactive Terminal. Ready for commands.\n"
    })

    current_process: Optional[subprocess.Popen] = None

    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type")

            if msg_type == "command":
                cmd = data.get("cmd", "").strip()
                if not cmd:
                    continue

                await websocket.send_json({
                    "type": "input_echo",
                    "text": f"> {cmd}\n"
                })

                # Terminate any previously running command in this shell session
                if current_process and current_process.poll() is None:
                    job_manager.terminate_job(f"shell_{current_process.pid}")

                # Execute in PowerShell or CMD
                shell_cmd = cmd
                env = os.environ.copy()
                env["FORCE_COLOR"] = "0"
                env["TERM"] = "xterm-color"

                try:
                    current_process = job_manager.create_process_in_job(
                        shell_cmd,
                        env=env,
                        job_id=f"shell_interactive"
                    )

                    # Read stdout asynchronously
                    loop = asyncio.get_event_loop()

                    def read_lines():
                        lines = []
                        if current_process and current_process.stdout:
                            for line in iter(current_process.stdout.readline, ""):
                                lines.append(line)
                        return lines

                    # Stream lines
                    while current_process.poll() is None:
                        line = await loop.run_in_executor(None, current_process.stdout.readline)
                        if line:
                            await websocket.send_json({
                                "type": "stdout",
                                "text": line
                            })
                        else:
                            await asyncio.sleep(0.05)

                    # Remainder output
                    rest = await loop.run_in_executor(None, current_process.stdout.read)
                    if rest:
                        await websocket.send_json({
                            "type": "stdout",
                            "text": rest
                        })

                    await websocket.send_json({
                        "type": "system",
                        "message": f"\n[Process exited with code {current_process.returncode}]\n"
                    })

                except Exception as ex:
                    await websocket.send_json({
                        "type": "stderr",
                        "text": f"Execution error: {ex}\n"
                    })

            elif msg_type == "interrupt":
                if current_process and current_process.poll() is None:
                    job_manager.terminate_job("shell_interactive")
                    await websocket.send_json({
                        "type": "system",
                        "message": "^C (Command Interrupted)\n"
                    })

    except WebSocketDisconnect:
        logger.info("Shell WebSocket disconnected")
        if current_process and current_process.poll() is None:
            job_manager.terminate_job("shell_interactive")
    except Exception as e:
        logger.warning(f"Shell socket error: {e}")
