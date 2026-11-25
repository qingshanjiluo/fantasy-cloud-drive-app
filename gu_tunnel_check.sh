#!/usr/bin/env bash
URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' /opt/fcd-cf.log | head -1)
echo "URL: $URL"
pgrep -f 'cloudflared tunnel' >/dev/null && echo CF_ALIVE || { echo CF_DEAD; nohup cloudflared tunnel --no-autoupdate --url http://127.0.0.1:8000 > /opt/fcd-cf.log 2>&1 & sleep 12; }
curl -s -o /dev/null -w 'GU_PAGE: %{http_code}\n' "$URL/"
curl -s -o /dev/null -w 'GU_API: %{http_code}\n' "$URL/api/auth/me"
echo "TUNNEL_URL_LINE: $URL" > /opt/fcd-tunnel.txt
cat /opt/fcd-tunnel.txt
