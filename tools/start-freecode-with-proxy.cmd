@echo off
setlocal EnableExtensions
rem Start FreeCode through the normal HTTP proxy without enabling TUN.
rem Usage: start-freecode-with-proxy.cmd [http://proxy-host:port]

set "FREECODE_EXE=%LOCALAPPDATA%\Programs\freecode\freecode.exe"
if not exist "%FREECODE_EXE%" (
  echo FreeCode desktop was not found at:
  echo   %FREECODE_EXE%
  echo Update FREECODE_EXE in this script if it is installed elsewhere.
  pause
  exit /b 1
)

tasklist /FI "IMAGENAME eq freecode.exe" /NH 2>nul | find /I "freecode.exe" >nul
if not errorlevel 1 (
  echo FreeCode is already running.
  echo Fully quit it from the tray first ^(including the background process^), then run this script again.
  echo This script will not close FreeCode or discard your work.
  pause
  exit /b 2
)

set "PROXY_URL=%~1"
if not defined PROXY_URL set "PROXY_URL=%HTTPS_PROXY%"
if not defined PROXY_URL set "PROXY_URL=%HTTP_PROXY%"
if not defined PROXY_URL set "PROXY_URL=http://127.0.0.1:7897"

rem FreeCode embeds Node 24. Node's fetch ignores HTTP(S)_PROXY unless this flag is set.
rem Setting it only in this process means no system-wide environment change is needed.
rem Clear Electron's "run as Node" switch inherited from some terminals/IDEs.
set "ELECTRON_RUN_AS_NODE="
set "NODE_USE_ENV_PROXY=1"
set "HTTP_PROXY=%PROXY_URL%"
set "HTTPS_PROXY=%PROXY_URL%"
set "ALL_PROXY=%PROXY_URL%"
if not defined NO_PROXY set "NO_PROXY=localhost,127.0.0.1,::1,[::1]"

echo Starting FreeCode with normal proxy:
echo   %PROXY_URL%
echo DSH FreeCode Connect will follow the new relay automatically.
rem Detach output handles so callers that capture this script's stdout do not wait for the GUI to exit.
start "" "%FREECODE_EXE%" >nul 2>&1
endlocal
