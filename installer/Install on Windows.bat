@echo off
title All Vid Save installer
cd /d "%~dp0"
echo.
echo  All Vid Save installer
echo  1 = Install or update   2 = Remove
set /p choice=Type 1 or 2 and press Enter: 
if "%choice%"=="2" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install\install_windows.ps1" -Remove
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install\install_windows.ps1"
)
echo.
pause
