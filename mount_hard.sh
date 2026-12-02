#!/bin/bash
# mount 抗断：加读重试/降缓存压力，避免 webdav 偶发断连导致 I/O error
systemctl stop fcd-gucloud-mount 2>/dev/null
fusermount -u /opt/gucloud 2>/dev/null; sleep 3
# 改 service 参数
sed -i 's|--vfs-cache-mode full --buffer-size 64M --vfs-read-chunk-size 32M|--vfs-cache-mode writes --buffer-size 32M --vfs-read-chunk-size 16M --vfs-cache-max-age 1h --contimeout 60s --timeout 300s --no-checksum|' /etc/systemd/system/fcd-gucloud-mount.service
systemctl daemon-reload
systemctl start fcd-gucloud-mount
sleep 14
echo "mount: $(mountpoint /opt/gucloud 2>/dev/null || echo 掉)"
echo "=== 反复读 50G 目录 3 次看是否稳 ==="
for i in 1 2 3; do
  N=$(ls /opt/gucloud/fcd/storage 2>/dev/null | wc -l)
  echo "  读#$i: $N 文件"
  sleep 2
done
echo "=== fcd 读写走 50G 实测 ==="
TOK=$(curl -s -X POST http://127.0.0.1:8000/api/auth/login -H 'Content-Type: application/json' -d '{"email":"sifangzhiji@qq.com","password":"Pipi20100817"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')
head -c 1000000 /dev/urandom > /tmp/rt.bin
R=$(curl -s -X POST "http://127.0.0.1:8000/api/files" -H "Authorization: Bearer $TOK" -F "zone=long" -F "files=@/tmp/rt.bin" | python3 -c 'import sys,json;d=json.load(sys.stdin);print(d[0]["id"] if isinstance(d,list) and d else d)')
echo "上传(写50G): file_id=$R"
echo "fcd: $(systemctl is-active fcd-server)"
