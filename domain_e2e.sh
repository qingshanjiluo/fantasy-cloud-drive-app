#!/usr/bin/env bash
# 域名全链路：zzhx.cc.cd → nginx → :8000 云盘
D="http://zzhx.cc.cd"
echo "=== 解析 ==="
getent hosts zzhx.cc.cd
echo "=== 页面 ==="
curl -s -o /dev/null -w "PAGE: %{http_code} size=%{size_download}\n" --max-time 20 "$D/"
echo "=== API 守卫 ==="
curl -s -o /dev/null -w "API_ME: %{http_code} (expect 401)\n" --max-time 20 "$D/api/auth/me"
echo "=== 登录 ==="
TOKEN=$(curl -s --max-time 20 "$D/api/auth/login" -X POST -H 'Content-Type: application/json' \
  -d '{"email":"sifangzhiji@qq.com","password":"Pipi20100817"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])' 2>/dev/null)
echo "TOKEN_LEN: ${#TOKEN}"
[ -z "$TOKEN" ] && { echo "LOGIN_FAIL"; exit 1; }
echo "=== 列表 ==="
curl -s -o /dev/null -w "LIST: %{http_code}\n" --max-time 20 -H "Authorization: Bearer $TOKEN" "$D/api/files?zone=long"
echo "=== 上传 ==="
printf 'domain-e2e-ok' > /tmp/dz.txt
B=$(python3 -c 'import uuid;print(uuid.uuid4().hex)')
{ printf -- "--%s\r\nContent-Disposition: form-data; name=\"zone\"\r\n\r\nlong\r\n" "$B"
  printf -- "--%s\r\nContent-Disposition: form-data; name=\"files\"; filename=\"dz.txt\"\r\nContent-Type: text/plain\r\n\r\n" "$B"
  cat /tmp/dz.txt
  printf "\r\n--%s--\r\n" "$B"; } > /tmp/dm
UP=$(curl -s --max-time 30 -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: multipart/form-data; boundary=$B" --data-binary @/tmp/dm "$D/api/files")
FID=$(echo "$UP" | python3 -c 'import sys,json;print(json.load(sys.stdin)[0]["id"])' 2>/dev/null)
echo "UPLOAD_FID: $FID"
echo "=== 下载 ==="
echo "DOWNLOAD: $(curl -s --max-time 20 -H "Authorization: Bearer $TOKEN" "$D/api/files/$FID/download")"
echo "=== 重命名 ==="
curl -s -o /dev/null -w "PATCH: %{http_code}\n" --max-time 20 -X PATCH -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"name":"dz-renamed.txt"}' "$D/api/files/$FID"
echo "=== 短存区(1h) ==="
B2=$(python3 -c 'import uuid;print(uuid.uuid4().hex)')
{ printf -- "--%s\r\nContent-Disposition: form-data; name=\"zone\"\r\n\r\nshort_1h\r\n" "$B2"
  printf -- "--%s\r\nContent-Disposition: form-data; name=\"files\"; filename=\"ttl.txt\"\r\nContent-Type: text/plain\r\n\r\n" "$B2"
  printf 'ttl1h'
  printf "\r\n--%s--\r\n" "$B2"; } > /tmp/dm2
curl -s --max-time 30 -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: multipart/form-data; boundary=$B2" --data-binary @/tmp/dm2 "$D/api/files" | head -c 200; echo
echo "=== 删除 ==="
curl -s -o /dev/null -w "DELETE: %{http_code}\n" --max-time 20 -X DELETE -H "Authorization: Bearer $TOKEN" "$D/api/files/$FID"
rm -f /tmp/dz.txt /tmp/dm /tmp/dm2
echo "DOMAIN_E2E_DONE"
