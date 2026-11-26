#!/usr/bin/env bash
D="http://zzhx.cc.cd"
echo "=== login raw (domain) ==="
curl -s -i --max-time 20 "$D/api/auth/login" -X POST -H 'Content-Type: application/json' \
  -d '{"email":"sifangzhiji@qq.com","password":"Pipi20100817"}' | head -20
echo
echo "=== login raw (127.0.0.1:8000 直连对照) ==="
curl -s -i --max-time 20 "http://127.0.0.1:8000/api/auth/login" -X POST -H 'Content-Type: application/json' \
  -d '{"email":"sifangzhiji@qq.com","password":"Pipi20100817"}' | head -14
