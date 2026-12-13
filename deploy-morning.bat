@echo off
cd /d "%~dp0"
set NODE_NO_WARNINGS=1
echo Starting Morning setup from: %CD%
call npm run deploy:morning
echo.
pause
