#!/usr/bin/env bash
# cc.cd / zzhx.cc.cd 记录探测：先 records list，命中则改 A → 47.80.7.231
cd /tmp
declare -a KS=(
  "73d8f76002448cbc4e58cdfb7a5cfca43ddf3d096ff179469d9c5d21a43259af|cfsd_f04f001721ca9a166e76de31dcf0bc29"
  "ff77119f2f3655b7771c1a4514473576070dae1cb8eebc3d743ebd2f0f42542b|cfsd_fd26721abd26fa675e6a677768ae8df"
  "de244c77f0bee21e19dc8f0eec22e6dc51777e108164f0f49026d43b83bd73c6|cfsd_73d670065bc23c1ad0e5e8bb0c19dd16"
)
B="https://api005.dnshe.com/index.php"
i=0
for pair in "${KS[@]}"; do
  i=$((i+1))
  K=${pair%%|*}; S=${pair##*|}
  H1="X-API-Key: $K"; H2="X-API-Secret: $S"
  echo "===== G$i ====="
  # 列 cc.cd 的记录
  echo -n "records(cc.cd): "
  R=$(curl -sk --max-time 15 -H "$H1" -H "$H2" "$B?m=domain_hub&endpoint=records&action=list&domain=cc.cd")
  echo "$R" | head -c 400; echo
  # 看里面有没有 zzhx
  if echo "$R" | grep -q "zzhx"; then
    echo "HIT_G$i: $(echo $R | head -c 300)"
    break
  fi
done
echo "===== 若有命中组，改记录 ====="
echo "$R" | head -c 200
