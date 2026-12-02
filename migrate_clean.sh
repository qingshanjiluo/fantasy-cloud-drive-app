#!/bin/bash
# 停掉刚才的迁移（它把 parts 也迁了）
pkill -f 'rclone copy /opt/fantasy-cloud-drive/storage gucloud' 2>/dev/null
sleep 2
SRC=/opt/fantasy-cloud-drive/storage
echo "=== 重发：排除 parts/（断点临时文件, 24h 自动清, 不进远程）==="
nohup rclone copy $SRC gucloud:fcd/storage/ --update --transfers 4 --checkers 8 \
  --exclude "parts/**" --exclude "fcd_storage/parts/**" > /var/log/fcd-migrate.log 2>&1 &
echo "迁移 PID $!"
echo ""
echo "=== 清掉 50G 里刚误迁的 parts（如果有）==="
rclone purge gucloud:fcd/storage/parts 2>/dev/null && echo "50G parts 已清" || echo "50G 无 parts 或已清"
echo "=== 本机 parts 清（v23 过期逻辑也管, 但先手动清陈旧的）==="
cd $SRC
VALID=$(sqlite3 /opt/fantasy-cloud-drive/data/fcd.sqlite "SELECT uid FROM uploads;")
for d in parts/*/; do
  uid=$(basename "$d")
  if ! grep -qx "$uid" <<< "$VALID"; then rm -rf "$d"; fi
done
echo "本机 storage: $(du -sh $SRC)"
echo "50G storage: $(du -sh /opt/gucloud/fcd/storage 2>/dev/null)"
echo "=== 迁移进度（跟踪日志）==="
tail -5 /var/log/fcd-migrate.log 2>/dev/null
