@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0RegisterStartup.ps1"
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" echo Operation failed with exit code %RC%.
pause
exit /b %RC%
