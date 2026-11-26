#!/usr/bin/env bash
cd /tmp
DOC="https://my.dnshe.com/knowledgebase/1/Free-Domain-Name-Service-API-User-Manual"
curl -sk --max-time 20 "$DOC" > /tmp/dnshe_doc.html
python3 - <<'EOF'
import re, html
t = open('/tmp/dnshe_doc.html', encoding='utf-8', errors='ignore').read()
# 正文主体（去 header/footer 噪音）
m = re.findall(r'<div[^>]*class="[^"]*(?:entry|article|content|body|kb)[^"]*"[^>]*>(.*?)</div>\s*<(?:footer|div class="footer)', t, re.S)
body = m[0] if m else t
body = re.sub(r'<script.*?</script>', '', body, flags=re.S)
body = re.sub(r'<style.*?</style>', '', body, flags=re.S)
body = re.sub(r'<br\s*/?>', '\n', body)
body = re.sub(r'</(p|div|h[1-6]|li|tr|pre)>', '\n', body)
body = re.sub(r'<[^>]+>', '', body)
body = html.unescape(body)
lines = [l.rstrip() for l in body.splitlines()]
out = []
for l in lines:
    s = l.strip()
    if s and len(s) > 1:
        out.append(s)
print('\n'.join(out[:200]))
EOF
echo "DOC_DUMP_DONE"
