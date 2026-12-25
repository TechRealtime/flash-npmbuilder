@echo off
setlocal
title FlashX npmBuilder Service - Direct Python Runner

echo ===================================================
echo             FlashX npmBuilder Engine
echo          Running directly in Python 3.12
echo ===================================================
echo.

cd /d "%~dp0"

:: Check Python
where py >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    set PY_CMD=py -3.12
) else (
    set PY_CMD=python
)

echo [*] Starting FlashX npmBuilder dual-port services...
echo [*] Target AppData: %%LOCALAPPDATA%%\FlashNodeWeb
echo [*] Ports: 4466, 4477, 4588, 5265, 3298, 9078, 4578, 6124, 7349, 8192, 9214, 5842, 6791, 3847, 8564, 4921
echo.

%PY_CMD% main.py

if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [!] Service exited with error code %ERRORLEVEL%
    pause
)
