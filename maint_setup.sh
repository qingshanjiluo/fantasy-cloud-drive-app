#!/bin/bash
# 维护页 + nginx 开关（可靠版：独立 maintenance conf，开=生效 503 拦全, 关=空文件放行）
cat > /var/www/fcd-maintenance.html <<'HTML'
<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>维护中 · 幻想云盘</title><style>
:root{--bg:#1a1330;--panel:#241a3d;--violet:#a78bfa;--violet2:#7c3aed;--text:#e9e4f5;--muted:#9d8fc0}
*{margin:0;padding:0;box-sizing:border-box}
body{min-height:100vh;display:flex;align-items:center;justify-content:center;background:radial-gradient(1200px 600px at 50% 0%,#2a1f4a 0%,var(--bg) 60%);color:var(--text);font-family:-apple-system,"Segoe UI",system-ui,sans-serif}
.card{max-width:420px;width:92%;text-align:center;padding:48px 36px;background:var(--panel);border:1px solid rgba(167,139,250,.25);border-radius:20px;box-shadow:0 30px 80px rgba(0,0,0,.5)}
.icon{width:72px;height:72px;margin:0 auto 24px;border-radius:50%;background:linear-gradient(135deg,var(--violet2),var(--violet));display:flex;align-items:center;justify-content:center;font-size:34px;animation:p 2s ease-in-out infinite}
@keyframes p{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
h1{font-size:22px;margin-bottom:10px}p{color:var(--muted);font-size:14px;line-height:1.7;margin-bottom:22px}
.dots{display:flex;gap:8px;justify-content:center}.dots span{width:8px;height:8px;border-radius:50%;background:var(--violet);animation:b 1.4s infinite}.dots span:nth-child(2){animation-delay:.2s}.dots span:nth-child(3){animation-delay:.4s}
@keyframes b{0%,80%,100%{opacity:.2}40%{opacity:1}}.tag{margin-top:26px;font-size:12px;color:var(--muted);opacity:.7}
</style></head><body><div class="card"><div class="icon">⚙</div><h1>网站维护中</h1><p>幻想云盘正在进行数据迁移与升级<br>请稍后再访问</p><div class="dots"><span></span><span></span><span></span></div><div class="tag">Fantasy Cloud · 维护窗口</div></div></body></html>
HTML

mkdir -p /etc/nginx/flags
# 维护开关 conf（include 在主 443 server 内 location / 同级；开=写内容, 关=空）
: > /etc/nginx/flags/fcd-maint.inc
nginx -t 2>&1 | tail -1

echo "=== 开/关函数（写 /etc/nginx/flags/fcd-maint.inc）==="
cat > /usr/local/bin/fcd-maint.sh <<'SH'
#!/bin/bash
INC=/etc/nginx/flags/fcd-maint.inc
case "$1" in
  on)
    cat > $INC <<'EOT'
location ^~ / {
    error_page 503 = /fcd_maint.html;
    rewrite ^ /fcd_maint.html last;
}
location = /fcd_maint.html {
    root /var/www;
}
EOT
    ;;
  off) : > $INC ;;
  *) echo "用法: fcd-maint.sh on|off"; exit 1 ;;
esac
nginx -t 2>/dev/null && nginx -s reload && echo "nginx 已 reload, 维护状态=$([ -s $INC ] && echo 开 || echo 关)"
SH
chmod +x /usr/local/bin/fcd-maint.sh
echo "命令: fcd-maint.sh on / fcd-maint.sh off"
echo ""
echo "=== 当前主 443 server 是否已 include 该开关 ==="
grep -n 'fcd-maint.inc' /etc/nginx/conf.d/fantasy-cloud-drive.conf || echo "未注入,注入中..."
if ! grep -q 'fcd-maint.inc' /etc/nginx/conf.d/fantasy-cloud-drive.conf; then
  python3 - <<'PY'
p='/etc/nginx/conf.d/fantasy-cloud-drive.conf'
s=open(p).read()
# 在 443 server 的 "location / {" 前注入 include（maintenance 开时 ^~ / 优先于 location /）
s=s.replace("    location / {\n        proxy_pass http://127.0.0.1:8000;",
            "    include /etc/nginx/flags/fcd-maint.inc;\n    location / {\n        proxy_pass http://127.0.0.1:8000;",1)
open(p,'w').write(s)
print("443 server 已注入 include")
PY
fi
grep -n 'fcd-maint.inc' /etc/nginx/conf.d/fantasy-cloud-drive.conf
nginx -t 2>&1 | tail -1
