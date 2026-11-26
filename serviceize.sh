#!/usr/bin/env bash
set -u
# 1) 后端 systemd 化（开机自启 + 崩溃自愈）
cat > /etc/systemd/system/fcd-server.service <<'EOF'
[Unit]
Description=fantasy-cloud-drive backend (:8000)
After=network-online.target

[Service]
Type=simple
WorkingDirectory=/opt/fantasy-cloud-drive
EnvironmentFile=/opt/fantasy-cloud-drive/.env
ExecStart=/usr/bin/node /opt/fantasy-cloud-drive/server/src/index.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
# 停掉 nohup 版，交给 systemd
pkill -f "node server/src/index.js" 2>/dev/null
sleep 2
systemctl enable --now fcd-server
sleep 3
systemctl is-active fcd-server
ss -tlnp 2>/dev/null | grep ':8000' | head -1

# 2) http → https 跳转（保留 acme-challenge 供续签）
python3 - <<'PY'
p = "/etc/nginx/conf.d/fantasy-cloud-drive.conf"
s = open(p).read()
if "return 301 https://" not in s:
    s = s.replace("""    location /.well-known/acme-challenge/ { root /var/www/acme; }

    location / {
        proxy_pass http://127.0.0.1:8000;""",
"""    location /.well-known/acme-challenge/ { root /var/www/acme; }

    location / {
        return 301 https://$host$request_uri;
    }

    location /_fcd_disabled_ {
        proxy_pass http://127.0.0.1:8000;""", 1)
open(p, "w").write(s)
PY
nginx -t && systemctl reload nginx && echo "NGINX_REDIRECT_OK"

# 3) 探活
echo "=== HTTP 跳转 ==="
curl -s -o /dev/null -w "HTTP: %{http_code} -> %{redirect_url}\n" --max-time 15 http://zzhx.cc.cd/
echo "=== HTTPS ==="
curl -s -o /dev/null -w "HTTPS: %{http_code} size=%{size_download}\n" --max-time 15 https://zzhx.cc.cd/
curl -s -L -o /dev/null -w "FOLLOW: %{http_code} final=%{url_effective}\n" --max-time 20 http://zzhx.cc.cd/
