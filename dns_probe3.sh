#!/usr/bin/env bash
# 单条子域记录格式探测（组3 名下的 7 个子域全试 + 组1 对照）
cd /tmp
K="cfsd_73d670065bc23c1ad0e5e8bb0c19dd16"
S="de244c77f0bee21e19dc8f0eec22e6dc51777e108164f0f49026d43b83bd73c6"
B="https://api005.dnshe.com/index.php?m=domain_hub"
for d in sifangzhiji.cc.cd zzhxwolf.cc.cd zzhxider.cc.cd familys.cc.cd zuiweng.cc.cd campuswall.cc.cd campuswall.l.cd; do
  out=$(curl -sk --max-time 12 -H "X-API-Key: $K" -H "X-API-Secret: $S" "$B&endpoint=records&action=list&domain=$d" | head -c 200)
  if echo "$out" | grep -q "success"; then echo "OK  $d => $out"; else echo "MISS $d => $(echo $out | head -c 80)"; fi
done
echo "--- 组1 对照 ---"
K1="cfsd_f04f001721ca9a166e76de31dcf0bc29"; S1="73d8f76002448cbc4e58cdfb7a5cfca43ddf3d096ff179469d9c5d21a43259af"
for d in tarvern.cc.cd 1940netdisk.l.cd; do
  out=$(curl -sk --max-time 12 -H "X-API-Key: $K1" -H "X-API-Secret: $S1" "$B&endpoint=records&action=list&domain=$d" | head -c 200)
  if echo "$out" | grep -q "success"; then echo "OK  $d => $out"; else echo "MISS $d => $(echo $out | head -c 80)"; fi
done
echo "PROBE_DONE"
