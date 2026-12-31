@echo off
rem Chrome starts this file. It runs the helper with the Python that the installer put next to it.
cd /d "%~dp0"
"%~dp0..\python\python.exe" -B -m avs_helper
