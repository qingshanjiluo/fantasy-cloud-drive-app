#!/usr/bin/env bash
# kb13 续：从 "API Endpoints" 起，抽取 endpoint / action / 参数 / 代码块
python3 - <<'EOF'
import re, html
t = open('/tmp/kb13.html', encoding='utf-8', errors='ignore').read()
t = re.sub(r'<script.*?</script>', '', t, flags=re.S)
t = re.sub(r'<style.*?</style>', '', t, flags=re.S)
t = re.sub(r'<br\s*/?>', '\n', t)
t = re.sub(r'</(p|div|h[1-6]|li|tr|pre|td|th|code)>', '\n', t)
t = re.sub(r'<[^>]+>', '', t)
t = html.unescape(t)
lines = [x.strip() for x in t.splitlines() if x.strip()]
i = next((n for n,l in enumerate(lines) if l.startswith('API Endpoints')), None)
seg = lines[i:] if i is not None else lines
out=[]
for l in seg:
    if re.search(r'(Endpoint|action|endpoint=|sections?|Records?|records?|1\.\d|2\.\d|3\.\d|POST|GET|PUT|DELETE|PAYLOAD|Example|record_?type|content|value|ttl|host)', l):
        out.append(l[:200])
print('\n'.join(out[:150]))
EOF
