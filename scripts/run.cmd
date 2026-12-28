@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "ACTION="
if /i "%~1"=="update" set "ACTION=update"
if /i "%~1"=="watch" set "ACTION=watch"
if /i "%~1"=="resume" set "ACTION=resume"
if /i "%~1"=="stop" set "ACTION=stop"
if /i "%~1"=="status" set "ACTION=status"
if not defined ACTION (
    echo Usage: run.cmd update ^| watch ^| resume ^| stop ^| status
    exit /b 2
)

pushd "%~dp0.." || (
    echo Cannot open the project folder.
    pause
    exit /b 1
)

for %%I in (node.exe) do set "NODE_BIN=%%~$PATH:I"
call :checkNode
if not errorlevel 1 goto run
set "NODE_BIN=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
call :checkNode
if not errorlevel 1 goto run
echo Could not find Node.js 22 or later. Check your PATH or Codex runtime.
goto failed

:checkNode
if not defined NODE_BIN exit /b 1
if not exist "%NODE_BIN%" exit /b 1
"%NODE_BIN%" -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)" >nul 2>&1
exit /b %errorlevel%

:run
if "%ACTION%"=="resume" echo Resuming timed collection. Close this window to stop.
if "%ACTION%"=="watch" echo Press Ctrl+C or close this window to stop.
"%NODE_BIN%" radar.mjs %ACTION%
if not "%errorlevel%"=="0" goto failed
if "%ACTION%"=="watch" goto done
if "%ACTION%"=="resume" goto done
if not "%ACTION%"=="update" (
    pause
    goto done
)
if not exist "index.html" (
    echo Dashboard index.html was not created.
    goto failed
)
start "" "%CD%\index.html"
if errorlevel 1 (
    echo Could not open the dashboard. Open index.html manually.
    goto failed
)

:done
popd
exit /b 0

:failed
echo Radar %ACTION% failed. See details above.
popd
pause
exit /b 1
