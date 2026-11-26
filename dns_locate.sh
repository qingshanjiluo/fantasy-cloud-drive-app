#!/usr/bin/env bash
# zzhx.cc.cd 改 A → 47.80.7.231（zzhxwolf.cc.cd 在组3，先列组3确认）
cd /tmp
G3K="cfsd_73d670065bc23c1ad0e5e8bb0c19dd16"
G3S="de244c77f0bee21e19dc8f0eec22e6dc51777e108164f0f49026d43b83bd73c6"
G2K="cfsd_fd26721abd26fa675e6a677768ae8df"
G2S="ff77119f2f3655b7771c1a4514473576070dae1cb8eebc3d743ebd2f0f42542b"
B="https://api005.dnshe.com/index.php?m=domain_hub"

echo "=== 列组3全部子域（找 zzhx 所在组）==="
curl -sk --max-time 15 -H "X-API-Key: $G3K" -H "X-API-Secret: $G3S" "$B&endpoint=subdomains&action=list" | tee /tmp/g3sub.json | python3 -c 'import sys,json;[print(s["full_domain"],s["status"]) for s in json.load(sys.stdin).get("subdomains",[])]' 2>/dev/null
echo "=== 列组2（看 zzhx 是否也在组2）==="
curl -sk --max-time 15 -H "X-API-Key: $G2K" -H "X-API-Secret: $G2S" "$B&endpoint=subdomains&action=list" | head -c 300; echo
