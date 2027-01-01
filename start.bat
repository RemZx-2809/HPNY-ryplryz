@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo Starting Happy New Year Text-Particle Portrait server...

where node >nul 2>nul
if %errorlevel%==0 (
    start "" "http://localhost:3000"
    node server.js
    goto :eof
)

where python >nul 2>nul
if %errorlevel%==0 (
    start "" "http://localhost:3000"
    python server.py
    goto :eof
)

echo [ERROR] Neither Node.js nor Python was found in PATH.
pause
