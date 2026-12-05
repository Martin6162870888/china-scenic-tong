#!/bin/zsh
# 双击即可启动「景区游玩通」运营后台
cd "$(dirname "$0")" || exit 1
PORT=3000
# 端口被占用时自动顺延
while lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; do
  PORT=$((PORT+1))
  [ $PORT -gt 3010 ] && { echo "3000-3010 都被占用，请先关闭占用进程"; read -n 1; exit 1; }
done
export PORT
echo "启动中…  访问地址 http://localhost:$PORT"
echo "默认账号 admin / admin888    关闭窗口即停止"
sleep 1
open "http://localhost:$PORT"
exec node server.js
