# ==========================================================================
# AI Trading Desk — 零构建 Docker 镜像
# 纯内置模块，无需 npm install；只读源码 + 运行 node 服务。
# ==========================================================================
FROM node:20-alpine

WORKDIR /app

# 复制全部源码（含 universe.json；data.live.json 运行时生成，已被 .gitignore 忽略）
COPY . .

# 平台会自动注入 PORT；此处仅作兜底默认值
ENV PORT=8080

# 容器时区固定为北京时间。
# 否则云平台默认 TZ=UTC，任何依赖本地时间的判断（交易时段、时段标签、定时刷新）
# 都会比北京时间错 8 小时，导致自动刷新在错误的时刻触发。
# 业务代码本身已用 server/lib/clock.js 显式按 UTC+8 计算（第二层保险），
# 这里设置时区同时让 node 的日志时间也变成北京时间。
ENV TZ=Asia/Shanghai
RUN apk add --no-cache tzdata

EXPOSE 8080

CMD ["node", "server/server.js"]
