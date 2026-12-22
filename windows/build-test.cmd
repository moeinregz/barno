@echo off
setlocal
rem Use a clean checkout on a test workstation. No SQL commands are executed.
pushd "%~dp0..\server" || exit /b 1
call npm ci || goto fail
node ..\windows\prepare-test.cjs || goto fail
set "DATABASE_URL=sqlserver://localhost:1433;database=BarnoTest;schema=barno;encrypt=true"
call node_modules\.bin\prisma.cmd generate --schema prisma\windows.prisma || goto fail
popd
pushd "%~dp0..\client" || exit /b 1
call npm ci || goto fail
set "VITE_LOCAL_NETWORK=true"
call npm run build || goto fail
popd
echo Test build ready. No database changes were made.
exit /b 0
:fail
popd
exit /b 1
