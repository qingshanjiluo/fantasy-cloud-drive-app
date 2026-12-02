#!/bin/bash
# 修 1: 分片临时目录放本机盘（webdav FUSE 不支持分片快速 mkdir），最终合并落盘才走 mount
cd /opt/fantasy-cloud-drive
# 本机建 parts 临时目录
mkdir -p /opt/fantasy-cloud-drive/.parts_local
# .env 加 FCD_PARTS_LOCAL（代码会读）
grep -q 'FCD_PARTS_LOCAL' .env || echo "FCD_PARTS_LOCAL=/opt/fantasy-cloud-drive/.parts_local" >> .env
echo "本机分片目录: $(cat .env | grep FCD_PARTS_LOCAL)"

# 修维护：nginx ^~ / 在 server 里对 443 不生效是因为 include 放错层/被别的 server 抢先。
# 改用 error_page + 独立 503：维护时让 location / 直接 return 503（用 rewrite map 动态）
# 最简单可靠：维护开关直接改 443 的 location / 行为——用 if(-f flag)（nginx 4.x if in location 对 return 安全）
echo "=== 检查当前 fcd-maint.inc 内容 ==="
cat /etc/nginx/flags/fcd-maint.inc
echo "=== 换用 flag 文件 + 主 location 内 if(-f) ==="
# 把 include 里的 ^~ / 去掉，改由主 location / 里加 if(-f flag)
: > /etc/nginx/flags/fcd-maint.inc
