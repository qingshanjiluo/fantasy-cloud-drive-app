#!/usr/bin/env bash
cd /tmp
KB="https://my.dnshe.com/knowledgebase"
echo "=== 列全部 knowledgebase 条目 ==="
curl -sk --max-time 15 "$KB/" | grep -oE 'href="[^"]*knowledgebase/[0-9]+/[^"]*"' | sort -u | head -20
# DDNS 教程页（可能含 token 用法与端点）
echo "=== DDNS 教程 ==="
for u in "$KB/1/DDNS-Usage-Tutorial" "$KB/1/Domain-DNS-Resolution-Service-Documentation" "$KB/1/DNSHE-Free-Domain-Refresh-and-API-Command-Update-Method"; do
  code=$(curl -sk -o /dev/null -w "%{http_code}" --max-time 12 "$u")
  echo "$u -> $code"
done
# 直接找带 slug 的页
curl -sk --max-time 15 "$KB/" | grep -oE 'knowledgebase/[0-9]+/[^"&]*' | sort -u | head -20
echo "DONE"
