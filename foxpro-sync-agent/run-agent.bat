@echo off
rem Runs the FoxPro sync agent forever, writes agent.log, restarts it if it crashes.
cd /d "%~dp0"
set "NODE=node"
if exist "C:\Program Files\nodejs\node.exe" set "NODE=C:\Program Files\nodejs\node.exe"

:loop
for %%A in (agent.log) do if %%~zA gtr 20000000 move /y agent.log agent.old.log >nul 2>&1
echo [%date% %time%] starting agent >> agent.log
"%NODE%" index.js >> agent.log 2>&1
echo [%date% %time%] agent exited with code %errorlevel% - restarting in 30 seconds >> agent.log
ping -n 31 127.0.0.1 >nul
goto loop
