#!/usr/bin/env bash
# 全矩阵：3 组 × 正反序 × 5 种 endpoint 变体，看响应体差异
cd /tmp
B="https://api005.dnshe.com/index.php"
G2K1="cfsd_fd26721abd26fa675e6a677768ae8df"
G2S1="ff77119f2f3655b7771c1a4514473576070dae1cb8eebc3d743ebd2f0f42542b"
qs_list="index.php?m=domain_hub&endpoint=subdomains&action=list"

probe() {
  local label=$1 k=$2 s=$3 url=$4
  local out
  out=$(curl -sk --max-time 12 -H "X-API-Key: $k" -H "X-API-Secret: $s" "$url" | head -c 160)
  echo "$label => $out"
}

echo "--- 组2 反序（cfsd 当 Key）各种 endpoint 写法 ---"
probe "E1 m=domain_hub" $G2K1 $G2S1 "$B/index.php?m=domain_hub&endpoint=subdomains&action=list"
probe "E2 根index.php"  $G2K1 $G2S1 "$B/index.php?endpoint=subdomains&action=list&m=domain_hub"
probe "E3 无m"         $G2K1 $G2S1 "$B?m=domain_hub&endpoint=subdomains&action=list"
echo "--- 组2 正序（hex 当 Key） ---"
probe "G2pos" $G2S1 $G2K1 "$B/index.php?m=domain_hub&endpoint=subdomains&action=list"
echo "--- 组3 反序 ---"
probe "G3rev" cfsd_73d670065bc23c1ad0e5e8bb0c19dd16 de244c77f0bee21e19dc8f0eec22e6dc51777e108164f0f49026d43b83bd73c6 "$B/index.php?m=domain_hub&endpoint=subdomains&action=list"
echo "--- 组1 反序 ---"
probe "G1rev" cfsd_f04f001721ca9a166e76de31dcf0bc29 73d8f76002448cbc4e58cdfb7a5cfca43ddf3d096ff179469d9c5d21a43259af "$B/index.php?m=domain_hub&endpoint=subdomains&action=list"
echo "--- 响应头（看错误页类型）---"
curl -skI --max-time 12 -H "X-API-Key: $G2K1" -H "X-API-Secret: $G2S1" "$B/index.php?m=domain_hub&endpoint=subdomains&action=list" | head -8
