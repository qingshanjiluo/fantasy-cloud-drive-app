#!/usr/bin/env bash
# kb/13 = DNSHE Free Domain API User Guide V2.0 —— 抓正文找 records 写端点
curl -sk --max-time 25 "https://my.dnshe.com/knowledgebase/13/DNSHE-Free-Domain-API-User-Guide-V2.0.html" > /tmp/kb13.html
python3 - <<'EOF'
import re, html
t = open('/tmp/kb13.html', encoding='utf-8', errors='ignore').read()
t = re.sub(r'<script.*?</script>', '', t, flags=re.S)
t = re.sub(r'<style.*?</style>', '', t, flags=re.S)
t = re.sub(r'<br\s*/?>', '\n', t)
t = re.sub(r'</(p|div|h[1-6]|li|tr|pre|td|th)>', '\n', t)
t = re.sub(r'<[^>]+>', '', t)
t = html.unescape(t)
lines = [x.strip() for x in t.splitlines() if x.strip()]
start = None
for i,l in enumerate(lines):
    if 'API' in l and ('V2' in l or 'Endpoint' in l or 'Basic' in l):
        start = i; break
seg = lines[start:start+300] if start else lines[:300]
print('\n'.join(seg))
EOF
echo DUMP_DONE
