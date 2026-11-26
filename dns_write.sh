#!/usr/bin/env bash
# zzhx.cc.cd（subdomain_id=6824604731）dns_records 读写
B="https://api005.dnshe.com/index.php?m=domain_hub"
K="cfsd_fd26721abd26fa675e6a6777768ae8df"
S="ff77119f2f3655b7771c1a4514473576070dae1cb8eebc3d743ebd2f0f42542b"
H1="X-API-Key: $K"; H2="X-API-Secret: $S"; HJ="Content-Type: application/json"
SID=6824604731

echo "=== 1) 列现有记录 ==="
curl -sk --max-time 15 -H "$H1" -H "$H2" "$B&endpoint=dns_records&action=list&subdomain_id=$SID" | tee /tmp/zzhx_dns.json
echo
echo "=== 2) 建 A 记录 → 47.80.7.231 ==="
curl -sk --max-time 15 -X POST -H "$H1" -H "$H2" -H "$HJ" \
  -d "{\"subdomain_id\":$SID,\"type\":\"A\",\"name\":\"@\",\"content\":\"47.80.7.231\",\"ttl\":600}" \
  "$B&endpoint=dns_records&action=create"
echo
echo "=== 3) 复查 ==="
curl -sk --max-time 15 -H "$H1" -H "$H2" "$B&endpoint=dns_records&action=list&subdomain_id=$SID"
echo
