@echo off
setlocal
title FlashX npmBuilder v1.5 - Release Packager

echo ===================================================
echo             FlashX npmBuilder v1.5 Packager
echo ===================================================
echo.

cd /d "%~dp0"

echo [1/3] Compiling React Frontend...
cd frontend
call npm run build
if %ERRORLEVEL% NEQ 0 (
    echo [!] Frontend build failed.
    pause
    exit /b %ERRORLEVEL%
)
cd ..

echo.
echo [2/3] Compiling Python Backend to Executable...
cd backend
call build.bat
cd ..

echo.
echo [3/3] Packaging Distribution Bundle...
if exist "backend\dist\FlashXService" (
    xcopy /E /I /Y "frontend\dist" "backend\dist\FlashXService\frontend\dist"
    echo.
    echo ===================================================
    echo [*] Complete FlashX npmBuilder Portable Application Ready!
    echo Location: %~dp0backend\dist\FlashXService\
    echo ===================================================
)

pause
