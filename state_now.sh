#!/bin/bash
echo "=== ① gu rclone.conf [gucloud] 最新 ==="
grep -iA8 '^\[gucloud\]' ~/.config/rclone/rclone.conf 2>/dev/null
echo ""
echo "=== ② gucloud.zuiweng.cc.cd 连通 + 现在是什么 ==="
curl -sk -o /dev/null -w "GET / : %{http_code} %{time_total}s\n" --max-time 10 https://gucloud.zuiweng.cc.cd/ 2>/dev/null
echo "--- PROPFIND 探测 webdav 端点 ---"
for P in / /dav/ /webdav/ /remote.php/dav/ ; do
  C=$(curl -sk -o /dev/null -w "%{http_code}" -X PROPFIND -u "admin:gucloud-2026" -H 'Depth:1' --max-time 8 "https://gucloud.zuiweng.cc.cd$P" 2>/dev/null)
  echo "  PROPFIND $P => $C"
done
echo "--- 根路径 title（判断是 webdav 还是 UI）---"
curl -sk https://gucloud.zuiweng.cc.cd/ 2>/dev/null | grep -ioE '<title>[^<]*</title>|DAV|webdav' | head -3
echo ""
echo "=== ③ fcd STORAGE_DIR 现状（.env + 实际 df）==="
grep -iE 'STORAGE|PORT|QUOTA' /opt/fantasy-cloud-drive/.env 2>/dev/null
df -h /opt/fantasy-cloud-drive/storage 2>/dev/null | tail -1
echo "fcd 服务: $(systemctl is-active fcd-server)"
echo "fcd storage 占用: $(du -sh /opt/fantasy-cloud-drive/storage 2>/dev/null)"
echo ""
echo "=== ④ rclone mount 是否已挂 ==="
mount | grep -iE 'rclone|fuse|gucloud' 2>/dev/null | head
ls /opt/gucloud 2>/dev/null | head -3
echo ""
echo "=== ⑤ 出网代理/路由（gu）==="
env | grep -iE 'proxy' 2>/dev/null | head
ip route 2>/dev/null | head -3
echo ""
echo "=== ⑥ 各穿透进程 ==="
ps -ef | grep -iE 'cloudflared|frps?|rclone serve|ngrok' | grep -v grep | head
