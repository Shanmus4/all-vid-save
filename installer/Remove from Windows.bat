@echo off
title Remove All Vid Save
cd /d "%~dp0"
echo.
echo  Removing the All Vid Save helper and its tools. Your saved videos stay.
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install\install_windows.ps1" -Remove
echo.
pause
