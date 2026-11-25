#!/usr/bin/env bash
# 幻想云盘 服务器一键部署（zzhx.cc.cd / 103.97.176.195）
# 前置：本地已 build client/dist 与 server（node:sqlite 需 Node >= 22.5）
set -euo pipefail

APP_DIR=/opt/fantasy-cloud-drive
SRC_DIR="$(cd "$(dirname "$0")" && pwd)"

# 1. 建目录
mkdir -p "$APP_DIR"
cd "$SRC_DIR"

# 2. 推源码与构建产物
rsync -az --delete \
  --exclude node_modules --exclude .git --exclude data --exclude storage --exclude .env \
  ./ "$APP_DIR/"

# 3. 生成 JWT 密钥（零硬编码：已存在则复用）
cd "$APP_DIR"
if [ ! -f .env ]; then
  JWT_SECRET=$(openssl rand -hex 48)
  cat > .env <<EOF
ADMIN_EMAIL=sifangzhiji@qq.com
ADMIN_PASSWORD=Pipi20100817
JWT_SECRET=$JWT_SECRET
PORT=8000
STORAGE_DIR=$APP_DIR/storage
DATA_DIR=$APP_DIR/data
EOF
  chmod 600 .env
  echo "[deploy] 已生成 .env（JWT_SECRET 随机 48B）"
fi

# 4. 数据目录
mkdir -p "$APP_DIR/storage" "$APP_DIR/data"

# 5. 起服务（pm2 或 nohup 兜底）
if command -v pm2 &>/dev/null; then
  pm2 delete fcd-server 2>/dev/null || true
  pm2 start server/src/index.js --name fcd-server --cwd "$APP_DIR" \
    --env "ADMIN_EMAIL=$(grep ADMIN_EMAIL .env | cut -d= -f2)" \
    --env "ADMIN_PASSWORD=$(grep ADMIN_PASSWORD .env | cut -d= -f2)" \
    --env "JWT_SECRET=$(grep JWT_SECRET .env | cut -d= -f2)" \
    --env "PORT=8000" \
    --env "STORAGE_DIR=$APP_DIR/storage" \
    --env "DATA_DIR=$APP_DIR/data" \
    --env "CLEANUP_INTERVAL_MIN=60"
  pm2 save
else
  pkill -f "fcd-server\|fantasy-cloud-drive/server/src/index.js" 2>/dev/null || true
  sleep 1
  cd "$APP_DIR"
  nohup env \
    ADMIN_EMAIL="$(grep ADMIN_EMAIL .env | cut -d= -f2)" \
    ADMIN_PASSWORD="$(grep ADMIN_PASSWORD .env | cut -d= -f2)" \
    JWT_SECRET="$(grep JWT_SECRET .env | cut -d= -f2)" \
    PORT=8000 \
    STORAGE_DIR="$APP_DIR/storage" \
    DATA_DIR="$APP_DIR/data" \
    CLEANUP_INTERVAL_MIN=60 \
    node server/src/index.js >> "$APP_DIR/fcd.out.log" 2>&1 &
fi

# 6. 探活
sleep 3
for i in $(seq 1 5); do
  code=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8000/api/auth/me || true)
  if [ "$code" = "401" ]; then echo "[deploy] OK :8000 已起（401=需鉴权，正常）"; exit 0; fi
  sleep 1
done
echo "[deploy] FAIL :8000 探活失败，日志："; tail -30 "$APP_DIR/fcd.out.log" || true
exit 1
