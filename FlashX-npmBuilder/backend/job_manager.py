import os
import sys
import subprocess
import logging
from typing import Optional, Dict, Any

logger = logging.getLogger("FlashX.JobManager")

HAS_WIN32JOB = False
if sys.platform == "win32":
    try:
        import win32job
        import win32api
        import win32con
        HAS_WIN32JOB = True
    except ImportError:
        HAS_WIN32JOB = False

class JobManager:
    """
    Manages Windows Job Objects so that terminating a build or terminal immediately
    kills the entire process tree, leaving zero orphan node.exe or child processes.
    """
    def __init__(self):
        self.active_jobs: Dict[str, Any] = {}

    def create_process_in_job(self, cmd, cwd: Optional[str] = None, env: Optional[dict] = None, job_id: Optional[str] = None) -> subprocess.Popen:
        """
        Spawns a process and binds it to a Windows Job Object with KILL_ON_JOB_CLOSE.
        """
        startupinfo = None
        creationflags = 0

        if sys.platform == "win32":
            startupinfo = subprocess.STARTUPINFO()
            startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW
            startupinfo.wShowWindow = subprocess.SW_HIDE
            # CREATE_NO_WINDOW prevents popup cmd windows
            creationflags = subprocess.CREATE_NO_WINDOW

        proc = subprocess.Popen(
            cmd,
            cwd=cwd,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            stdin=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            shell=True,
            bufsize=1,
            startupinfo=startupinfo,
            creationflags=creationflags
        )

        if HAS_WIN32JOB and sys.platform == "win32":
            try:
                # Create Job Object
                h_job = win32job.CreateJobObject(None, "")
                extended_info = win32job.QueryInformationJobObject(
                    h_job, win32job.JobObjectExtendedLimitInformation
                )
                # Ensure killing job terminates all child node processes
                extended_info["BasicLimitInformation"]["LimitFlags"] |= (
                    win32job.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
                )
                win32job.SetInformationJobObject(
                    h_job, win32job.JobObjectExtendedLimitInformation, extended_info
                )
                # Assign process to job
                win32job.AssignProcessToJobObject(h_job, proc._handle)
                
                key = job_id or f"proc_{proc.pid}"
                self.active_jobs[key] = (h_job, proc)
                logger.info(f"Process {proc.pid} assigned to Windows Job Object {key}")
            except Exception as e:
                logger.warning(f"Failed to assign process to Windows Job Object: {e}")

        return proc

    def terminate_job(self, job_id: str):
        """Terminate the job object and all associated child processes."""
        if job_id in self.active_jobs:
            h_job, proc = self.active_jobs.pop(job_id)
            if HAS_WIN32JOB and sys.platform == "win32":
                try:
                    win32job.TerminateJobObject(h_job, 1)
                    win32api.CloseHandle(h_job)
                except Exception as e:
                    logger.warning(f"Error terminating job handle: {e}")
            
            # Fallback process termination
            try:
                if proc.poll() is None:
                    if sys.platform == "win32":
                        subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True)
                    else:
                        proc.kill()
            except Exception:
                pass

    @staticmethod
    def kill_all_node_processes() -> int:
        """Emergency kill switch: terminates any running node.exe and related processes."""
        killed = 0
        if sys.platform == "win32":
            try:
                res = subprocess.run(["taskkill", "/F", "/IM", "node.exe"], capture_output=True, text=True)
                if res.returncode == 0:
                    killed += 1
            except Exception:
                pass
            try:
                subprocess.run(["taskkill", "/F", "/IM", "wrangler.exe"], capture_output=True, text=True)
            except Exception:
                pass
        return killed

job_manager = JobManager()
