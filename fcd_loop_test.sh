#!/usr/bin/env bash
TOKEN=$(curl -s -H 'Host: zzhx.cc.cd' http://127.0.0.1/api/auth/login -X POST -H 'Content-Type: application/json' -d '{"email":"sifangzhiji@qq.com","password":"Pipi20100817"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')
echo "TOKEN_LEN: ${#TOKEN}"
curl -s -o /dev/null -w "LIST: %{http_code}\n" -H "Authorization: Bearer $TOKEN" -H 'Host: zzhx.cc.cd' http://127.0.0.1/api/files
# 上传 + 下载闭环
printf 'zzhx' > /tmp/fcd-t.bin
B=$(python3 -c 'import uuid;print(uuid.uuid4().hex)')
{
  printf -- "--%s\r\nContent-Disposition: form-data; name=\"zone\"\r\n\r\nlong\r\n" "$B"
  printf -- "--%s\r\nContent-Disposition: form-data; name=\"files\"; filename=\"fcd-t.bin\"\r\nContent-Type: application/octet-stream\r\n\r\n" "$B"
  cat /tmp/fcd-t.bin
  printf "\r\n--%s--\r\n" "$B"
} > /tmp/fcd-mime
UP=$(curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: multipart/form-data; boundary=$B" -H 'Host: zzhx.cc.cd' http://127.0.0.1/api/files --data-binary @/tmp/fcd-mime)
FID=$(echo "$UP" | python3 -c 'import sys,json;print(json.load(sys.stdin)[0]["id"])')
echo "UPLOAD_FID: $FID"
DL=$(curl -s -H "Authorization: Bearer $TOKEN" -H 'Host: zzhx.cc.cd' http://127.0.0.1/api/files/$FID/download)
echo "DOWNLOAD: $DL"
curl -s -o /dev/null -w "DELETE: %{http_code}\n" -X DELETE -H "Authorization: Bearer $TOKEN" -H 'Host: zzhx.cc.cd' http://127.0.0.1/api/files/$FID
rm -f /tmp/fcd-t.bin /tmp/fcd-mime
echo "FCD_LOOP_DONE"
