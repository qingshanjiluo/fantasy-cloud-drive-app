#!/usr/bin/env bash
# zzhx.cc.cd 改 A → 47.80.7.231（组3 凭据反序；zzhx 是 cc.cd 子域，组3 覆盖 cc.cd 记录）
cd /tmp
K="cfsd_73d670065bc23c1ad0e5e8bb0c19dd16"
S="de244c77f0bee21e19dc8f0eec22e6dc51777e108164f0f49026d43b83bd73c6"
B="https://api005.dnshe.com/index.php?m=domain_hub"

echo "=== 1) 列 zzhx.cc.cd 记录（看现值与 host 形态）==="
curl -sk --max-time 15 -H "X-API-Key: $K" -H "X-API-Secret: $S" "$B&endpoint=records&action=list&domain=zzhx.cc.cd" | tee /tmp/zzhx_recs.json | head -c 800; echo

echo "=== 2) 删旧记录（host=@ 与 host=zzhx 各试）==="
for host in "@" "zzhx"; do
  echo "--- host=$host ---"
  curl -sk --max-time 15 -X POST -H "X-API-Key: $K" -H "X-API-Secret: $S" -H "Content-Type: application/json" \
    -d "{\"domain\":\"zzhx.cc.cd\",\"type\":\"A\",\"host\":\"$host\",\"value\":\"103.97.176.195\"}" \
    "$B&endpoint=records&action=delete" | head -c 300; echo
done

echo "=== 3) 加新记录 zzhx.cc.cd A → 47.80.7.231 ==="
curl -sk --max-time 15 -X POST -H "X-API-Key: $K" -H "X-API-Secret: $S" -H "Content-Type: application/json" \
  -d '{"domain":"zzhx.cc.cd","type":"A","host":"@","value":"47.80.7.231","ttl":600}' \
  "$B&endpoint=records&action=add" | head -c 300; echo

echo "=== 4) 复查 ==="
curl -sk --max-time 15 -H "X-API-Key: $K" -H "X-API-Secret: $S" "$B&endpoint=records&action=list&domain=zzhx.cc.cd" | head -c 800; echo

echo "=== 5) 本机 DNS 验证（等 60s 后）==="
sleep 60
for i in 1 2 3; do
  IP=$(getent hosts zzhx.cc.cd | awk '{print $1}' | head -1)
  echo "try$i: zzhx.cc.cd -> $IP"
  [ "$IP" = "47.80.7.231" ] && { echo "DNS_UPDATED"; break; }
  sleep 30
done
curl -sk -o /dev/null -w 'PUBLIC: %{http_code} time=%{time_total}\n' --max-time 15 "http://zzhx.cc.cd/" -H "Host: zzhx.cc.cd" || true
echo "DNSBIND_DONE"
