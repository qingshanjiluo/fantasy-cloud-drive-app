#!/usr/bin/env bash
# zzhx.cc.cd 属组2（反序：X-API-Key=cfsd_，X-API-Secret=裸hex64）
K="cfsd_fd26721abd26fa675e6a677768ae8df"
S="ff77119f2f3655b7771c1a4514473576070dae1cb8eebc3d743ebd2f0f42542b"
B="https://api005.dnshe.com/index.php?m=domain_hub"
echo "=== 1) 列子域（组2）==="
curl -sk --max-time 15 -H "X-API-Key: $K" -H "X-API-Secret: $S" "$B&endpoint=subdomains&action=list" | head -c 500; echo
echo "=== 2) 列 zzhx.cc.cd 现有记录 ==="
curl -sk --max-time 15 -H "X-API-Key: $K" -H "X-API-Secret: $S" "$B&endpoint=records&action=list&domain=zzhx.cc.cd" | tee /tmp/zzhx_records.json | head -c 800; echo
echo "=== 3) 加/更 A 记录 → 47.80.7.231 ==="
curl -sk --max-time 15 -X POST -H "X-API-Key: $K" -H "X-API-Secret: $S" -H "Content-Type: application/json" \
  -d '{"domain":"zzhx.cc.cd","type":"A","host":"@","value":"47.80.7.231","ttl":600}' "$B&endpoint=records&action=add" | head -c 400; echo
echo "=== 4) 复查 ==="
curl -sk --max-time 15 -H "X-API-Key: $K" -H "X-API-Secret: $S" "$B&endpoint=records&action=list&domain=zzhx.cc.cd" | head -c 600; echo
echo "DNSBIND_DONE"
