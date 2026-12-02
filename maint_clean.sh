#!/bin/bash
# 清掉之前所有注入的残留（if(-f)、^~/include、flag 文件），回到干净
CONF=/etc/nginx/conf.d/fantasy-cloud-drive.conf
# 删我注入的行
grep -n 'fcd-maint\|fcd_maintenance\|return 503' $CONF
echo "--- 撤销注入 ---"
sed -i '/fcd-maint.inc/d; /if (-f \/etc\/nginx\/flags\/fcd_maintenance)/d; /return 503;.*MAINT/d' $CONF
rm -f /etc/nginx/flags/fcd_maintenance /etc/nginx/flags/fcd-maint.inc
# 删掉可能残留的 .disabled 维护 conf
rm -f /etc/nginx/conf.d/fcd-maint-server.conf.disabled
ls /etc/nginx/conf.d/ | grep -iE 'fcd|maint'
nginx -t 2>&1 | tail -1
echo "=== 现在关维护(真实 conf 应放行 200) ==="
curl -sk -o /dev/null -w "GET / => %{http_code}\n" https://zzhx.cc.cd/ 2>/dev/null
echo "=== 开维护(应 503 维护页) ==="
bash /tmp/maint_v5.sh on
sleep 1
curl -sk -o /dev/null -w "GET / => %{http_code}\n" https://zzhx.cc.cd/ 2>/dev/null
echo "=== 关维护 ==="
bash /tmp/maint_v5.sh off
sleep 1
curl -sk -o /dev/null -w "GET / => %{http_code}\n" https://zzhx.cc.cd/ 2>/dev/null
