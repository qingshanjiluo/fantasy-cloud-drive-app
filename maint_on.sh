#!/bin/bash
echo "=== 开维护 ==="
fcd-maint.sh on
echo ""
echo "=== 验证：公网 443 访问应 503 维护页 ==="
curl -sk -o /dev/null -w "GET / => %{http_code}\n" https://zzhx.cc.cd/ 2>/dev/null
curl -sk https://zzhx.cc.cd/ 2>/dev/null | grep -oE '网站维护中|维护中 · 幻想云盘' | head -1
echo "=== 验证 API 也被挡（防写一半）==="
curl -sk -o /dev/null -w "GET /api/health => %{http_code}\n" https://zzhx.cc.cd/api/health 2>/dev/null
echo ""
echo "=== 本机 8000 仍正常（维护只挡对外 443，后台迁移/服务不受影响）==="
curl -s -o /dev/null -w "本机 8000 /api/health => %{http_code}\n" http://127.0.0.1:8000/api/health 2>/dev/null
echo "fcd: $(systemctl is-active fcd-server)"
