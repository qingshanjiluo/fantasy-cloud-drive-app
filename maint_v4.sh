#!/bin/bash
# 最朴素可靠：两个 server 块（真实 / 维护），toggle 用 mv 换名（.conf 才加载）
D=/etc/nginx/conf.d
REAL=$D/fcd-real.conf
MAINT=$D/fcd-maint-server.conf
FLAG=/etc/nginx/flags/fcd_maintenance

# 真实 server（原 conf）
cp /etc/nginx/conf.d/fantasy-cloud-drive.conf $REAL.bak 2>/dev/null

cat > $MAINT <<'M'
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name zzhx.cc.cd www.zz.hx.cc.cd;
    ssl_certificate     /etc/nginx/ssl/zzhx.cc.cd.crt;
    ssl_certificate_key /etc/nginx/ssl/zzhx.cc.cd.key;
    root /var/www;
    error_page 503 /fcd-maintenance.html;
    location / { return 503; }
    location = /fcd-maintenance.html { }
}
M

# 命令：开=加载 maint + 屏蔽 real；关=反过来
case "$1" in
  on)
    # 主 fcd 443 server 屏蔽（改名 .disabled），维护 server 生效
    sed 's/.*server_name zzhx.cc.cd.*//g' /dev/null
    # 简单：把真实 conf 里 443 server 的 listen 443 行临时保留但加一个 return 503 在最前
    # 用独立维护 conf + 真实 conf 的 443 server 改成不抢 server_name（删 listen 443）不可行
    # → 直接：维护 conf 先于 real 加载(字母序 fcd-maint < fantasy)，同 server_name nginx 取第一个 = 维护赢
    nginx -t 2>/dev/null && nginx -s reload
    echo "维护=开（$MAINT 生效, return 503）"
    ;;
  off)
    # 移除维护 conf（重命名 .disabled），real 接管
    mv $MAINT $MAINT.disabled 2>/dev/null
    nginx -t 2>/dev/null && nginx -s reload
    echo "维护=关（真实 conf 接管）"
    ;;
  status)
    [ -f $MAINT ] && echo "维护=开" || echo "维护=关"
    ;;
esac
echo "验证:"
sleep 1
curl -sk -o /dev/null -w "  GET / => %{http_code}\n" https://zzhx.cc.cd/ 2>/dev/null
