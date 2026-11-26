#!/usr/bin/env bash
# 短存区 4 档 TTL 全验（正确参数：zone=short & ttl=1h/1d/7d/30d）
D="http://zzhx.cc.cd"
TOKEN=$(curl -s --max-time 20 "$D/api/auth/login" -X POST -H 'Content-Type: application/json' \
  -d '{"email":"sifangzhiji@qq.com","password":"Pipi20100817"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')
echo "TOKEN_LEN: ${#TOKEN}"
for TTL in 1h 1d 7d 30d; do
  B=$(python3 -c 'import uuid;print(uuid.uuid4().hex)')
  { printf -- "--%s\r\nContent-Disposition: form-data; name=\"zone\"\r\n\r\nshort\r\n" "$B"
    printf -- "--%s\r\nContent-Disposition: form-data; name=\"ttl\"\r\n\r\n%s\r\n" "$B" "$TTL"
    printf -- "--%s\r\nContent-Disposition: form-data; name=\"files\"; filename=\"t-%s.txt\"\r\nContent-Type: text/plain\r\n\r\n" "$B" "$TTL"
    printf 'ttl-%s' "$TTL"
    printf "\r\n--%s--\r\n" "$B"; } > /tmp/sm
  R=$(curl -s --max-time 30 -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: multipart/form-data; boundary=$B" --data-binary @/tmp/sm "$D/api/files")
  echo "$TTL => $(echo "$R" | python3 -c 'import sys,json
d=json.load(sys.stdin)
if isinstance(d,list) and d: print("zone=%s ttl_expires=%s" % (d[0].get("zone"), d[0].get("expires_at")))
else: print(d)' 2>/dev/null)"
done
echo "=== 短存区列表 ==="
curl -s --max-time 20 -H "Authorization: Bearer $TOKEN" "$D/api/files?zone=short" | python3 -c 'import sys,json
for r in json.load(sys.stdin): print(r["id"], r["zone"], r["original_name"], r["expires_at"])'
echo "=== 长存区列表 ==="
curl -s --max-time 20 -H "Authorization: Bearer $TOKEN" "$D/api/files?zone=long" | python3 -c 'import sys,json
for r in json.load(sys.stdin): print(r["id"], r["zone"], r["original_name"], r["expires_at"])'
echo "=== 清理短存测试文件 ==="
for id in $(curl -s -H "Authorization: Bearer $TOKEN" "$D/api/files?zone=short" | python3 -c 'import sys,json;[print(r["id"]) for r in json.load(sys.stdin)]'); do
  curl -s -o /dev/null -w "del $id: %{http_code}\n" -X DELETE -H "Authorization: Bearer $TOKEN" "$D/api/files/$id"
done
rm -f /tmp/sm
echo "TTL_TEST_DONE"
