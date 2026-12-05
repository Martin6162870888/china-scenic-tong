#!/bin/bash
# 双击打开：建立到服务器的加密隧道，然后在浏览器里打开运营后台
# 本机 3300 端口 → 服务器 127.0.0.1:3000
# 关掉这个终端窗口 = 断开隧道，后台就无法访问（这是它安全的原因）

cd "$(dirname "$0")" || exit 1

KEY="$HOME/.ssh/scenic_ops"
# 首次使用：把下面改成你的服务器地址（也可在 admin/.server.env 里写 SERVER_HOST=root@x.x.x.x 覆盖）
if [ -f "$(dirname "$0")/.server.env" ]; then . "$(dirname "$0")/.server.env"; fi
HOST="${SERVER_HOST:-root@<SERVER_IP>}"
LOCAL_PORT=3300

if [ ! -f "$KEY" ]; then
  echo "找不到密钥 $KEY"
  read -r -p "按回车关闭" _
  exit 1
fi

# 端口占用检查
if lsof -nP -iTCP:$LOCAL_PORT -sTCP:LISTEN >/dev/null 2>&1; then
  echo "本机 $LOCAL_PORT 端口已被占用，先关掉占用它的程序。"
  read -r -p "按回车关闭" _
  exit 1
fi

echo "正在建立隧道…（保持此窗口开着）"
echo "后台地址： http://localhost:$LOCAL_PORT"
echo

open "http://localhost:$LOCAL_PORT"

exec ssh -i "$KEY" \
  -o ExitOnForwardFailure=yes \
  -o ServerAliveInterval=30 \
  -o ServerAliveCountMax=3 \
  -N -L "$LOCAL_PORT:127.0.0.1:3000" "$HOST"
