#!/bin/bash
echo "=== ① mount 状态 ==="
mountpoint /opt/gucloud 2>/dev/null || echo "MOUNT 掉了"
echo "=== ② 重挂 ==="
systemctl restart fcd-gucloud-mount
sleep 14
mountpoint /opt/gucloud 2>/dev/null && echo "重挂成功" || { echo "重挂失败,手动"; fusermount -u /opt/gucloud 2>/dev/null; nohup /usr/local/bin/rclone mount gucloud: /opt/gucloud --allow-non-empty --dir-cache-time 1h --vfs-cache-mode full --buffer-size 64M --vfs-read-chunk-size 32M --log-file /var/log/rclone-gucloud.log --log-level INFO >/dev/null 2>&1 & sleep 14; }
mountpoint /opt/gucloud && echo "OK mount" || echo "FAIL"
echo ""
echo "=== ③ 50G fcd/storage 真实内容 ==="
ls /opt/gucloud/fcd/storage 2>&1 | head -5
echo "50G 文件数: $(find /opt/gucloud/fcd/storage -type f ! -path '*/parts/*' 2>/dev/null | wc -l)"
echo "=== ④ 真核对（mount 好后再比）==="
cd /opt/fantasy-cloud-drive/storage; find . -type f ! -path './parts/*' | sed 's|^\./||' | sort > /tmp/l.txt
cd /opt/gucloud/fcd/storage; find . -type f ! -path './parts/*' 2>/dev/null | sed 's|^\./||' | sort > /tmp/r.txt
echo "本机非parts: $(wc -l < /tmp/l.txt)   50G非parts: $(wc -l < /tmp/r.txt)"
echo "本机独有(待迁): $(comm -23 /tmp/l.txt /tmp/r.txt | wc -l)"
comm -23 /tmp/l.txt /tmp/r.txt | head -15
echo "=== ⑤ fcd 状态 ==="
systemctl is-active fcd-server; curl -s -o /dev/null -w "本机8000 => %{http_code}\n" http://127.0.0.1:8000/api/health 2>/dev/null
