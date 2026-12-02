#!/bin/bash
# 维护开关：可靠版 = 主 location / 里 if(-f flag) return 503（nginx location 内 if 对 return 安全）
# 先清掉之前 include 的残留
sed -i '/include \/etc\/nginx\/flags\/fcd-maint.inc;/d' /etc/nginx/conf.d/fantasy-cloud-drive.conf
# 维护页
cat > /var/www/fcd-maintenance.html <<'HTML'
<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>维护中 · 幻想云盘</title><style>
:root{--bg:#1a1330;--panel:#241a3d;--violet:#a78bfa;--violet2:#7c3aed;--text:#e9e4f5;--muted:#9d8fc0}
*{margin:0;padding:0;box-sizing:border-box}body{min-height:100vh;display:flex;align-items:center;justify-content:center;background:radial-gradient(1200px 600px at 50% 0%,#2a1f4a 0%,var(--bg) 60%);color:var(--text);font-family:-apple-system,"Segoe UI",system-ui,sans-serif}
.card{max-width:420px;width:92%;text-align:center;padding:48px 36px;background:var(--panel);border:1px solid rgba(167,139,250,.25);border-radius:20px;box-shadow:0 30px 80px rgba(0,0,0,.5)}
.icon{width:72px;height:72px;margin:0 auto 24px;border-radius:50%;background:linear-gradient(135deg,var(--violet2),var(--violet));display:flex;align-items:center;justify-content:center;font-size:34px;animation:p 2s ease-in-out infinite}@keyframes p{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
h1{font-size:22px;margin-bottom:10px}p{color:var(--muted);font-size:14px;line-height:1.7;margin-bottom:22px}
.dots{display:flex;gap:8px;justify-content:center}.dots span{width:8px;height:8px;border-radius:50%;background:var(--violet);animation:b 1.4s infinite}.dots span:nth-child(2){animation-delay:.2s}.dots span:nth-child(3){animation-delay:.4s}@keyframes b{0%,80%,100%{opacity:.2}40%{opacity:1}}.tag{margin-top:26px;font-size:12px;color:var(--muted);opacity:.7}
</style></head><body><div class="card"><div class="icon">⚙</div><h1>网站维护中</h1><p>幻想云盘正在进行数据迁移与升级<br>请稍后再访问</p><div class="dots"><span></span><span></span><span></span></div><div class="tag">Fantasy Cloud · 维护窗口</div></div></body></html>
HTML
# 维护开关命令：在 443 server 的 location / 前插入 if(-f flag) 块（幂等：先删旧的再插）
cat > /usr/local/bin/fcd-maint.sh <<'SH'
#!/bin/bash
CONF=/etc/nginx/conf.d/fantasy-cloud-drive.conf
FLAG=/etc/nginx/flags/fcd_maintenance
case "$1" in
  on)
    touch $FLAG
    # 若没插过维护块就插（443 的 location / 前）
    if ! grep -q 'fcd-maintenance-ifdef' $CONF; then
      python3 - <<'PY'
import re
p='/etc/nginx/conf.d/fantasy-cloud-drive.conf'
s=open(p).read()
block='''    # fcd-maintenance-ifdef (开维护时 touch flag 全站 503)
    location / {
        if (-f /etc/nginx/flags/fcd_maintenance) {
            return 503;
        }
        proxy_pass http://127.0.0.1:8000;
'''
# 替换 443 server 里的 proxy_pass 块：把 proxy_pass 前加 if(-f)
# 定位 443 listen 后的 location /
s=re.sub(r'(location / \{\n)(\s*)(proxy_pass http://127\.0\.0\.1:8000;)',
         r'\1    if (-f /etc/nginx/flags/fcd_maintenance) { return 503; }\n\2\3',
         s, count=1)
open(p,'w').write(s)
print('已插入维护判断(if -f flag)')
PY
    fi
    nginx -t 2>/dev/null && nginx -s reload && echo "维护=开(503)"
    ;;
  off)
    rm -f $FLAG
    nginx -t 2>/dev/null && nginx -s reload && echo "维护=关(放行)"
    ;;
  *) echo "用法: fcd-maint.sh on|off"; exit 1 ;;
esac
SH
chmod +x /usr/local/bin/fcd-maint.sh
echo "=== 当前 flag 状态: $( [ -f /etc/nginx/flags/fcd_maintenance ] && echo 存在 || echo 无 ) ==="
