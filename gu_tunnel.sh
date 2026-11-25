#!/usr/bin/env bash
# gu 上装 cloudflared（官方二进制，EPEL 无则走 GitHub release）
set -u
if ! command -v cloudflared >/dev/null 2>&1; then
  echo "installing cloudflared..."
  # 优先官方二进制
  ARCH=$(uname -m)
  case "$ARCH" in
    x86_64) A=amd64 ;;
    aarch64) A=arm64 ;;
    *) A=amd64 ;;
  esac
  curl -fsSL -o /usr/local/bin/cloudflared \
    "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${A}"
  chmod +x /usr/local/bin/cloudflared
fi
cloudflared --version

# 起 quick tunnel → 云盘 :8000
pkill -f 'cloudflared tunnel --url http://127.0.0.1:8000' 2>/dev/null
sleep 1
nohup cloudflared tunnel --no-autoupdate --url http://127.0.0.1:8000 > /opt/fcd-cf.log 2>&1 &
sleep 12
URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' /opt/fcd-cf.log | head -1)
echo "TUNNEL_URL: $URL"
curl -s -o /dev/null -w 'PROBE: %{http_code}\n' "$URL/" || echo PROBE_FAIL
