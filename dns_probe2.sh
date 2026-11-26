#!/usr/bin/env bash
# zzhx.cc.cd 不在组3 子域清单 → 记录操作需用「子域 API」：
# domain=cc.cd（组3 覆盖 cc.cd），host=zzhx；试 3 种 domain 传法
cd /tmp
K="cfsd_73d670065bc23c1ad0e5e8bb0c19dd16"
S="de244c77f0bee21e19dc8f0eec22e6dc51777e108164f0f49026d43b83bd73c6"
B="https://api005.dnshe.com/index.php?m=domain_hub"

echo "=== A) records list domain=cc.cd ==="
curl -sk --max-time 15 -H "X-API-Key: $K" -H "X-API-Secret: $S" "$B&endpoint=records&action=list&domain=cc.cd" | head -c 600; echo
echo "=== B) records list 带 subdomain 参数 ==="
curl -sk --max-time 15 -H "X-API-Key: $K" -H "X-API-Secret: $S" "$B&endpoint=records&action=list&domain=cc.cd&subdomain=zzhx" | head -c 400; echo
echo "=== C) 组3 全部子域的记录（逐域）==="
for d in sifangzhiji.cc.cd zzhxwolf.cc.cd; do
  echo "--- $d ---"
  curl -sk --max-time 15 -H "X-API-Key: $K" -H "X-API-Secret: $S" "$B&endpoint=records&action=list&domain=$d" | head -c 300; echo
done
echo "=== D) 组1 子域记录（对照格式）==="
K1="cfsd_f04f001721ca9a166e76de31dcf0bc29"
S1="73d8f76002448cbc4e58cdfb7a5cfca43ddf3d096ff179469d9c5d21a43259af"
curl -sk --max-time 15 -H "X-API-Key: $K1" -H "X-API-Secret: $S1" "$B&endpoint=records&action=list&domain=tarvern.cc.cd" | head -c 500; echo
echo "DONE"
