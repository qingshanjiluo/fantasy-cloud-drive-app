#!/bin/bash
MAINT_CONF=/etc/nginx/conf.d/fcd-maint-server.conf
# 修正维护 server：维护页 location 带 root，且 location / 用 rewrite 到维护页(带 error_page)
cat > $MAINT_CONF <<'M'
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name zzhx.cc.cd www.zz.hx.cc.cd;
    ssl_certificate     /etc/nginx/ssl/zzhx.cc.cd.crt;
    ssl_certificate_key /etc/nginx/ssl/zzhx.cc.cd.key;
    root /var/www;
    error_page 503 /fcd-maintenance.html;
    location = /fcd-maintenance.html {
        root /var/www;
    }
    location / {
        return 503;
    }
}
M
nginx -t 2>/dev/null || { echo "nginx -t 失败"; exit 1; }
case "$1" in
  on)  [ -f $MAINT_CONF.disabled ] && mv $MAINT_CONF.disabled $MAINT_CONF; nginx -t 2>/dev/null && nginx -s reload; echo "维护=开";;
  off) [ -f $MAINT_CONF ] && mv $MAINT_CONF $MAINT_CONF.disabled; nginx -t 2>/dev/null && nginx -s reload; echo "维护=关";;
  status) [ -f $MAINT_CONF ] && echo 开 || echo 关;;
esac
sleep 1
echo "--- 公网 ---"
curl -sk -o /dev/null -w "GET / => %{http_code}\n" https://zzhx.cc.cd/ 2>/dev/null
echo "维护页 HTML: $(curl -sk https://zzhx.cc.cd/ 2>/dev/null | grep -c 'fcd-maintenance\|网站维护中\|503')"
