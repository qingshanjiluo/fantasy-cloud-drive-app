#!/usr/bin/env bash
# systemd 版隧道日志进 journal：从 journal 取真 URL 并探活
URL=$(journalctl -u fcd-tunnel --no-pager --since "-2min" | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | head -1)
if [ -z "$URL" ]; then URL=$(journalctl -u fcd-tunnel --no-pager | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | head -1); fi
echo "URL_FROM_JOURNAL: $URL"
sleep 8
curl -s -o /dev/null -w "PAGE: %{http_code} size=%{size_download}\n" --max-time 20 "$URL/"
curl -s -o /dev/null -w "API_ME: %{http_code}\n" --max-time 20 "$URL/api/auth/me"
TOKEN=$(curl -s --max-time 20 "$URL/api/auth/login" -X POST -H 'Content-Type: application/json' -d '{"email":"sifangzhiji@qq.com","password":"Pipi20100817"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])' 2>/dev/null)
echo "TOKEN_LEN: ${#TOKEN}"
curl -s -o /dev/null -w "LIST: %{http_code}\n" --max-time 20 -H "Authorization: Bearer $TOKEN" "$URL/api/files?zone=long"
echo "TUNNEL_URL_LINE: $URL" > /opt/fcd-tunnel.txt
echo "VERIFY_DONE"
