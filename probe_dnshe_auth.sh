#!/usr/bin/env bash
# DNSHE 认证风格矩阵（gu 侧，api005 可达）
cd /tmp
K="73d8f76002448cbc4e58cdfb7a5cfca43ddf3d096ff179469d9c5d21a43259af"
S="cfsd_f04f001721ca9a166e76de31dcf0bc29"
U="https://api005.dnshe.com/index.php?m=domain_hub&endpoint=subdomains&action=list"
echo -n "A Bearer=key: "; curl -sk -o /dev/null -w "%{http_code}\n" --max-time 12 -H "Authorization: Bearer $K" "$U"
echo -n "B Basic k:s: "; curl -sk -o /dev/null -w "%{http_code}\n" --max-time 12 -u "$K:$S" "$U"
echo -n "C Basic k: : "; curl -sk -o /dev/null -w "%{http_code}\n" --max-time 12 -u "$K:" "$U"
echo -n "D dual: "; curl -sk -o /dev/null -w "%{http_code}\n" --max-time 12 -H "X-API-Key: $K" -H "X-API-Secret: $S" "$U"
echo "=== 401 返回体（D） ==="
curl -sk --max-time 12 -H "X-API-Key: $K" -H "X-API-Secret: $S" "$U" | head -c 200; echo
echo "=== my.dnshe.com 登录页 cookie 探针 ==="
curl -sk -o /dev/null -w "clientarea: %{http_code}\n" --max-time 12 "https://my.dnshe.com/clientarea.php"
curl -sk -o /dev/null -w "domain_hub: %{http_code}\n" --max-time 12 "https://my.dnshe.com/index.php?m=domain_hub"
