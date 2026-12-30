@echo off
chcp 65001 >nul
title Website Scroll Video
cd /d "%~dp0"
if not exist "app\node.exe" goto unzip
"app\node.exe" "app\server\start.mjs"
if errorlevel 1 pause
exit /b
:unzip
echo.
echo   Please unzip the whole folder first: right-click the ZIP and choose Extract All.
echo   Then open the new folder and double-click Start.
echo.
pause
