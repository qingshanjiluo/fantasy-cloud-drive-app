#!/usr/bin/env bash
# domain_hub 全 action 矩阵（组3 反序，找可用的写操作通道）
cd /tmp
K="cfsd_73d670065bc23c1ad0e5e8bb0c19dd16"
S="de244c77f0bee21e19dc8f0eec22e6dc51777e108164f0f49026d43b83bd73c6"
B="https://api005.dnshe.com/index.php?m=domain_hub"

for ep in "dns&action=list" "dns&action=records" "dns_records&action=list" "dns&action=ddns" "records&action=ddns" "ddns&action=list"; do
  out=$(curl -sk --max-time 12 -H "X-API-Key: $K" -H "X-API-Secret: $S" "$B&endpoint=$ep" | head -c 120)
  printf '%-28s => %s\n' "$ep" "$out"
done
echo "=== 组1 同步试（组1 凭据反序也通吗）==="
K1="cfsd_f04f001721ca9a166e76de31dcf0bc29"
S1="73d8f76002448cbc4e58cdfb7a5cfca43ddf3d096ff179469d9c5d21a43259af"
out=$(curl -sk --max-time 12 -H "X-API-Key: $K1" -H "X-API-Secret: $S1" "$B&endpoint=subdomains&action=list" | head -c 120)
echo "G1 subdomains => $out"
out=$(curl -sk --max-time 12 -H "X-API-Key: $K1" -H "X-API-Secret: $S1" "$B&endpoint=dns&action=list&domain=tarvern.cc.cd" | head -c 120)
echo "G1 dns/list   => $out"
echo "MATRIX_DONE"
