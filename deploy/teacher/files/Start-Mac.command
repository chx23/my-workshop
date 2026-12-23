#!/bin/sh
cd "$(dirname "$0")" || exit 1
sh start.sh || { echo "按回车键关闭"; read -r reply; exit 1; }
sleep 2
open http://127.0.0.1:18080/
