#!/usr/bin/env bash
# gu 侧试 DNSHE API（api005.dnshe.com 若可解析则跑）
cd /tmp
pairs=("73d8f76002448cbc4e58cdfb7a5cfca43ddf3d096ff179469d9c5d21a43259af cfsd_f04f001721ca9a166e76de31dcf0bc29"
       "ff77119f2f3655b7771c1a4514473576070dae1cb8eebc3d743ebd2f0f42542b cfsd_fd26721abd26fa675e6a677768ae8df"
       "de244c77f0bee21e19dc8f0eec22e6dc51777e108164f0f49026d43b83bd73c6 cfsd_73d670065bc23c1ad0e5e8bb0c19dd16")
i=1
for pr in "${pairs[@]}"; do
  set -- $pr
  K=$1; S=$2
  echo "--- G$i ---"
  echo -n "api005: "
  curl -sk -o /dev/null -w "%{http_code}" --max-time 15 -H "X-API-Key: $K" -H "X-API-Secret: $S" \
    "https://api005.dnshe.com/index.php?m=domain_hub&endpoint=subdomains&action=list" 2>&1 || echo UNREACH
  echo
  echo -n "api: "
  curl -sk -o /dev/null -w "%{http_code}" --max-time 15 -H "X-API-Key: $K" -H "X-API-Secret: $S" \
    "https://api.dnshe.com/index.php?m=domain_hub&endpoint=subdomains&action=list" 2>&1 || echo UNREACH
  echo
  i=$((i+1))
done
echo "=== 401 的话看返回体 ==="
K=${pairs[0]%% *}; S=${pairs[0]##* }
curl -sk --max-time 15 -H "X-API-Key: $K" -H "X-API-Secret: $S" \
  "https://api005.dnshe.com/index.php?m=domain_hub&endpoint=subdomains&action=list" | head -c 300
echo
