@echo off
setlocal EnableExtensions
title GRAMVISTA V6.1 Launcher

REM 1. Change to the project directory containing this script
cd /d "%~dp0"

echo ========================================================
echo   GRAMVISTA V6.1 — Tamil Nadu Infrastructure Platform
echo ========================================================
echo.

REM 2. Check Node.js installation
where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH.
    echo Please install Node.js 22 LTS from https://nodejs.org/
    echo.
    pause
    exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do set NODE_VER=%%v
echo [OK] Detected Node.js %NODE_VER%

REM 3. Check if dependencies are installed (never silently reinstall)
if not exist "node_modules" (
    echo [ERROR] Dependencies are not installed (node_modules folder missing).
    echo Run the following commands in PowerShell or Command Prompt:
    echo   npm.cmd ci
    echo   npm.cmd run setup
    echo   npm.cmd run build
    echo.
    pause
    exit /b 1
)

REM 4. Check environment file
if not exist ".env.local" (
    echo [WARN] .env.local not found. Copy .env.example to .env.local and set APP_SECRET.
    echo        Or run .\start-gramvista.ps1 to generate one automatically.
    echo.
)

REM 5. Check database initialization
if not exist ".data\gramvista" (
    echo [WARN] Local database not found at .data\gramvista.
    echo        Run "npm.cmd run setup" before first login.
    echo.
)

REM 6. Check production build
if not exist ".next\BUILD_ID" (
    echo [ERROR] Production build not found (.next\BUILD_ID missing).
    echo Run "npm.cmd run build" first, then launch this file again.
    echo.
    pause
    exit /b 1
)

REM 7. Launch application and keep window open on exit/error
echo [OK] Starting GRAMVISTA V6.1...
echo [URL] http://localhost:3000
echo.
call npm.cmd run start
set EXIT_CODE=%ERRORLEVEL%
echo.
echo Server exited with code %EXIT_CODE%.
pause
exit /b %EXIT_CODE%
