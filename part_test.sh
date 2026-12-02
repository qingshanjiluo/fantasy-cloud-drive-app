#!/bin/bash
TOK=$(curl -s -X POST http://127.0.0.1:8000/api/auth/login -H 'Content-Type: application/json' -d '{"email":"sifangzhiji@qq.com","password":"Pipi20100817"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')
head -c 41943040 /dev/urandom > /tmp/c40.bin
INI=$(curl -s -X POST http://127.0.0.1:8000/api/upload/init -H "Authorization: Bearer $TOK" -H 'Content-Type: application/json' -d '{"name":"c40.bin","size":41943040}')
UU=$(echo $INI | python3 -c 'import sys,json;print(json.load(sys.stdin)["uid"])')
PS=$(echo $INI | python3 -c 'import sys,json;print(json.load(sys.stdin)["part_size"])')
echo "part_size=$PS parts=$((41943040/PS + (41943040%PS?1:0)))"
N=0
while [ $((N * PS)) -lt 41943040 ]; do
  dd if=/tmp/c40.bin bs=$PS skip=$N count=1 of=/tmp/chk.bin 2>/dev/null
  curl -s -X POST "http://127.0.0.1:8000/api/upload/part?uid=$UU&num=$N" -H "Authorization: Bearer $TOK" -F "part=@/tmp/chk.bin" >/dev/null
  N=$((N+1))
done
echo "complete: $(curl -s -X POST http://127.0.0.1:8000/api/upload/complete -H "Authorization: Bearer $TOK" -H 'Content-Type: application/json' -d "{\"uid\":\"$UU\"}" | head -c 120)"
echo "fcd: $(systemctl is-active fcd-server)"
echo "本机分片目录: $(ls /opt/fantasy-cloud-drive/.parts_local 2>/dev/null | wc -l)"
