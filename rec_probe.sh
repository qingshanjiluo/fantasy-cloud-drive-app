#!/usr/bin/env bash
# 组2 有效凭据下，穷举 records 读写端点的参数形状
B="https://api005.dnshe.com/index.php?m=domain_hub"
K="cfsd_fd26721abd26fa675e6a6777768ae8df"
S="ff77119f2f3655b7771c1a4514473576070dae1cb8eebc3d743ebd2f0f42542b"
H1="X-API-Key: $K"; H2="X-API-Secret: $S"
ZID=6824604731   # zzhx 子域 id

t(){ printf '%-58s => %s\n' "$1" "$(curl -sk --max-time 12 -H "$H1" -H "$H2" "$B&$1" | head -c 130)"; }

t "endpoint=records&action=list&domain=zzhx.cc.cd"
t "endpoint=records&action=list&subdomain_id=$ZID"
t "endpoint=records&action=list&id=$ZID"
t "endpoint=records&action=list&domain=cc.cd&subdomain=zzhx"
t "endpoint=subdomains&action=records&id=$ZID"
t "endpoint=subdomains&action=get&id=$ZID"
t "endpoint=subdomains&action=detail&id=$ZID"
t "endpoint=dns_records&action=list&domain=zzhx.cc.cd"
t "endpoint=records&action=list&zone=cc.cd"
t "endpoint=records&action=list&full_domain=zzhx.cc.cd"
echo "--- 子域 get 的完整返回（可能有 dns 字段）---"
curl -sk --max-time 12 -H "$H1" -H "$H2" "$B&endpoint=subdomains&action=get&id=$ZID" | head -c 600
echo
