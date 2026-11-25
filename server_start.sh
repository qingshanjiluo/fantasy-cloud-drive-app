#!/usr/bin/env bash
cd /opt/fantasy-cloud-drive || exit 1
JWT=$(openssl rand -hex 48)
mkdir -p storage data
cat > .env <<EOF
ADMIN_EMAIL=sifangzhiji@qq.com
ADMIN_PASSWORD=Pipi20100817
JWT_SECRET=$JWT
STORAGE_DIR=/opt/fantasy-cloud-drive/storage
DATA_DIR=/opt/fantasy-cloud-drive/data
PORT=8000
EOF
chmod 600 .env
pkill -f "node server/src/index.js" 2>/dev/null
sleep 1
nohup env ADMIN_EMAIL=sifangzhiji@qq.com \
  ADMIN_PASSWORD=Pipi20100817 \
  JWT_SECRET="$JWT" \
  STORAGE_DIR=/opt/fantasy-cloud-drive/storage \
  DATA_DIR=/opt/fantasy-cloud-drive/data \
  PORT=8000 \
  CLEANUP_INTERVAL_MIN=60 \
  node server/src/index.js >> fcd.out.log 2>&1 &
sleep 3
tail -5 fcd.out.log
code=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8000/api/auth/me)
echo "PROBE: $code (expect 401)"
