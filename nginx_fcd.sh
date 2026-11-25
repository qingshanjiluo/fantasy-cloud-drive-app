#!/usr/bin/env bash
# 给 nginx 加 zzhx.cc.cd 80 反代到 :8000（云盘）
NGINX_CONF=/etc/nginx/conf.d/fantasy-cloud-drive.conf
cat > "$NGINX_CONF" <<'EOF'
server {
    listen 80;
    listen [::]:80;
    server_name zzhx.cc.cd www.zz.hx.cc.cd;

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_request_buffering off;
        client_max_body_size 600m;
    }
}
EOF
nginx -t && systemctl reload nginx
echo "NGINX_RELOAD_OK"
