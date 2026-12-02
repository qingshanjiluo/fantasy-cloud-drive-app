#!/bin/bash
echo "=== fcd 状态 + 日志 ==="
systemctl is-active fcd-server
journalctl -u fcd-server -n 20 --no-pager 2>/dev/null | tail -20
echo "=== 8000 端口 ==="
ss -ltnp 2>/dev/null | grep ':8000' || echo "8000 没监听"
echo "=== 重启 fcd ==="
systemctl restart fcd-server
sleep 6
echo "fcd: $(systemctl is-active fcd-server)"
curl -s -o /dev/null -w "本机 8000 /api/health => %{http_code}\n" http://127.0.0.1:8000/api/health 2>/dev/null
echo "=== 再验维护（fcd 活后）==="
curl -sk -o /dev/null -w "公网 GET / => %{http_code}\n" https://zzhx.cc.cd/ 2>/dev/null
curl -sk https://zzhx.cc.cd/ 2>/dev/null | grep -oE '网站维护中' | head -1
echo "--- 关维护后应正常 ---"
fcd-maint.sh off
curl -sk -o /dev/null -w "关维护 GET / => %{http_code}\n" https://zzhx.cc.cd/ 2>/dev/null
echo "=== 重新开维护（迁移期间保持）==="
fcd-maint.sh on
curl -sk -o /dev/null -w "开维护 GET / => %{http_code}\n" https://zzhx.cc.cd/ 2>/dev/null
