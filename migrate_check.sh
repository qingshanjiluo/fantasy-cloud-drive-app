#!/bin/bash
echo "=== ① 迁移进程还在跑？==="
pgrep -af 'rclone copy /opt/fantasy-cloud-drive/storage gucloud' 2>/dev/null || echo "迁移进程已结束"
echo "=== ② 监控日志 ==="
tail -8 /tmp/migrate_watch.log 2>/dev/null || echo "(无监控日志)"
echo "=== ③ rclone 迁移日志 ==="
tail -6 /var/log/fcd-migrate.log 2>/dev/null
echo ""
echo "=== ④ 本机 vs 50G（排除 parts）==="
echo "本机: $(du -sh /opt/fantasy-cloud-drive/storage 2>/dev/null)  非parts文件 $(find /opt/fantasy-cloud-drive/storage -type f ! -path '*/parts/*' 2>/dev/null | wc -l)"
echo "50G:  $(du -sh /opt/gucloud/fcd/storage 2>/dev/null)  非parts文件 $(find /opt/gucloud/fcd/storage -type f ! -path '*/parts/*' 2>/dev/null | wc -l)"
echo "=== ⑤ 差异（本机有 50G 无）==="
cd /opt/fantasy-cloud-drive/storage; find . -type f ! -path './parts/*' | sed 's|^\./||' | sort > /tmp/l.txt
cd /opt/gucloud/fcd/storage; find . -type f ! -path './parts/*' 2>/dev/null | sed 's|^\./||' | sort > /tmp/r.txt
DIFF=$(comm -23 /tmp/l.txt /tmp/r.txt)
echo "本机独有文件数: $(echo "$DIFF" | grep -c .)"
echo "$DIFF" | head -20
