#!/usr/bin/env bash
# DNSHE API v1：m=dns&api_route=/v1，Authorization: Bearer adns_
cd /tmp
BASE="https://api005.dnshe.com/index.php?m=dns"
K="cfsd_73d670065bc23c1ad0e5e8bb0c19dd16"
S="de244c77f0bee21e19dc8f0eec22e6dc51777e108164f0f49026d43b83bd73c6"

echo "=== A) Bearer=$K (cfsd 值) ==="
curl -sk --max-time 15 -H "Authorization: Bearer $K" -H "Accept: application/json" \
  -G "$BASE" --data-urlencode "api_route=/v1/zones" --data-urlencode "q=cc.cd" | head -c 500; echo
echo "=== B) Bearer=$S (hex 值) ==="
curl -sk --max-time 15 -H "Authorization: Bearer $S" -H "Accept: application/json" \
  -G "$BASE" --data-urlencode "api_route=/v1/zones" --data-urlencode "q=cc.cd" | head -c 500; echo
echo "=== C) 组2 两向 ==="
K2="cfsd_fd26721abd26fa675e6a677768ae8df"; S2="ff77119f2f3655b7771c1a4514473576070dae1cb8eebc3d743ebd2f0f42542b"
curl -sk --max-time 15 -H "Authorization: Bearer $K2" -G "$BASE" --data-urlencode "api_route=/v1/zones" --data-urlencode "q=zzhx" | head -c 300; echo
curl -sk --max-time 15 -H "Authorization: Bearer $S2" -G "$BASE" --data-urlencode "api_route=/v1/zones" --data-urlencode "q=zzhx" | head -c 300; echo
echo "V1_DONE"
