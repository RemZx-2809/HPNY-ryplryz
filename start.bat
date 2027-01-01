@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo Starting Happy New Year Text-Particle Portrait server...

where node >nul 2>nul
if %errorlevel%==0 (
    node server.js --open
    goto :eof
)

where python >nul 2>nul
if %errorlevel%==0 (
    python server.py --open
    goto :eof
)

echo [ERROR] Neither Node.js nor Python was found in PATH.
pause
