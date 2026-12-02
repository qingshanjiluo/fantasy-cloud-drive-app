#!/bin/bash
# 50G webdav 端间歇 I/O error，fcd 写 EIO 崩。暂切回本机盘保可用，mount 留待 50G 稳再切回
cd /opt/fantasy-cloud-drive
cp .env .env.bak.$(date +%s)
sed -i 's|^STORAGE_DIR=.*|STORAGE_DIR=/opt/fantasy-cloud-drive/storage|' .env
echo "STORAGE_DIR=$(grep STORAGE_DIR .env)"
systemctl restart fcd-server
sleep 5
echo "fcd: $(systemctl is-active fcd-server)"
TOK=$(curl -s -X POST http://127.0.0.1:8000/api/auth/login -H 'Content-Type: application/json' -d '{"email":"sifangzhiji@qq.com","password":"Pipi20100817"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')
head -c 1000000 /dev/urandom > /tmp/rt.bin
echo "本机写: $(curl -s -X POST http://127.0.0.1:8000/api/files -H "Authorization: Bearer $TOK" -F zone=long -F "files=@/tmp/rt.bin" | python3 -c 'import sys,json;d=json.load(sys.stdin);print(d[0]["id"] if isinstance(d,list) and d else d)')"
echo "列文件: $(curl -s "http://127.0.0.1:8000/api/files?limit=2" -H "Authorization: Bearer $TOK" | python3 -c 'import sys,json;print([x["original_name"] for x in json.load(sys.stdin).get("items",[])])')"
echo "=== 50G webdav 现在稳不稳（PROPFIND）==="
curl -sk -o /dev/null -w "PROPFIND => %{http_code}\n" -X PROPFIND -u "admin:$(grep -A5 '^\[gucloud\]' ~/.config/rclone/rclone.conf | grep ^pass | awk '{print $3}')" -H 'Depth:1' https://gucloud.zuiweng.cc.cd/ 2>/dev/null
echo "=== mount 保留(50G 稳了切回 STORAGE_DIR=/opt/gucloud/fcd/storage 即可) ==="
echo "切回 50G 命令: sed -i 's|^STORAGE_DIR=.*|STORAGE_DIR=/opt/gucloud/fcd/storage|' /opt/fantasy-cloud-drive/.env && systemctl restart fcd-server"
