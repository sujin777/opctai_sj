@echo off
setlocal
cd /d "%~dp0"

echo [1/3] Starting Google Gemini Server (http://localhost:5000)...
start "Gemini Server" /D "%~dp0server" cmd /k "npm run server"

echo [2/3] Starting Google Gemini Client (http://localhost:5173)...
start "Gemini Client" /D "%~dp0client" cmd /k "npm run dev"

timeout /t 3 /nobreak > nul

echo [3/3] Opening ELDO Browser...
where cab >nul 2>&1
if %errorlevel%==0 (
    call cab open http://localhost:5173
) else (
    call eldo start http://localhost:5173
)
