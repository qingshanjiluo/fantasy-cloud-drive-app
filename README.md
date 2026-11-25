# 幻想云盘（Fantasy Cloud Drive）

私有制个人云盘：长存区 + 短存区（1h/1d/7d/30d，惰性删除 + Cron 物理清理），深色极简工业风 UI。

## 本地运行

```bash
# 服务端
cd server
npm install
ADMIN_EMAIL=sifangzhiji@qq.com ADMIN_PASSWORD=Pipi20100817 node src/index.js
# 前端
cd client
npm install
npm run dev   # http://127.0.0.1:5173，代理 /api → :8000
```

## Docker

```bash
docker compose up -d   # 端口 8000
```

## 部署

`gh repo create qingshanjiluo/fantasy-cloud-drive --private`
然后推送并触发 `.github/workflows/deploy.yml`（GitHub Secrets 需配置：
`GHCR_USERNAME` / `GHCR_PASSWORD` / `DEPLOY_HOST` / `DEPLOY_USER` /
`DEPLOY_SSH_KEY` / `DEPLOY_SSH_PORT` / `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `JWT_SECRET`）。

## 安全红线

所有敏感值只通过 `process.env` 注入，代码与仓库内零硬编码。
