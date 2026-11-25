# 单阶段：构建前端 + 安装服务端依赖
FROM node:20-slim AS build
WORKDIR /build
COPY client /build/client
RUN cd client && npm install --no-audit --no-fund && npm run build
COPY server /build/server
RUN cd server && npm install --no-audit --no-fund --omit=dev

# 运行
FROM node:20-slim
WORKDIR /app
COPY --from=build /build/server /app/server
COPY --from=build /build/client/dist /app/client/dist
ENV NODE_ENV=production
RUN mkdir -p /storage /app/data
EXPOSE 8000
VOLUME ["/storage", "/app/data"]
CMD ["node", "/app/server/src/index.js"]
