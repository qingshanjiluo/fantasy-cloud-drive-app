#!/bin/bash
set -e
# 部署 v24（分片目录放本机）
cp /tmp/fcd-v24/index.js /opt/fantasy-cloud-drive/server/src/index.js
cd /opt/fantasy-cloud-drive
grep -q 'FCD_PARTS_LOCAL' .env || echo "FCD_PARTS_LOCAL=/opt/fantasy-cloud-drive/.parts_local" >> .env
mkdir -p .parts_local
systemctl restart fcd-server
sleep 5
echo "fcd: $(systemctl is-active fcd-server)"
# 验分片上传不再崩（传个 40MB 触发分片）
head -c 41943040 /dev/urandom > /tmp/c40.bin
TOK=$(curl -s -X POST http://127.0.0.1:8000/api/auth/login -H 'Content-Type: application/json' -d '{"email":"sifangzhiji@qq.com","password":"Pipi20100817"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')
INI=$(curl -s -X POST http://127.0.0.1:8000/api/upload/init -H "Authorization: Bearer $TOK" -H 'Content-Type: application/json' -d '{"name":"c40.bin","size":41943040}')
UU=$(echo $INI | python3 -c 'import sys,json;print(json.load(sys.stdin)["uid"])')
PS=$(echo $INI | python3 -c 'import sys,json;print(json.load(sys.stdin)["part_size"])')
for N in 0 1; do
  off=$((N * PS)); curl -s -X POST "http://127.0.0.1:8000/api/upload/part?uid=$UU&num=$N" -H "Authorization: Bearer $TOK" -F "part=@$(dd if=/tmp/c40.bin bs=$PS skip=$N count=1 2>/dev/null)" >/dev/null
done
echo "40MB 分片 complete: $(curl -s -X POST http://127.0.0.1:8000/api/upload/complete -H "Authorization: Bearer $TOK" -H 'Content-Type: application/json' -d "{\"uid\":\"$UU\"}" | head -c 120)"
echo "分片临时在本机: $(ls /opt/fantasy-cloud-drive/.parts_local 2>/dev/null | wc -l) 个目录"
echo "fcd: $(systemctl is-active fcd-server)（分片上传后应仍 active 不崩）"
