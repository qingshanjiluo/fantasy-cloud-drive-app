#!/usr/bin/env bash
B="https://api005.dnshe.com/index.php?m=domain_hub"
G2K="cfsd_fd26721abd26fa675e6a677768ae8df"; G2S="ff77119f2f3655b7771c1a4514473576070dae1cb8eebc3d743ebd2f0f42542b"
G3K="cfsd_73d670065bc23c1ad0e5e8bb0c19dd16"; G3S="de244c77f0bee21e19dc8f0eec22e6dc51777e108164f0f49026d43b83bd73c6"
echo -n "G2_sub: "; curl -sk -o /dev/null -w '%{http_code}\n' --max-time 12 -H "X-API-Key: $G2K" -H "X-API-Secret: $G2S" "$B&endpoint=subdomains&action=list"
echo -n "G3_sub: "; curl -sk -o /dev/null -w '%{http_code}\n' --max-time 12 -H "X-API-Key: $G3K" -H "X-API-Secret: $G3S" "$B&endpoint=subdomains&action=list"
echo "=== G3 全量子域（找 zzhx）==="
curl -sk --max-time 12 -H "X-API-Key: $G3K" -H "X-API-Secret: $G3S" "$B&endpoint=subdomains&action=list" | python3 -c 'import sys,json
d=json.load(sys.stdin)
for s in d.get("subdomains",[]):
    print(s["full_domain"], s.get("status"), s.get("cloudflare_zone_id","")[:12])' 2>/dev/null | head -12
echo "=== 组2 全 endpoint 再探（看 records 是否 404/401 差异）==="
for ep in "subdomains&action=list" "records&action=list&domain=zzhx.cc.cd" "zones&action=list" "dns&action=list"; do
  echo -n "G2 [$ep]: "
  curl -sk --max-time 12 -H "X-API-Key: $G2K" -H "X-API-Secret: $G2S" "$B&endpoint=$ep" | head -c 100; echo
done
echo "CONFIRM_DONE"
