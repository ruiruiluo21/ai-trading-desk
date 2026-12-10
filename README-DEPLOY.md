# AI Trading Desk · 云端部署手册

把 A股 AI 交易工作台部署到云端后，**手机随时随地都能直接打开**，真实行情由云端服务定时自动刷新，不再依赖你电脑常开。

---

## 一、部署后是什么体验

- 云端跑一个常驻 Node 服务（零 npm 依赖，纯内置模块），它去腾讯/东财拉真实行情。
- 服务内置调度器：**每 3 分钟刷新一次，交易时段（9:15–11:30、13:00–15:00）更频**，并写入 `data.live.json` 快照。
- 手机浏览器打开 `https://你的域名` → 页面即拉 `/api/state` 拿到最新快照；iOS/Android 均可「添加到主屏幕」当成原生 APP。
- 你电脑上那个 WorkBuddy 定时任务（curl /api/refresh）**不再需要**——云端自己会刷。

> 免费套餐（fly / Render）闲置会休眠：唤醒后首次访问会现场重建快照，约 2–5 秒，属正常。

---

## 二、选哪个平台

| 方案 | 是否需要信用卡 | 节点 | 腾讯行情稳定性 | 推荐度 |
|------|---------------|------|---------------|--------|
| **fly.io（香港 hkg）** | 需要（免费额度内不扣费） | 香港，离大陆最近 | ★★★ 最稳 | ⭐ 首选 |
| **Render（美西）** | 免信用卡 | 美国 Oregon | ★★ 偶有限速 | 新手最省事 |
| **腾讯云轻量（HK/上海）** | 付费 ¥60/年上下 | 国内/香港 | ★★★ 最稳 + 24h 常驻 | 重度用户 |

> 结论：想数据最稳、零运维 → **fly.io 香港**；想立刻免卡试水 → **Render**；把它当长期工具 → 买台**腾讯云轻量**。

---

## 三、前置准备（两种方案通用）

1. 安装 [Git](https://git-scm.com/)。
2. 在 [GitHub](https://github.com/) 新建一个**私有**仓库（行情数据仅自己看，建议私有）。
3. 把本目录（含 `server/`、`tools/`、`index.html`、`Dockerfile`、`fly.toml`/`render.yaml` 等）推上去：

```bash
cd ai-trading-desk
git init
git add .
git commit -m "init ai-trading-desk"
git branch -M main
git remote add origin https://github.com/你的名/你的仓库.git
git push -u origin main
```

> `data.live.json` 已写入 `.gitignore`，不会泄露本地快照；`universe.json` 需提交（代码宇宙）。

---

## 四、Track A：fly.io（香港，推荐）

```bash
# 1. 安装 flyctl：https://fly.io/docs/getting-started/installing/
# 2. 登录
fly auth login

# 3. 在本目录直接部署（会自动读取 fly.toml，香港节点）
fly deploy

# 4. 部署完会给你一个 https 域名，例如：
#    https://ai-trading-desk.fly.dev
```

- 免费额度：3 台 shared-cpu 机器 + 3GB/月流量；`min_machines_running = 0` 闲置自动休眠省钱。
- 后续改代码：`git commit` → `git push` → `fly deploy` 即可。
- 健康检查：`fly status`；看日志：`fly logs`。

---

## 五、Track B：Render（免信用卡）

1. 登录 [render.com](https://render.com/)（可用 GitHub 直接登录）。
2. **New → Web Service → 关联你的 GitHub 仓库**。
3. Render 自动识别 `render.yaml`，Runtime 选 **Docker**，计划选 **Free**。
4. 点 **Create Web Service**，等几分钟构建完成。
5. 完成后分配 `https://ai-trading-desk.onrender.com` 之类域名。

- Render 会自动注入 `PORT` 环境变量，**不要**在 `render.yaml` 里硬编码 PORT。
- 免费版闲置约 15 分钟会休眠，访问即唤醒（首次约 30s 冷启动）。
- 更新代码：push 到 GitHub 后 Render 自动重新部署。

---

## 六、进阶：腾讯云轻量应用服务器（最稳、付费）

适合当成长期工具、要求 24h 常驻 + 国内最低延迟：

1. 腾讯云控制台 → 轻量应用服务器 → 选 **香港 / 上海** 地域（系统镜像选 Docker 或纯 Linux）。
2. 装 Docker：`curl -fsSL https://get.daocloud.io/docker | sh`（或官方脚本）。
3. 拉代码 + 构建运行（容器内端口 8080，映射 80/443；域名解析 + 免费 HTTPS 证书自配）：
   ```bash
   git clone 你的仓库 ai-trading-desk && cd ai-trading-desk
   docker build -t desk .
   docker run -d --name desk -p 8080:8080 desk
   ```
4. 也可直接用 `node server/server.js`（需装 Node ≥18），配合 `pm2` 守护进程。

---

## 七、手机端「安装成 APP」

部署拿到 **https** 域名后：

- **iPhone（Safari）**：打开域名 → 底部「分享」→「添加到主屏幕」→ 桌面出现图标，点开即全屏 APP（已配 PNG 主屏图标 `apple-touch-icon.png`）。
- **Android（Chrome）**：打开域名 → 地址栏右侧「安装」/ 菜单「安装应用」→ 自动生成桌面图标（manifest 已配 `icon-512.png`，支持 maskable）。
- 之后每天打开就是最新真实行情，无需电脑。

---

## 八、环境变量

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `PORT` | `8080` | 服务监听端口；云平台自动注入，无需手设 |
| `LIVE_PATH` | `server/../data.live.json` | 快照落盘路径；容器/临时文件系统下可改到可写目录（如 `/data/data.live.json`） |

---

## 九、中国大陆注意事项

1. **字体**：`index.html` 引用了 Google Fonts，大陆可能加载慢/被墙。已用 `display=swap` + CSS 系统字体兜底（PingFang SC / 微软雅黑），**不会卡白屏**，只是中文走系统字体，观感差异极小。
2. **行情接口**：服务端拉 `qt.gtimg.cn`（腾讯）。从**香港/国内**节点最稳；从**美西**节点偶发限速（页面会回退到上次快照或现场重建）。优先选 fly.io 香港或腾讯云。
3. **HTTPS 是 PWA 安装前提**：iOS「添加到主屏幕」在 http 下也能全屏，但 Android 原生安装必须 https——云端域名自带 https，已满足。

---

## 十、本地调试

```bash
# 本地起服务（默认 8080，或自定义端口）
PORT=8090 node server/server.js
# 浏览器开 http://localhost:8090 ；探活：http://localhost:8090/api/health
# 重新抓取行情：curl http://localhost:8090/api/refresh
```

> 本地调试时如需重新生成图标：`npm run icons`（即 `node tools/make-icon.js`）。
