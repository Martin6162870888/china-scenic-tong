#!/usr/bin/env bash
# China景区游玩通 · 运营后台部署脚本（在服务器上以 root 执行）
# 用法：
#   tar xzf scenic-ops.tar.gz -C /tmp
#   bash /tmp/scenic-ops/deploy-server.sh "1.2.3.4 5.6.7.8"
# 参数：允许访问的 IP 列表（空格分隔）。不传则只监听本机，需走 SSH 隧道。

set -euo pipefail

ALLOW_IPS="${1:-}"
APP_DIR=/opt/scenic-ops
NODE_DIR=/opt/node
NODE_VER=v22.22.0
SRC="$(cd "$(dirname "$0")" && pwd)"

log() { printf '\033[36m[deploy]\033[0m %s\n' "$*"; }

[ "$(id -u)" = "0" ] || { echo "请用 root 执行"; exit 1; }

log "1/7 安装基础依赖"
if command -v apt-get >/dev/null 2>&1; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq curl tar xz-utils ca-certificates >/dev/null
  PKG=apt
elif command -v dnf >/dev/null 2>&1; then
  dnf install -y -q curl tar xz ca-certificates >/dev/null
  PKG=dnf
else
  yum install -y -q curl tar xz ca-certificates >/dev/null
  PKG=yum
fi

log "2/7 安装 Node ${NODE_VER}（官方二进制，避免发行版源版本过旧）"
if [ ! -x "$NODE_DIR/bin/node" ]; then
  ARCH=$(uname -m); case "$ARCH" in x86_64) A=x64;; aarch64) A=arm64;; *) A=x64;; esac
  URL="https://registry.npmmirror.com/-/binary/node/${NODE_VER}/node-${NODE_VER}-linux-${A}.tar.xz"
  mkdir -p "$NODE_DIR"
  curl -fsSL "$URL" -o /tmp/node.tar.xz
  tar -xJf /tmp/node.tar.xz -C "$NODE_DIR" --strip-components=1
  ln -sf "$NODE_DIR/bin/node" /usr/local/bin/node
  ln -sf "$NODE_DIR/bin/npm" /usr/local/bin/npm || true
fi
node -v

log "3/7 同步代码到 ${APP_DIR}"
mkdir -p "$APP_DIR" "$APP_DIR/data"
if [ -f "$APP_DIR/data/store.json" ]; then
  # 已有线上数据：保留运营改动，代码整体覆盖
  cp "$APP_DIR/data/store.json" /tmp/store.keep.json
  tar -C "$SRC" --exclude=data/store.json -cf - . | tar -C "$APP_DIR" -xf -
  cp /tmp/store.keep.json "$APP_DIR/data/store.json"
  log "保留线上 data/store.json"
else
  # 首次部署：带上当前数据，否则会回落到 seed.json（景区数、线索数都会变少）
  tar -C "$SRC" -cf - . | tar -C "$APP_DIR" -xf -
  log "首次部署，使用包内 data/store.json"
fi

log "4/7 创建运行用户"
id scenic >/dev/null 2>&1 || useradd -r -s /sbin/nologin -d "$APP_DIR" scenic
chown -R scenic:scenic "$APP_DIR"

log "5/7 写入 systemd 服务（只监听 127.0.0.1:3000）"
cat > /etc/systemd/system/scenic-ops.service <<'UNIT'
[Unit]
Description=Scenic Ops Console
After=network.target

[Service]
Type=simple
User=scenic
WorkingDirectory=/opt/scenic-ops
Environment=PORT=3000
Environment=HOST=127.0.0.1
Environment=NODE_ENV=production
ExecStart=/opt/node/bin/node /opt/scenic-ops/server.js
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable scenic-ops >/dev/null 2>&1 || true
systemctl restart scenic-ops

log "6/7 配置 Nginx 反向代理"
if [ -z "$ALLOW_IPS" ]; then
  log "未提供 IP 白名单 → 跳过 Nginx，后台只监听本机 127.0.0.1:3000"
  log "访问方式：在你自己电脑上执行 ssh -L 3000:127.0.0.1:3000 root@<服务器IP>，然后开 http://localhost:3000"
else
  if ! command -v nginx >/dev/null 2>&1; then
    if [ "$PKG" = "apt" ]; then apt-get install -y -qq nginx >/dev/null; else $PKG install -y -q nginx >/dev/null; fi
  fi
  ALLOW_CONF=""
  for ip in $ALLOW_IPS; do ALLOW_CONF="${ALLOW_CONF}    allow ${ip};\n"; done
  cat > /etc/nginx/conf.d/scenic-ops.conf <<NGINX
server {
    listen 80 default_server;
    server_name _;
    client_max_body_size 20m;

$(printf "%b" "$ALLOW_CONF")    deny all;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_read_timeout 120s;
    }
}
NGINX
  nginx -t && systemctl enable nginx >/dev/null 2>&1 || true
  systemctl restart nginx
fi

log "7/7 防火墙"
if command -v ufw >/dev/null 2>&1 && ufw status | grep -q active; then
  ufw allow 22/tcp >/dev/null 2>&1 || true
  if [ -n "$ALLOW_IPS" ]; then ufw allow 80/tcp >/dev/null 2>&1 || true; fi
  ufw --force enable >/dev/null 2>&1 || true
elif command -v firewall-cmd >/dev/null 2>&1 && systemctl is-active --quiet firewalld; then
  firewall-cmd --permanent --add-service=http >/dev/null 2>&1 || true
  firewall-cmd --permanent --add-port=3000/tcp --remove-port=3000/tcp >/dev/null 2>&1 || true
  firewall-cmd --reload >/dev/null 2>&1 || true
fi

sleep 2
systemctl --no-pager --lines=6 status scenic-ops || true
curl -s -o /dev/null -w "本机自检 http://127.0.0.1:3000 → %{http_code}\n" http://127.0.0.1:3000/ || true

log "完成。默认账号见启动日志（admin888，首次登录请立即改密码）"
log "日志：journalctl -u scenic-ops -f"
