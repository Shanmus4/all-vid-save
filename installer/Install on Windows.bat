@echo off
title All Vid Save installer
cd /d "%~dp0"
echo.
echo  All Vid Save installer
echo  1 = Install (or update everything, downloads the tools again)
echo  2 = Remove
echo  3 = Update only (quick: new extension and helper, no big downloads)
set /p choice=Type 1, 2 or 3 and press Enter: 
if "%choice%"=="2" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install\install_windows.ps1" -Remove
) else if "%choice%"=="3" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install\install_windows.ps1" -SkipTools
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install\install_windows.ps1"
)
echo.
pause
