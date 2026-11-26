#!/usr/bin/env bash
# 读 DNSHE API 文档（本地 runbook 引用的 knowledgebase 页）
cd /tmp
DOC="https://my.dnshe.com/knowledgebase/1/Free-Domain-Name-Service-API-User-Manual"
echo "=== 文档可达性 ==="
curl -sk -o /dev/null -w "doc: %{http_code}\n" --max-time 15 "$DOC"
echo "=== 抓 endpoint/路由说明 ==="
curl -sk --max-time 20 "$DOC" | python3 -c '
import sys,re,html
t=sys.stdin.read()
t=re.sub(r"<script.*?</script>","",t,flags=re.S)
t=re.sub(r"<style.*?</style>","",t,flags=re.S)
t=re.sub(r"<[^>]+>"," ",t)
t=html.unescape(t)
t=re.sub(r"[ \t]+"," ",t)
lines=[l.strip() for l in t.splitlines() if l.strip()]
# 找 endpoint/action/m= 相关行
for l in lines:
    if re.search(r"endpoint|action=|m=domain|/index\.php|X-API", l):
        print(l[:160])
' | head -40
echo "DOC_DONE"
