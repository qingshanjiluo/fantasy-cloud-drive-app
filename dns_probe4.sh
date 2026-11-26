#!/usr/bin/env bash
# records endpoint 变体全试（组1 凭据，tarvern 子域做格式探针）
cd /tmp
K="cfsd_f04f001721ca9a166e76de31dcf0bc29"
S="73d8f76002448cbc4e58cdfb7a5cfca43ddf3d096ff179469d9c5d21a43259af"
H1="X-API-Key: $K"; H2="X-API-Secret: $S"

echo "=== 404 页正文里的提示 ==="
curl -sk --max-time 12 -H "$H1" -H "$H2" "https://api005.dnshe.com/index.php?m=domain_hub&endpoint=records&action=list&domain=tarvern.cc.cd" | grep -oE '<title>[^<]*</title>' | head -2
# 404 页可能含可用路由提示
curl -sk --max-time 12 -H "$H1" -H "$H2" "https://api005.dnshe.com/index.php?m=domain_hub&endpoint=records&action=list&domain=tarvern.cc.cd" | grep -oiE '(api|endpoint|route|404)[^<]{0,80}' | head -8

echo "=== endpoint 变体 ==="
for ep in "dns&action=records" "records" "dns_records" "zones&action=records" "dns&action=list"; do
  out=$(curl -sk -o /dev/null -w "%{http_code}" --max-time 12 -H "$H1" -H "$H2" "https://api005.dnshe.com/index.php?m=domain_hub&endpoint=$ep&domain=tarvern.cc.cd")
  echo "endpoint=[$ep] -> $out"
done
echo "=== 直接 POST add（不 list，试 tarvern 加一条 TXT 探针再删）==="
curl -sk --max-time 15 -X POST -H "$H1" -H "$H2" -H "Content-Type: application/json" \
  -d '{"domain":"tarvern.cc.cd","type":"TXT","host":"@","value":"_fcd_probe","ttl":300}' \
  "https://api005.dnshe.com/index.php?m=domain_hub&endpoint=records&action=add" | head -c 300; echo
echo "=== subdomain API：endpoint=dns&domain=tarvern.cc.cd ==="
curl -sk --max-time 12 -H "$H1" -H "$H2" "https://api005.dnshe.com/index.php?m=domain_hub&endpoint=dns&action=list&domain=tarvern.cc.cd" | head -c 300; echo
echo "DONE"
