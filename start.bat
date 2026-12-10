@echo off
cd /d "%~dp0"
title TradingDesk Launcher

echo ==================================================
echo   A-Share Trading Desk - Local Launcher
echo   Browser will open : http://localhost:8080
echo   Phone (same WiFi) : http://YOUR-LAN-IP:8080
echo   Close the node window = stop the service
echo ==================================================
echo.

rem ---- 1. locate node.exe ----
set "NODE_BIN="
where node >nul 2>nul && set "NODE_BIN=node"
if not defined NODE_BIN if exist "D:\Program Files\node.exe" set "NODE_BIN=D:\Program Files\node.exe"
if not defined NODE_BIN if exist "C:\Program Files\nodejs\node.exe" set "NODE_BIN=C:\Program Files\nodejs\node.exe"

if not defined NODE_BIN (
  echo [ERROR] Node.js not found. Install from https://nodejs.org then retry.
  pause
  exit /b 1
)
echo Using node: %NODE_BIN%
echo.

rem ---- 2. run service in its own console window ----
start "TradingDesk-Service" "%NODE_BIN%" server/server.js

rem ---- 3. wait until port 8080 is ready (max ~40s) ----
echo Starting service, fetching live market data...
powershell -NoProfile -Command "for($i=0;$i -lt 80;$i++){ try{ $c=New-Object Net.Sockets.TcpClient('127.0.0.1',8080); $c.Close(); exit 0 } catch { Start-Sleep -Milliseconds 500 } }; exit 1"

rem ---- 4. open default browser ----
start "" "http://localhost:8080"
echo Browser opened. If nothing popped up, visit http://localhost:8080 manually.
timeout /t 3 >nul 2>nul
