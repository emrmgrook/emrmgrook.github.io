@echo off
rem Checks this evidence package. Read-only: changes nothing.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0VERIFY.ps1" -Path "%~dp0."
pause
