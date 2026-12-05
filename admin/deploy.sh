#!/usr/bin/env bash
# 从本机把运营后台发到服务器并执行部署
# 用法：bash deploy.sh <服务器IP> "<允许访问的IP列表，可空>"
# 例：bash deploy.sh <服务器IP> "1.2.3.4"

set -euo pipefail

HOST="${1:?用法: bash deploy.sh <服务器IP> \"<允许IP列表>\"}"
ALLOW_IPS="${2:-}"
KEY="$HOME/.ssh/scenic_ops"
LOCAL_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "[1/3] 打包"
tar -czf /tmp/scenic-ops.tar.gz -C "$LOCAL_DIR" \
  --exclude=node_modules --exclude='*.log' --exclude='.DS_Store' .

echo "[2/3] 上传到 ${HOST}"
scp -i "$KEY" -o StrictHostKeyChecking=accept-new /tmp/scenic-ops.tar.gz root@"$HOST":/tmp/

echo "[3/3] 远端解包并部署"
ssh -i "$KEY" -o StrictHostKeyChecking=accept-new root@"$HOST" \
  "rm -rf /tmp/scenic-ops && mkdir -p /tmp/scenic-ops && tar xzf /tmp/scenic-ops.tar.gz -C /tmp/scenic-ops && bash /tmp/scenic-ops/deploy-server.sh '${ALLOW_IPS}'"

echo "完成。"
