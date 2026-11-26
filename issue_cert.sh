#!/usr/bin/env bash
# 给 zzhx.cc.cd 签发 LE 证书并启用 443
set -u
D="http://zzhx.cc.cd"
TOKEN=$(curl -s --max-time 20 "$D/api/auth/login" -X POST -H 'Content-Type: application/json' \
  -d '{"email":"sifangzhiji@qq.com","password":"Pipi20100817"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])' 2>/dev/null)
# 清残留长存测试文件
for id in $(curl -s -H "Authorization: Bearer $TOKEN" "$D/api/files?zone=long" | python3 -c 'import sys,json;[print(r["id"]) for r in json.load(sys.stdin) if r["original_name"].startswith("ttl")]' 2>/dev/null); do
  curl -s -o /dev/null -w "cleanup $id: %{http_code}\n" -X DELETE -H "Authorization: Bearer $TOKEN" "$D/api/files/$id"
done

mkdir -p /var/www/acme
# 在站点配置里加 acme-challenge 目录
CONF=/etc/nginx/conf.d/fantasy-cloud-drive.conf
grep -q acme-challenge "$CONF" || sed -i 's|    location / {|    location /.well-known/acme-challenge/ { root /var/www/acme; }\n\n    location / {|' "$CONF"
nginx -t && systemctl reload nginx
echo "ACME_PATH_OK"

ACME=/root/.acme.sh/acme.sh
[ -x "$ACME" ] || { echo "ACME_MISSING"; exit 1; }
"$ACME" --issue -d zzhx.cc.cd --webroot /var/www/acme --server letsencrypt --keylength ec-256 2>&1 | tail -12
