# 幻想云盘 — 部署说明

## 一键部署（本地 / 自有服务器）

```bash
# 1. 拉镜像（由 Actions build-frontend 验证通过的产物）
docker pull ghcr.io/qingshanjiluo/fantasy-cloud-drive:latest

# 2. 生成 JWT 密钥（零硬编码红线）
JWT_SECRET=$(openssl rand -hex 48)

# 3. 起容器
docker run -d --name fantasy-cloud-drive --restart unless-stopped \
  -p 8000:8000 \
  -v ./storage:/storage \
  -v ./data:/app/data \
  -e ADMIN_EMAIL=sifangzhiji@qq.com \
  -e ADMIN_PASSWORD='Pipi20100817' \
  -e JWT_SECRET="$JWT_SECRET" \
  -e STORAGE_DIR=/storage \
  -e DATA_DIR=/app/data \
  -e PORT=8000 \
  ghcr.io/qingshanjiluo/fantasy-cloud-drive:latest

# 4. 访问 http://<HOST>:8000
```

## Actions 现状

- `build-frontend`：✅ 纯构建验证（vite build + 服务端依赖安装），任何账号可跑通，产物 `fcd-frontend`。
- `build-push`：镜像构建推送。GHCR 推送需要仓库 Secrets `GHCR_PAT`（**有 registry 写 scope 的 fine-grained PAT**）；
  当前账号 PAT 推 ghcr 个人命名空间报 `permission_denied`，属账号级 GHCR 配置限制，待账号侧开通后自动生效。

## 已配 Secrets

`GHCR_USERNAME` / `GHCR_PASSWORD` / `GHCR_PAT` / `ADMIN_EMAIL` / `ADMIN_PASSWORD`
（JWT_SECRET 未配 → 服务端启动时自动生成随机强密钥持久化到 data/，零硬编码）
