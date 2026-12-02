#!/bin/bash
# 部署前端 + 验证真实 mp4 分片上传
rsync -a --delete /tmp/fcd-client-dist/ /opt/fantasy-cloud-drive/client/dist/ 2>/dev/null || cp -r /tmp/fcd-client-dist/* /opt/fantasy-cloud-drive/client/dist/
echo "前端已部署"
echo "=== 真实 mp4 分片上传(72MB 模拟) ==="
head -c 72000000 /dev/urandom > /tmp/mp4test.mp4
TOK=$(curl -s -X POST http://127.0.0.1:8000/api/auth/login -H 'Content-Type: application/json' -d '{"email":"sifangzhiji@qq.com","password":"Pipi20100817"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')
INI=$(curl -s -X POST http://127.0.0.1:8000/api/upload/init -H "Authorization: Bearer $TOK" -H 'Content-Type: application/json' -d '{"name":"mp4test.mp4","size":72000000}')
echo "init: $INI"
UU=$(echo $INI | python3 -c 'import sys,json;print(json.load(sys.stdin)["uid"])')
PS=$(echo $INI | python3 -c 'import sys,json;print(json.load(sys.stdin)["part_size"])')
TOTAL=$(echo $INI | python3 -c 'import sys,json;print(json.load(sys.stdin)["parts"])')
echo "uid=$UU part_size=$PS total=$TOTAL (uid/分片/总片 都非 undefined)"
N=0
while [ $((N * PS)) -lt 72000000 ]; do
  dd if=/tmp/mp4test.mp4 bs=$PS skip=$N count=1 of=/tmp/ch.mp4 2>/dev/null
  R=$(curl -s -X POST "http://127.0.0.1:8000/api/upload/part?uid=$UU&num=$N" -H "Authorization: Bearer $TOK" -F "part=@/tmp/ch.mp4" | head -c 60)
  echo "  part $N: $R"
  N=$((N+1))
done
echo "complete: $(curl -s -X POST http://127.0.0.1:8000/api/upload/complete -H "Authorization: Bearer $TOK" -H 'Content-Type: application/json' -d "{\"uid\":\"$UU\"}" | head -c 120)"
echo "fcd: $(systemctl is-active fcd-server)"
