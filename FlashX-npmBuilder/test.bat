@echo off
setlocal
title FlashX npmBuilder v1.1 - Unified Test Runner

echo ===================================================
echo             FlashX npmBuilder v1.1 Test Runner
echo      (React Web Dashboard + Python FastAPI Engine)
echo ===================================================
echo.

cd /d "%~dp0"

echo [1/2] Building React Web Dashboard (frontend/dist)...
cd frontend
call npm run build
if %ERRORLEVEL% NEQ 0 (
    echo [!] Frontend build encountered an error, continuing anyway...
)
cd ..

echo.
echo [2/2] Launching Python Backend Service on Dual-Ports...
cd backend
call test.bat
