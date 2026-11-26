#!/usr/bin/env bash
# 现状：nohup 隧道在跑但 systemd 单元从未 start 过。
# 策略：保留现役隧道（URL 不变，避免换 URL）；让 systemd 单元接管同一进程不现实，
# 改为：停 nohup 版 → systemd start（URL 会换，重取）→ 写回 /opt/fcd-tunnel.txt
set -u
OLD_URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' /opt/fcd-cf.log 2>/dev/null | head -1)
echo "OLD_URL: $OLD_URL"
pkill -f 'cloudflared tunnel --no-autoupdate' 2>/dev/null
sleep 2
systemctl start fcd-tunnel
sleep 12
if systemctl is-active fcd-tunnel | grep -q active; then
  echo "TUNNEL_SYSTEMD: active"
else
  echo "TUNNEL_SYSTEMD: failed"
  journalctl -u fcd-tunnel --no-pager -n 20
  exit 1
fi
NEW_URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' /opt/fcd-cf.log 2>/dev/null | tail -1)
# systemd 版日志在 journal，URL 同时从 journal 抓
if [ -z "$NEW_URL" ]; then
  NEW_URL=$(journalctl -u fcd-tunnel --no-pager -n 50 | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | head -1)
fi
echo "NEW_URL: $NEW_URL"
echo "TUNNEL_URL_LINE: $NEW_URL" > /opt/fcd-tunnel.txt
# 探活
curl -s -o /dev/null -w "PROBE: %{http_code}\n" "$NEW_URL/"
curl -s -o /dev/null -w "API_PROBE: %{http_code}\n" "$NEW_URL/api/auth/me"
echo "TUNNEL_HANDOVER_DONE"
