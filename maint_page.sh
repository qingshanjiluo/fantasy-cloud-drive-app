#!/bin/bash
# 维护页 + nginx include 开关（开=全拦 503, 关=放行）
cat > /var/www/fcd-maintenance.html <<'HTML'
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>维护中 · 幻想云盘</title>
<style>
:root{--bg:#1a1330;--panel:#241a3d;--violet:#a78bfa;--violet2:#7c3aed;--text:#e9e4f5;--muted:#9d8fc0}
*{margin:0;padding:0;box-sizing:border-box}
body{min-height:100vh;display:flex;align-items:center;justify-content:center;background:radial-gradient(1200px 600px at 50% 0%,#2a1f4a 0%,var(--bg) 60%);color:var(--text);font-family:-apple-system,"Segoe UI",system-ui,sans-serif}
.card{max-width:420px;width:92%;text-align:center;padding:48px 36px;background:var(--panel);border:1px solid rgba(167,139,250,.25);border-radius:20px;box-shadow:0 30px 80px rgba(0,0,0,.5)}
.icon{width:72px;height:72px;margin:0 auto 24px;border-radius:50%;background:linear-gradient(135deg,var(--violet2),var(--violet));display:flex;align-items:center;justify-content:center;font-size:34px;animation:pulse 2s ease-in-out infinite}
@keyframes pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
h1{font-size:22px;margin-bottom:10px}
p{color:var(--muted);font-size:14px;line-height:1.7;margin-bottom:22px}
.dots{display:flex;gap:8px;justify-content:center}
.dots span{width:8px;height:8px;border-radius:50%;background:var(--violet);animation:blink 1.4s infinite}
.dots span:nth-child(2){animation-delay:.2s}.dots span:nth-child(3){animation-delay:.4s}
@keyframes blink{0%,80%,100%{opacity:.2}40%{opacity:1}}
.tag{margin-top:26px;font-size:12px;color:var(--muted);opacity:.7}
</style>
</head>
<body>
<div class="card">
  <div class="icon">⚙</div>
  <h1>网站维护中</h1>
  <p>幻想云盘正在进行数据迁移与升级<br>请稍后再访问</p>
  <div class="dots"><span></span><span></span><span></span></div>
  <div class="tag">Fantasy Cloud · 维护窗口</div>
</div>
</body>
</html>
HTML
echo "① 维护页 OK: /var/www/fcd-maintenance.html"

# ② nginx include 文件（平时空=放行；开维护写全拦）
mkdir -p /etc/nginx/flags
: > /etc/nginx/flags/fcd-maint.inc   # 空 = 不拦
nginx -t 2>&1 | tail -1

echo ""
echo "=== 主 fcd 443 server 里插入 include（若没有）==="
if ! grep -q 'include /etc/nginx/flags/fcd-maint.inc' /etc/nginx/conf.d/fantasy-cloud-drive.conf; then
  # 在 443 server 的 location / 前插 include（维护开启时该 include 内容覆盖 location /）
  python3 - <<'PY'
import re
p='/etc/nginx/conf.d/fantasy-cloud-drive.conf'
s=open(p).read()
marker="    location / {\n        proxy_pass http://127.0.0.1:8000;"
# 在 443 server 块里第一个 location / 前插 include
# 简单：在所有 "location / {" 前插一行 include（维护 inc 空时不影响）
s=s.replace("    location / {\n        proxy_pass",
            "    include /etc/nginx/flags/fcd-maint.inc;\n    location / {\n        proxy_pass")
open(p,'w').write(s)
print("已注入 include")
PY
fi
grep -n 'fcd-maint.inc' /etc/nginx/conf.d/fantasy-cloud-drive.conf
nginx -t 2>&1 | tail -1
