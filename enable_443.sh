#!/usr/bin/env bash
set -u
ACME=/root/.acme.sh/acme.sh
mkdir -p /etc/nginx/ssl
"$ACME" --install-cert -d zzhx.cc.cd --ecc \
  --key-file       /etc/nginx/ssl/zzhx.cc.cd.key \
  --fullchain-file /etc/nginx/ssl/zzhx.cc.cd.crt \
  --reloadcmd      "nginx -t && systemctl reload nginx"

CONF=/etc/nginx/conf.d/fantasy-cloud-drive.conf
if ! grep -q "listen 443 ssl" "$CONF"; then
python3 - <<'EOF'
p = "/etc/nginx/conf.d/fantasy-cloud-drive.conf"
s = open(p).read()
block = '''
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name zzhx.cc.cd;

    ssl_certificate     /etc/nginx/ssl/zzhx.cc.cd.crt;
    ssl_certificate_key /etc/nginx/ssl/zzhx.cc.cd.key;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_session_cache shared:FcdTLS:10m;

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_request_buffering off;
        proxy_buffering off;
        proxy_read_timeout 600s;
        proxy_send_timeout 600s;
        client_max_body_size 600m;
    }
}
'''
open(p, "w").write(s.rstrip() + "\n" + block)
EOF
fi
nginx -t && systemctl reload nginx && echo "NGINX_443_OK"
sleep 2
echo "=== HTTPS 探活 ==="
curl -s -o /dev/null -w "HTTPS_PAGE: %{http_code} size=%{size_download}\n" --max-time 20 https://zzhx.cc.cd/
curl -s -o /dev/null -w "HTTPS_API: %{http_code}\n" --max-time 20 https://zzhx.cc.cd/api/auth/me
echo "=== 证书信息 ==="
echo | openssl s_client -servername zzhx.cc.cd -connect zzhx.cc.cd:443 2>/dev/null | openssl x509 -noout -subject -issuer -dates
