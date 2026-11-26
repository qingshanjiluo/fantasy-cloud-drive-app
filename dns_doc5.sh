#!/usr/bin/env bash
cd /tmp
for U in "https://my.dnshe.com/knowledgebase/21/Domain-DNS-Resolution-API-Documentation.html" "https://my.dnshe.com/knowledgebase/13/DNSHE-Free-Domain-API-User-Guide-V2.0.html"; do
  echo "########## $U ##########"
  curl -sk --max-time 20 "$U" > /tmp/kb.html
  python3 - <<'EOF'
import re, html
t = open('/tmp/kb.html', encoding='utf-8', errors='ignore').read()
m = re.findall(r'<div[^>]*class="[^"]*(?:entry-content|article-body|kb-content|item-body|page-content)[^"]*"[^>]*>(.*)', t, re.S)
body = m[0] if m else t
body = re.sub(r'<script.*?</script>', '', body, flags=re.S)
body = re.sub(r'<style.*?</style>', '', body, flags=re.S)
body = re.sub(r'<br\s*/?>', '\n', body)
body = re.sub(r'</(p|div|h[1-6]|li|tr|pre|ul|ol)>', '\n', body)
body = re.sub(r'<[^>]+>', '', body)
body = html.unescape(body)
lines = [l.rstrip() for l in body.splitlines()]
out = [l.strip() for l in lines if l.strip()]
print('\n'.join(out[:260]))
EOF
done
echo "KB_DONE"
