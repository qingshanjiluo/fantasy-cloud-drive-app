#!/usr/bin/env bash
# 组2 反序精确复测（用户给定命令原样），打印状态码+完整体
B="https://api005.dnshe.com/index.php?m=domain_hub&endpoint=subdomains&action=list"
K="cfsd_fd26721abd26fa675e6a6777768ae8df"
S="ff77119f2f3655b7771c1a4514473576070dae1cb8eebc3d743ebd2f0f42542b"
echo "=== 反序（cfsd_ 进 Key）==="
curl -s -w "\nHTTP:%{http_code}\n" --max-time 20 -H "X-API-Key: $K" -H "X-API-Secret: $S" "$B"
echo "=== 正序（hex 进 Key）对照 ==="
curl -s -o /dev/null -w "HTTP:%{http_code}\n" --max-time 20 -H "X-API-Key: $S" -H "X-API-Secret: $K" "$B"
