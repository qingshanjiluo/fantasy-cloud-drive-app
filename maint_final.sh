#!/bin/bash
# 维护开关：原地改 fantasy-cloud-drive.conf 的 443 location /（无多 server 竞争）
CONF=/etc/nginx/conf.d/fantasy-cloud-drive.conf
REAL=/root/fcd.conf.real
[ -f $REAL ] || { cp $CONF $REAL; }
case "$1" in
  on)
    python3 - "$CONF" "$REAL" <<'PY'
import sys
conf, real = sys.argv[1], sys.argv[2]
s = open(real).read()
# 443 server 的 location / proxy_pass 前插 return 503（维护页）
s = s.replace('    location / {\n        proxy_pass http://127.0.0.1:8000;',
              '    location / {\n        error_page 503 /fcd-maintenance.html;\n        if (-f /etc/nginx/flags/fcd_maintenance) { return 503; }\n        proxy_pass http://127.0.0.1:8000;', 1)
# 加维护页 location（443 server 内, 若没有）
if 'location = /fcd-maintenance.html' not in s:
    s = s.replace('    location / {\n        error_page 503',
                  '    location = /fcd-maintenance.html { root /var/www; }\n    location / {\n        error_page 503', 1)
open(conf, 'w').write(s)
print('维护模式写入', conf)
PY
    touch /etc/nginx/flags/fcd_maintenance
    nginx -t 2>/dev/null && nginx -s reload && echo "维护=开(原地 return 503)"
    ;;
  off)
    cp $REAL $CONF
    rm -f /etc/nginx/flags/fcd_maintenance
    nginx -t 2>/dev/null && nginx -s reload && echo "维护=关(恢复真实)"
    ;;
  status)
    if grep -q 'if (-f /etc/nginx/flags/fcd_maintenance)' $CONF 2>/dev/null && [ -f /etc/nginx/flags/fcd_maintenance ]; then echo 开; else echo 关; fi
    ;;
esac
