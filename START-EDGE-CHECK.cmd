@echo off
setlocal
cd /d "%~dp0backend"
where node >nul 2>nul
if errorlevel 1 (
  echo Install a supported Node.js LTS release, then reopen this launcher.
  pause
  exit /b 1
)
node scripts/capacity/serve-diagnostic.mjs
if errorlevel 1 pause
