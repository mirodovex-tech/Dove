@echo off
setlocal
cd /d "%~dp0backend"
where node >nul 2>nul
if errorlevel 1 (
  echo Install a supported Node.js LTS release, then reopen this launcher.
  pause
  exit /b 1
)
if not exist "node_modules\tsx\package.json" (
  echo First open a terminal in the backend folder and run:
  echo npm.cmd ci --ignore-scripts
  echo Then reopen this launcher.
  pause
  exit /b 1
)
call npm.cmd run capacity
pause
