@echo off
for /f %%i in ('docker ps -q --filter "name=^/pixel-workshop-20261223$" --filter "label=workshop.offline=20261223"') do docker stop %%i
