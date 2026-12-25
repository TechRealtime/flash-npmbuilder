@echo off
setlocal
title FlashX npmBuilder Service - Executable Packager (PyInstaller)

echo ===================================================
echo             FlashX npmBuilder Packager
echo         Compiling to standalone Executable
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

echo [*] Installing / Verifying requirements...
%PY_CMD% -m pip install -r requirements.txt

echo.
echo [*] Packaging FlashX npmBuilder into executable using PyInstaller...
%PY_CMD% -m PyInstaller --noconfirm FlashXService.spec

if %ERRORLEVEL% EQU 0 (
    echo.
    echo ===================================================
    echo [*] FlashXService.exe built successfully!
    echo Location: %~dp0dist\FlashXService\FlashXService.exe
    echo ===================================================
) else (
    echo.
    echo [!] Build failed with error code %ERRORLEVEL%
)

pause
