@echo off
chcp 65001 >nul
cd /d "%~dp0client"
call npm install || goto :err
call npm run build || goto :err
if not exist "..\server\public" mkdir "..\server\public"
del /q /s "..\server\public\*" >nul 2>&1
xcopy /e /y /i "dist\*" "..\server\public\" >nul
echo OK: frontend built. Restart the server and press Ctrl+F5 in the browser.
exit /b 0
:err
echo BUILD FAILED
exit /b 1
