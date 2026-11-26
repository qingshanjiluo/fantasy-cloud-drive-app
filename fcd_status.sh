#!/usr/bin/env bash
echo "=== 后端 ==="
pgrep -f "node server/src/index.js" >/dev/null && echo BACKEND_ALIVE || echo BACKEND_DEAD
ss -tlnp 2>/dev/null | grep ':8000' | head -2
echo "=== 隧道 ==="
systemctl is-active fcd-tunnel 2>/dev/null || echo "fcd-tunnel: inactive"
URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' /opt/fcd-cf.log 2>/dev/null | head -1)
echo "TUNNEL_URL: $URL"
echo "=== 闭环 ==="
if [ -f /tmp/gu_public_loop.sh ]; then
  bash /tmp/gu_public_loop.sh | tail -8
else
  echo "SCRIPT_MISSING"; exit 1
fi
