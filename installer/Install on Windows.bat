@echo off
title All Vid Save installer
cd /d "%~dp0"
echo.
echo  Installing All Vid Save. This takes a few minutes the first time.
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install\install_windows.ps1"
echo.
pause
