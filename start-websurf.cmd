@echo off
setlocal
cd /d "%~dp0"
set "HOST=127.0.0.1"
set "PORT=4173"
echo WebSurf - XENOSCAPE-RENAISSANCE-001 - Draft/HOLD
echo Open http://127.0.0.1:4173/evaluator.html in your desktop browser.
echo Keep this window open while playing. Press Ctrl+C to stop.
echo.
where node >nul 2>nul
if not errorlevel 1 goto node
where py >nul 2>nul
if not errorlevel 1 goto pythonlauncher
where python >nul 2>nul
if not errorlevel 1 goto python
echo Install Node.js 22+ or Python 3, then run this file again.
pause
exit /b 1
:node
node tools\serve.mjs
goto done
:pythonlauncher
py -3 tools\serve.py
goto done
:python
python tools\serve.py
:done
if errorlevel 1 pause
