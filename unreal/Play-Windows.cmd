@echo off
setlocal
cd /d "%~dp0"
if not defined UE_ROOT set "UE_ROOT=C:\Program Files\Epic Games\UE_5.6"
set "UE_BIN=%UE_ROOT%\Engine\Binaries\Win64"
if not exist "%UE_BIN%\UnrealEditor.exe" (
  echo Unreal Engine 5.6 not found. Set UE_ROOT to your engine installation folder.
  goto fail
)
where node >nul 2>nul || goto neednode
where npm >nul 2>nul || goto neednode
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" || goto neednode
node Tools\verify.mjs || goto fail
pushd ..\aetherfall
if not exist "node_modules\ws\package.json" (
  call npm ci --omit=dev --no-audit --no-fund
  if errorlevel 1 (
    popd
    goto fail
  )
)
popd
call "%UE_ROOT%\Engine\Build\BatchFiles\Build.bat" AetherfallEditor Win64 Development -Project="%CD%\Aetherfall.uproject" -WaitMutex
if errorlevel 1 goto fail
if not exist "Content\Aether\M_21.uasset" goto generate
if exist "Saved\Materials-v1.ready" goto launch
:generate
"%UE_BIN%\UnrealEditor-Cmd.exe" "%CD%\Aetherfall.uproject" -run=pythonscript -script="%CD%\Tools\prepare.py" -unattended -nop4 -nosplash -nullrhi
if errorlevel 1 goto fail
if not exist "Saved\Materials-v1.ready" goto fail
:launch
node Tools\launch.mjs "%UE_BIN%\UnrealEditor.exe"
if errorlevel 1 goto fail
exit /b 0
:neednode
echo Install Node.js 24 LTS including npm first.
:fail
echo Setup stopped. Check the message above and Saved\Logs.
pause
exit /b 1
