#!/bin/sh
id=$(docker ps -q --filter 'name=^/pixel-workshop-20261223$' --filter label=workshop.offline=20261223) || exit 1
if [ -n "$id" ]; then docker stop "$id"; fi
