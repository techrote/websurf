@echo off
setlocal EnableExtensions DisableDelayedExpansion
pushd "%~dp0"
if errorlevel 1 (
  echo Could not open the WebSurf folder.
  pause
  exit /b 1
)

echo Play WebSurf at http://127.0.0.1:4173/
echo.
call start-websurf.cmd
set "WEBSURF_EXIT_CODE=%errorlevel%"
popd
exit /b %WEBSURF_EXIT_CODE%
