@echo off
setlocal
cd /d "%~dp0" || goto fail
docker version --format "{{.Server.Os}}/{{.Server.Arch}}" || goto nodocker
set "platform="
for /f "delims=" %%p in ('docker version --format "{{.Server.Os}}/{{.Server.Arch}}"') do set "platform=%%p"
set "arch="
if "%platform%"=="linux/amd64" set "arch=amd64"
if "%platform%"=="linux/arm64" set "arch=arm64"
if not defined arch goto nodocker
set "project=pixel-workshop-20261223"
for /f %%i in ('docker ps -q --filter "name=^/%project%$" --filter "label=workshop.offline=20261223"') do goto ready
docker load -i pixel-workshop.tar || goto fail
docker run -d --rm --pull=never --name %project% --label workshop.offline=20261223 --read-only --cap-drop=ALL --security-opt=no-new-privileges -p 127.0.0.1:18080:18080 -p 127.0.0.1:5308:5308 pixel-workshop:20261223-%arch% || goto fail
:ready
echo Open http://127.0.0.1:18080/
echo To stop, double-click Stop-Windows.cmd
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:18080/"
exit /b 0
:nodocker
echo Start Docker Desktop in Linux containers mode. Requires AMD64 or ARM64.
:fail
echo See README.txt for help.
pause
exit /b 1
