#!/bin/bash
# 迁移完成检测：轮询 rclone 日志看是否结束
for i in $(seq 1 120); do
  if ! pgrep -f 'rclone copy /opt/fantasy-cloud-drive/storage gucloud' > /dev/null 2>&1; then
    echo "迁移进程已退出"
    tail -15 /var/log/fcd-migrate.log
    break
  fi
  sleep 60
done
echo "=== 最终核对 ==="
echo "本机: $(du -sh /opt/fantasy-cloud-drive/storage)  文件 $(find /opt/fantasy-cloud-drive/storage -type f | grep -v parts | wc -l)"
echo "50G:  $(du -sh /opt/gucloud/fcd/storage)  文件 $(find /opt/gucloud/fcd/storage -type f | grep -v parts | wc -l)"
echo "=== 差异（本机有 50G 无, 应=0 或仅剩 parts）==="
cd /opt/fantasy-cloud-drive/storage; find . -type f ! -path './parts/*' | sed 's|^\./||' | sort > /tmp/l.txt
cd /opt/gucloud/fcd/storage; find . -type f ! -path './parts/*' | sed 's|^\./||' | sort > /tmp/r.txt
comm -23 /tmp/l.txt /tmp/r.txt | wc -l
echo "↑ 本机独有文件数(0=全迁完)"
