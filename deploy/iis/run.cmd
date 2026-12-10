@echo off
cd /d "%~dp0"
"C:\Program Files\nodejs\node.exe" index.js >> ..\logs\server.log 2>&1
