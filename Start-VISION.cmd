@echo off
cd /d "%~dp0"
where node >nul 2>&1 || (echo Install Node.js 20 or later to start VISION. & pause & exit /b 1)
set PORT=4179
start "" http://127.0.0.1:4179
node server.cjs
pause
