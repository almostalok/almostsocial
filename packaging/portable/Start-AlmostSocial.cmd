@echo off
setlocal
"%~dp0runtime\node.exe" "%~dp0app\scripts\start-portable.mjs" %*
if errorlevel 1 pause
