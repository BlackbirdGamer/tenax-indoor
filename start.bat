@echo off
REM Arranca Rodillo 3D en este PC y lo abre en Chrome o Edge (Brave y Firefox no permiten Bluetooth web).
cd /d "%~dp0"
set URL=http://localhost:8642/
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" %URL%
) else if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" (
  start "" "%LocalAppData%\Google\Chrome\Application\chrome.exe" %URL%
) else (
  start "" msedge %URL%
)
python -m http.server 8642 --bind 127.0.0.1
