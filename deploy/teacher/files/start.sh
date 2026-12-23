#!/bin/sh
set -eu
cd "$(dirname "$0")"
platform=$(docker version --format '{{.Server.Os}}/{{.Server.Arch}}') || {
    echo "请先启动 Docker Desktop 或本机 Docker 引擎。"; exit 1
}
case "$platform" in
    linux/amd64|linux/arm64) arch=${platform#linux/} ;;
    *) echo "需要 Linux 容器模式，支持 amd64 和 arm64。"; exit 1 ;;
esac
name=pixel-workshop-20261223
if [ -z "$(docker ps -q --filter name=^/${name}$ --filter label=workshop.offline=20261223)" ]; then
    docker load -i pixel-workshop.tar
    docker run -d --rm --pull=never --name "$name" --label workshop.offline=20261223 \
        --read-only --cap-drop=ALL --security-opt=no-new-privileges \
        -p 127.0.0.1:18080:18080 -p 127.0.0.1:5308:5308 "pixel-workshop:20261223-$arch"
fi
echo "打开 http://127.0.0.1:18080/ 选择汇报或游戏。"
echo "结束后在终端运行 docker stop $name"
