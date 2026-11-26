#!/usr/bin/env bash
# 部署修复后的前端 + 后端（Content-Type 修复 + text/plain 兜底）
set -e
cd /opt/fantasy-cloud-drive
# 备份旧 dist
[ -d client/dist ] && mv client/dist client/dist.bak.$(date +%s)
mkdir -p client
cp -r /tmp/fcd-client-dist client/dist
cp /tmp/fcd-server-index.js server/src/index.js
chown -R root:root client/dist server/src
systemctl restart fcd-server
sleep 3
systemctl is-active fcd-server
echo "=== 页面 ==="
curl -s -o /dev/null -w "PAGE: %{http_code}\n" https://zzhx.cc.cd/
echo "=== 浏览器会发的 text/plain 登录（兜底验证）==="
curl -s -w "\nHTTP:%{http_code}\n" -X POST -H 'Content-Type: text/plain;charset=UTF-8' \
  -d '{"email":"sifangzhiji@qq.com","password":"Pipi20100817"}' https://zzhx.cc.cd/api/auth/login | head -c 200
echo
echo "=== 正常 application/json ==="
curl -s -o /dev/null -w "JSON_LOGIN: %{http_code}\n" -X POST -H 'Content-Type: application/json' \
  -d '{"email":"sifangzhiji@qq.com","password":"Pipi20100817"}' https://zzhx.cc.cd/api/auth/login
