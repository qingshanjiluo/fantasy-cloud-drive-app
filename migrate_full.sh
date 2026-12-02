#!/bin/bash
set -e
SRC=/opt/fantasy-cloud-drive/storage
DST=/opt/gucloud/fcd/storage
echo "=== ① mount 确认 ==="
mountpoint -q /opt/gucloud || { echo "mount 掉了,重挂"; systemctl restart fcd-gucloud-mount; sleep 12; }
echo "mount: $(mountpoint /opt/gucloud)"
echo ""
echo "=== ② 本机 storage 现状 ==="
du -sh $SRC 2>/dev/null; echo "文件数: $(find $SRC -type f 2>/dev/null | wc -l)"
echo "=== 50G 现状 ==="
du -sh $DST 2>/dev/null; echo "文件数: $(find $DST -type f 2>/dev/null | wc -l)"
echo ""
echo "=== ③ 全量同步 本机→50G（rclone copy --update 只传新/变更，后台）==="
nohup rclone copy $SRC gucloud:fcd/storage/ --update --transfers 4 --checkers 8 > /var/log/fcd-migrate.log 2>&1 &
echo "迁移 PID $!（155KB/s 下 800M 约 1.5-2h，后台跑）"
echo "跟踪: tail -f /var/log/fcd-migrate.log"
echo "完成信号: rclone 退出 + 日志 'transferred' 行"
echo ""
echo "=== ④ 差异（本机有但 50G 没有的文件，即要迁的）==="
cd $SRC
find . -type f | sed 's|^\./||' | sort > /tmp/local_files.txt
cd $DST
find . -type f 2>/dev/null | sed 's|^\./||' | sort > /tmp/remote_files.txt
comm -23 /tmp/local_files.txt /tmp/remote_files.txt > /tmp/to_migrate.txt
echo "本机独有(待迁)文件数: $(wc -l < /tmp/to_migrate.txt)"
du -ch $(cat /tmp/to_migrate.txt 2>/dev/null | head -50) 2>/dev/null | tail -1
echo "前 20 个待迁:"; head -20 /tmp/to_migrate.txt
