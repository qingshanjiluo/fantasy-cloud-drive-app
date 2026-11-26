#!/usr/bin/env bash
cd /tmp
DOC="https://my.dnshe.com/knowledgebase/1/Free-Domain-Name-Service-API-User-Manual"
curl -sk --max-time 20 "$DOC" > /tmp/dnshe_doc.html
echo "SIZE: $(wc -c < /tmp/dnshe_doc.html)"
python3 - <<'EOF'
import re, html
t = open('/tmp/dnshe_doc.html', encoding='utf-8', errors='ignore').read()
t = re.sub(r'<script.*?</script>', '', t, flags=re.S)
t = re.sub(r'<style.*?</style>', '', t, flags=re.S)
t = re.sub(r'<[^>]+>', '\n', t)
t = html.unescape(t)
lines = [l.strip() for l in t.splitlines() if l.strip()]
keep = []
for l in lines:
    if re.search(r'(endpoint|action|method|GET|POST|records|dns|list|add|delete|domain=|参数|接口|路由)', l) and len(l) < 200:
        keep.append(l)
print('\n'.join(keep[:80]))
EOF
echo "EXTRACT_DONE"
