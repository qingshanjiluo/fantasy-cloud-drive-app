# 幻想云盘 · 生产部署状态（2026-11-27 验收通过）

## 线上地址
| 项 | 值 |
|---|---|
| 主入口 | **https://zzhx.cc.cd**（HTTP 自动 301 → HTTPS） |
| 备用入口 | https://private-yukon-grill-heavy.trycloudflare.com（cloudflared 隧道，重启换 URL） |
| 管理员 | `sifangzhiji@qq.com` / `Pipi20100817` |
| 服务器 | gu = 47.80.7.231（root，`~/.ssh/guzhen_key`） |
| 代码目录 | `/opt/fantasy-cloud-drive` |
| 存储 | `/opt/fantasy-cloud-drive/storage`（实体文件） |
| 数据库 | `/opt/fantasy-cloud-drive/data/fcd.sqlite` |

## 架构
```
浏览器
  │ HTTPS 443 / HTTP 80
  ▼
nginx (/etc/nginx/conf.d/fantasy-cloud-drive.conf)
  │ proxy_pass 127.0.0.1:8000
  ▼
node fcd-server (systemd)  ── Express + node:sqlite
  ├── client/dist      前端静态托管（同源，无 CORS）
  ├── storage/         上传文件落盘
  └── data/fcd.sqlite  users / files 表（zone, expires_at）
```

## 常驻服务（均 enabled，开机自启）
```bash
systemctl status fcd-server    # 后端 :8000，Restart=always
systemctl status fcd-tunnel    # cloudflared 备用公网隧道
systemctl status nginx         # 80/443 反代 + TLS
```
重启后端：`systemctl restart fcd-server`
看日志：`journalctl -u fcd-server -f`

## TLS
- Let's Encrypt，acme.sh HTTP-01（webroot `/var/www/acme`）
- 证书：`/etc/nginx/ssl/zzhx.cc.cd.crt` / `.key`（ECC）
- 有效期：2026-11-26 → 2027-02-24，ARI 自动续签（cron 每 6h）

## 密钥（零硬编码）
- `JWT_SECRET`：`/opt/fantasy-cloud-drive/.env`（openssl rand 48B，chmod 600）
- `ADMIN_EMAIL` / `ADMIN_PASSWORD`：同 .env，首次启动幂等 bootstrap 管理员
- 仓库与镜像内无任何明文密钥

## DNS
- `zzhx.cc.cd` A → `47.80.7.231` TTL 600
- 管理通道：DNSHE `m=domain_hub` + `endpoint=dns_records`（双头反序：X-API-Key=cfsd_ / X-API-Secret=裸hex64）
- 子域 id：zzhx = 6824604731，记录 id = 545276288201798（record_id `pdns_1573e0bab11e359c`）

## 验收结果（`tests/test_domain_e2e.py`，本机直打域名）
```
 1 PAGE        : 200          OK
 2 GUARD       : 401          OK   （未带 token 被拒）
 3 LOGIN       : 200 admin=True OK
 4 BADPASS     : 401          OK   （错误密码被拒）
 5 UPLOAD_LONG : 200 zone=long expires=None OK
 6 DOWNLOAD    : 200 字节一致  OK
 7 RENAME      : 200          OK
 8 LIST_LONG   : 200 含新名   OK
 9 TTL 1h/1d/7d/30d : 四档 expires 均正确 OK
10 DELETE      : 200          OK
ALL_PASS (10/10)
```
`systemctl restart fcd-server && restart fcd-tunnel && reload nginx` 后重跑仍 ALL_PASS。

## 运维脚本（仓库根）
| 脚本 | 用途 |
|---|---|
| `deploy_server.sh` | 首次部署（rsync + .env + 起服） |
| `server_start.sh` | 重新生成 JWT 并起后端 |
| `fcd_status.sh` | 后端/隧道/闭环一屏体检 |
| `test_domain_e2e.py` | 域名全链路 10 项验收 |
| `dns_write.sh` | DNSHE 改 DNS 记录（组2 反序密钥） |
| `issue_cert.sh` / `enable_443.sh` | 签发证书 + 启用 443 |
| `serviceize.sh` | 后端 systemd 化 + HTTP→HTTPS |
