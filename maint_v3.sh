#!/bin/bash
# 最稳维护开关：flag 文件 → 503，用 nginx 的 map 不行(map 不能读文件)，改用独立 server 覆盖
# 方案：维护时把 443 主 server 的 server_name 临时去掉，让一个"维护 server"接管 zzhx.cc.cd
# 但更简单：直接让维护 server 用 higher 优先级 listen + server_name，nginx 取第一个匹配的 server_name
# 实测最可靠：维护=独立 conf 放 fcd-maint-server.conf，server_name 同 zzhx.cc.cd，
#   但 nginx 同 server_name 多 server 取第一个 load 的 → 控制 include 顺序
# 退一步用最朴素可靠的：维护时 sed 注释主 server 的 location / proxy，换成 return 503
CONF=/etc/nginx/conf.d/fantasy-cloud-drive.conf
cp $CONF ${CONF}.real
if [ -f /etc/nginx/flags/fcd_maintenance ]; then MAINT=on; else MAINT=off; fi
echo "维护状态: $MAINT"
case $MAINT in
  on)
    # 443 server 的 location / 改成 return 503
    python3 - <<'PY'
p='/etc/nginx/conf.d/fantasy-cloud-drive.conf'
s=open(p).read()
# 找到 443 块的 proxy_pass，前插 return 503 + error_page
import re
s=re.sub(r'(listen 443 ssl http2;)',
         r'\1\n    error_page 503 /fcd-maint-page;',
         s, count=1)
s=re.sub(r'(location / \{\n\s*if \(-f /etc/nginx/flags/fcd_maintenance\) \{ return 503; \}\n\s*)(proxy_pass)',
         r'\1    return 503;\n', s)
# 简单版：直接把第一个 proxy_pass 前加 return 503;（443 location /）
s=re.sub(r'(location / \{\n)(\s*)(proxy_pass http://127\.0\.0\.1:8000;)',
         r'\1\2    return 503;  # MAINT\n\2\3', s, count=1)
open(p,'w').write(s)
PY
    # 维护页 location（根目录服务维护 html）
    grep -q 'location = /fcd-maint-page' $CONF || cat >> $CONF.maintblock <<'B'
B
    echo "已把 443 location / 改 return 503"
    ;;
  off)
    cp ${CONF}.real $CONF
    echo "已恢复真实 conf"
    ;;
esac
nginx -t 2>/dev/null && nginx -s reload && echo "nginx reloaded, 维护=$MAINT"
