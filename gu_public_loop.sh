#!/usr/bin/env bash
URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' /opt/fcd-cf.log | head -1)
echo "URL: $URL"
# 页面
curl -s -o /dev/null -w "PAGE: %{http_code} size=%{size_download}\n" "$URL/"
# 登录
TOKEN=$(curl -s "$URL/api/auth/login" -X POST -H 'Content-Type: application/json' -d '{"email":"sifangzhiji@qq.com","password":"Pipi20100817"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])' 2>/dev/null)
echo "TOKEN_LEN: ${#TOKEN}"
# 列表
curl -s -o /dev/null -w "LIST: %{http_code}\n" -H "Authorization: Bearer $TOKEN" "$URL/api/files?zone=long"
# 上传
printf 'public-net-test' > /tmp/fcd-p.txt
B=$(python3 -c 'import uuid;print(uuid.uuid4().hex)')
{
  printf -- "--%s\r\nContent-Disposition: form-data; name=\"zone\"\r\n\r\nlong\r\n" "$B"
  printf -- "--%s\r\nContent-Disposition: form-data; name=\"files\"; filename=\"fcd-p.txt\"\r\nContent-Type: text/plain\r\n\r\n" "$B"
  cat /tmp/fcd-p.txt
  printf "\r\n--%s--\r\n" "$B"
} > /tmp/fcd-pm
UP=$(curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: multipart/form-data; boundary=$B" --data-binary @/tmp/fcd-pm "$URL/api/files")
FID=$(echo "$UP" | python3 -c 'import sys,json;print(json.load(sys.stdin)[0]["id"])' 2>/dev/null)
echo "UPLOAD_FID: $FID"
# 下载
DL=$(curl -s -H "Authorization: Bearer $TOKEN" "$URL/api/files/$FID/download")
echo "DOWNLOAD: $DL"
# 删除
curl -s -o /dev/null -w "DELETE: %{http_code}\n" -X DELETE -H "Authorization: Bearer $TOKEN" "$URL/api/files/$FID"
rm -f /tmp/fcd-p.txt /tmp/fcd-pm
echo "PUBLIC_LOOP_DONE"
