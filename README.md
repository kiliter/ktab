# ktab — Local-First 个人云端新标签页

`ktab` 是一个面向个人与极客用户的 **Local-First（本地优先）** 极简光学玻璃风格新标签页系统，采用 **Monorepo + 单容器 PocketBase + 极薄 Chrome MV3 扩展 + 可选 Cloudflare Worker** 架构：

- **0ms 秒开**：数据优先读写本地 IndexedDB（配合 `localStorage` 首屏快照与扩展端 64px 模糊缩略图防白屏），断网照常编辑，恢复在线后通过 LWW + Tombstone 机制增量合并。
- **跨设备毫秒级同步**：基于 PocketBase SSE（`/api/realtime`）实时推送，并内置同机多标签 `BroadcastChannel('ktab-sync')` 瞬时同步。
- **单容器轻量后端**：仅运行一个 PocketBase Docker 容器（**不内置 Caddy**），由宿主机 **Lucky** 统一接管反向代理、域名路由与 HTTPS SSL 证书。
- **现代无密码安全认证**：原生支持 **WebAuthn Passkey**（兼容 Bitwarden Chrome 扩展、macOS Touch ID、iOS Face ID、Windows Hello、YubiKey）与 **TOTP 6 位身份验证器**（RFC 6238 HMAC-SHA1，不依赖 Email OTP）。
- **4 级图标抓取瀑布流**：L1 本地离线品牌库（0ms） → L2 扩展 `/_favicon/` 与内网抓包 → L3 PocketBase 服务端 `/api/ktab/fetch-meta`（含 SSRF 防护与可选 Cloudflare Worker 海外兜底） → L4 确定性首字徽章 / `Ctrl+V` 贴图。

---

## 目录结构

```text
ktab/
├── AGENTS.md            # AI Agent 协作总纲、全局 10 条铁律与 .wiki 强制维护契约
├── Dockerfile           # 生产级多阶段一体化单容器镜像（内置 /pb/defaults 与 /pb/entrypoint.sh 进程守护器）
├── docker-compose.yml   # 生产级单目录挂载（pb_data）一键部署编排
├── .wiki/               # 工程知识库（架构、UI/性能预算、服务端规范、扩展桥接、踩坑红线、ADR、迭代台账）
├── skills/
│   └── ktab-agent/      # 纯 curl 调用 /api/ktab/agent/{workspace,apply} 的本地 AI Agent 编排 SKILL.md
├── packages/
│   ├── shared/          # @ktab/shared：跨端 Schema、15位 PB ID 生成、Fractional 排序、LWW+Tombstone 合并、Bridge 协议、URL 工具
│   ├── web/             # @ktab/web：Local-First React + Tailwind v4 PWA 前端（含在线更新设置与静态缓存刷新检测）
│   ├── extension/       # @ktab/extension：极薄 Chrome MV3 扩展壳（0ms 防白屏 + iframe + 右键/Popup 一键收藏）
│   ├── server/          # 单容器 PocketBase（entrypoint.sh 守护器、自动建表迁移、模块化 JSVM Hooks）
│   └── cf-worker/       # 可选：Cloudflare Worker 海外站点标题/图标 L3 兜底服务（逐跳 manual 重定向 SSRF 防护）
├── scripts/
│   ├── sync-brand-icons.mjs   # 离线品牌图标库索引生成脚本（brand-index.json）
│   ├── write-version-json.mjs # 生成统一版本元数据 version.json
│   └── pack-ota-release.mjs   # 打包单包原子 OTA 在线更新归档（ktab-ota-v*.tar.gz + .sha256）
└── .github/workflows/
    ├── release.yml      # v* 标签自动发布多架构 GHCR Docker 镜像 + ktab-ota-v*.tar.gz 在线热更新包
    ├── deploy-web.yml   # main 分支推送自动构建并 rsync 至 pb_public（纯前端更新零容器重启）
    └── release-ext.yml  # ext-v* 标签自动打包并发布 Chrome 扩展 GitHub Release
```

---

## 工程知识库与 AI 协作规范（`.wiki/` & `AGENTS.md`）

为沉淀 `ktab` 全套架构设计、性能预算与历史踩坑经验并保证后续迭代不回退，仓库内置了持续演进的工程文档体系。**无论开发者还是 AI Agent，在进行功能迭代、样式调整或 Bug 修复前，均应先查阅以下入口**：

- **[`AGENTS.md`](./AGENTS.md)**：AI Agent 协作总纲、全局 10 条不可突破铁律（端口 `5178`、光学玻璃视觉基线、单容器 PB + Lucky、无下拉框 Passkey + 纯 TOTP、性能红线等）以及 `.wiki/` 强制维护闭环与交付自检清单。
- **[`.wiki/README.md`](./.wiki/README.md)**：工程知识库总导航与按任务类型的必读路由表，涵盖：
  - [总体架构与 Local-First 同步](./.wiki/01-architecture-and-sync.md)
  - [前端视觉交互、解耦结构与性能预算](./.wiki/02-ui-ux-and-performance.md)
  - [服务端 PocketBase、安全认证与生产部署规范](./.wiki/03-server-auth-and-deploy.md)
  - [Chrome MV3 极薄扩展与双向桥接规范](./.wiki/04-extension-and-bridge.md)
  - [历史踩坑实录与绝对禁止反模式红线库](./.wiki/05-pitfalls-and-anti-patterns.md)
  - [架构与交互决策档案（ADR）](./.wiki/06-adr-decisions.md)
  - [功能迭代与演进台账](./.wiki/07-iteration-log.md)

---

## 1. 本地开发

### 环境要求

- **Node.js** `>= 20`（推荐 Node 22）
- **pnpm** `>= 9`
- **Docker & Docker Compose**（用于本地或服务端启动 PocketBase）

### 安装依赖与启动

```bash
# 1. 安装 Monorepo 依赖
pnpm install

# 2. 运行 @ktab/shared 核心同步与 ID 单元测试
pnpm test

# 3. 启动 Web PWA 本地开发服务（默认 http://localhost:5178）
pnpm dev:web

# 4. 构建全部产物（shared + web + extension）
pnpm build

# 5. 更新离线品牌图标索引（新增图标放入 packages/web/public/brand-icons/ 后执行）
node scripts/sync-brand-icons.mjs
```

> **提示**：前端具备完整的 Local-First 离线降级能力。未启动后端时，直接在登录页或本地模式即可完整体验所有书签分组、多环境悬浮启动器、壁纸过渡动画与本地 IndexedDB 持久化。

---

## 2. 生产部署：Docker 单容器 PocketBase

服务端仅包含 **单个 PocketBase 容器**，默认仅监听宿主机回环地址 `127.0.0.1:8090`，不暴露公网明文端口，也不内置 Caddy，与宿主机已有的 **Lucky** 完美配合。

### 步骤一：准备目录与环境变量

将 `packages/server/` 目录部署到服务器（例如 `/opt/ktab`）：

```bash
cd /opt/ktab
cp .env.example .env
```

编辑 `.env`，重点修改以下字段：

```env
TZ=Asia/Shanghai
PB_PORT=8090

# 对外访问地址（可选；默认留空自动适配当前访问地址）
KTAB_APP_URL=

# WebAuthn Passkey 配置（默认留空自动适配模式：自动识别本机 localhost 与 Lucky 反代 HTTPS 域名，换域名免改配置；注意浏览器不支持 127.0.0.1 等纯 IP）
KTAB_RP_ID=
KTAB_RP_NAME=ktab
KTAB_RP_ORIGINS=

# 使用 `openssl rand -hex 32` 生成的高熵随机密钥
KTAB_CHALLENGE_SECRET=请替换为64位随机十六进制字符串

# 可选：海外站点图标/标题抓取兜底 Worker（不需要可留空）
KTAB_CF_WORKER_URL=
KTAB_CF_WORKER_SECRET=
```

### 步骤二：一键启动容器与网页端在线热更新

镜像已内置完整前端静态资源与 `/pb/entrypoint.sh` 容器内进程守护器，生产环境**只需挂载 `pb_data` 一个持久化目录**（且**无需挂载 `/var/run/docker.sock`**）：

```bash
# 直接拉取预构建镜像（ghcr.io/kiliter/ktab:latest）或本地多阶段构建启动
docker compose up -d --build

# 查看守护进程与自动迁移日志
docker compose logs -f ktab
```

后续升级只需使用管理员账号打开网页右上角 **「设置 → 系统更新」**：
- 支持在界面配置 **`GITHUB_PROXY`** 国内下载加速前缀（如 `https://ghfast.top`）、可选 `GITHUB_TOKEN` 与稳定版/预览版通道；
- 点击 **「立即在线更新」** 后，后端将自动校验 `.sha256` 签名、创建升级前 SQLite 快照备份，并由容器内守护进程在 1~3 秒内原地热切换（8 秒健康自检不过自动回滚上一版本）；其他已打开的浏览器标签页也会自动检测到静态资源更新并弹出 **「立即刷新」** 按钮。

首次启动时，PocketBase 会自动执行 `pb_migrations/1700000001_init_ktab.js`，自动创建以下 6 张严格按用户隔离（`@request.auth.id != "" && user = @request.auth.id`）的数据集合：

| 集合名 | 用途 | 关键约束 / 索引 |
| --- | --- | --- |
| `groups` | 书签分组与 Tab 专属壁纸 | `(user, updated_at_ms)`、`(user, sort_order)` |
| `bookmarks` | 书签节点、多环境 JSON 与图标 | `(user, updated_at_ms)`、`(user, group_id, sort_order)` |
| `wallpapers` | 自定义壁纸原图/缩略图与明暗色感 | `(user, updated_at_ms)` |
| `user_settings` | 外观配置与自定义搜索引擎 | `UNIQUE (user)` |
| `passkeys` | WebAuthn Passkey 公钥、计数器与 AAGUID | `UNIQUE (credential_id)` |
| `totp_secrets` | TOTP Base32 密钥（`secret` 字段 API 隐藏） | `UNIQUE (user)` |

首次初始化超级管理员后，可访问 `https://tab.yourdomain.com/_/` 进入 PocketBase 管理后台创建个人普通用户账号（`users` 集合）。

---

## 3. Lucky 反向代理与 SSE 实时推送透传配置

因为 `ktab` 使用 PocketBase 的 **SSE（Server-Sent Events）** 接口 `/api/realtime` 实现跨设备毫秒级增量同步，在 **Lucky** 中配置反向代理时，请按以下要点设置：

1. **监听与 TLS**：
   - 在 Lucky 的 **Web 服务** 中新建或复用 443 HTTPS 监听规则，绑定你的域名（如 `tab.yourdomain.com`）与自动续签 SSL 证书。
2. **反代目标地址**：
   - 后端类型选择 `反向代理`，目标地址填写：`http://127.0.0.1:8090`（若 Lucky 运行在独立 Docker bridge 网络中，请填写宿主机网桥 IP，并将 `docker-compose.yml` 映射调整为对应内网 IP）。
3. **关键：SSE 实时流透传（关闭响应缓冲）**：
   - 在该子规则的自定义请求头 / 高级选项中：
     - 确保开启 **WebSocket / 长连接透传**；
     - 关闭代理缓冲（若使用自定义 Nginx/反代头，确保 `X-Accel-Buffering: no` / 禁用响应缓存，超时时间调大至 `3600s` 以上），避免 `/api/realtime` SSE 连接被缓冲或 60 秒强制断开。
   - 请求头透传 `Host`、`X-Real-IP`、`X-Forwarded-For`、`X-Forwarded-Proto`（Lucky 默认已勾选）。
4. **验证**：
   - 打开 `https://tab.yourdomain.com/api/health` 返回 `{"code":200,"message":"API is healthy.","data":{}}` 即表示反代正常；
   - 登录后在浏览器 DevTools Network 面板确认 `/api/realtime` 保持 `EventStream` 连接即可实现毫秒级同步。

> **说明**：静态资产强缓存（`/assets/*` 与 `/brand-icons/*` 设置 `max-age=31536000, immutable`）、入口零缓存（`/`、`/index.html`、`/sw.js` 设置 `no-cache`）以及允许 Chrome 扩展嵌入的 `Content-Security-Policy: frame-ancestors 'self' chrome-extension://*` 均已由 `pb_hooks/main.pb.js` 自动注入，无需在 Lucky 中重复手写。

---

## 4. Passkey、Bitwarden 与 TOTP 安全认证说明

- **Passkey 全提供方原生兼容**：
  - 服务端 `/api/ktab/auth/passkey/options` 与前端 `navigator.credentials.create` **刻意省略 `authenticatorAttachment` 字段**（仅设置 `residentKey: "preferred"`、`userVerification: "preferred"`）。
  - 因此无论你是使用 **Bitwarden Chrome 扩展**、1Password、macOS Touch ID、iOS Face ID、Windows Hello 还是 YubiKey 硬件密钥，浏览器都会自动唤起对应密码库或系统生物认证，无需手动选择设备类型。
  - 服务端内置常见认证器 **AAGUID 映射表**（覆盖 Bitwarden `d548826e-79b4-db40-a3d8-11116f7e8349`、iCloud Keychain、Google Password Manager、1Password、Windows Hello、YubiKey 等），绑定后自动显示人类可读的提供方名称。
  - 极薄扩展的 `newtab.html` 已在 `<iframe>` 上声明 `allow="publickey-credentials-get *; publickey-credentials-create *; clipboard-read; clipboard-write"`，确保在新标签页中也可直接触发 Passkey 与 Bitwarden。
- **TOTP 6 位动态口令（无 Email OTP）**：
  - 采用纯 RFC 6238 HMAC-SHA1（30 秒步长，±1 步长容差），支持 Bitwarden Authenticator、1Password、Google Authenticator、Apple 密码等任意标准验证器。
  - 系统**不包含 Email OTP**，不依赖发信服务器（SMTP），极简自托管零运维负担。

---

## 5. Chrome / Edge 浏览器扩展一键本服下载与安装

扩展包（`ktab-extension.zip`，约 39 KB）已直接内置打包进服务端镜像与 OTA 热更新包中，**100% 走你自己的服务器同源直下，无需访问 GitHub**：

1. **从自有服务器下载并解压**：
   - 在普通网页打开你部署的 `ktab` 地址，点击右上角顶栏的 **「扩展」** 按钮（或进入 **「设置 → 常规与交互 → 下载与安装引导」**），点击 **「下载扩展 ZIP」**。
   - 将下载的 `ktab-extension.zip` 解压到一个**长期保留的固定目录**（如 `~/Documents/ktab-extension` 或 `D:\Apps\ktab-extension`，确认目录内直接包含 `manifest.json`）。
2. **通过开发者模式加载**：
   - 在弹窗中一键复制 `chrome://extensions/`（或 `edge://extensions/`），粘贴到新标签页地址栏打开，开启右上角 **「开发者模式」**。
   - 点击左上角 **「加载已解压的扩展程序」**，选择刚才解压的文件夹即可。
3. **首次连接与零二次登录（后续升级免重装）**：
   - 按 `⌘T` / `Ctrl+T` 新建标签页，粘贴你的 `ktab` 服务地址并保存；当前登录态、空间分组、壁纸 0ms 防白屏缓存与右上角一键收藏将自动双向同步。
   - 由于界面与业务全部运行在服务端 Web PWA 中，**后续服务端通过在线热更新升级后新标签页自动生效，无需重复重装扩展**。

---

## 6. GitHub Actions 自动化发版与部署

仓库内置两条工作流（浏览器扩展已随主镜像与 OTA 包内置同源分发，无需单独维护扩展发版流水线）：

### 6.1 多架构 Docker 镜像与 OTA 在线热更新发版（`.github/workflows/release.yml`）

- 触发条件：推送 `v*` SemVer 标签（如 `git tag v1.2.10 && git push origin v1.2.10`），或手动 `workflow_dispatch`。
- 自动执行全仓单测、构建全包（内置 `ktab-extension.zip`）、生成 `ktab-ota-v*.tar.gz` + `.sha256` 发布 GitHub Release，并构建推送 `linux/amd64` + `linux/arm64` 多架构 GHCR 镜像。

### 6.2 可选 SSH 增量部署（`.github/workflows/deploy-web.yml`）

- 触发条件：推送到 `main` 分支，或手动 `workflow_dispatch`（未配置 SSH Secrets 时仅执行全仓单测与构建 CI 校验，自动跳过 SSH 步骤）。
- **零容器重启优化**：配置以下 Secrets 后，纯前端改动仅通过 `rsync --delete` 增量同步 `packages/web/dist/` 到服务端 `pb_public/`，仅在 `pb_hooks/` 或 `pb_migrations/` 变更时重启容器：

| Secret 名称 | 说明 | 示例 |
| --- | --- | --- |
| `DEPLOY_HOST` | 服务器公网 IP 或域名 | `1.2.3.4` |
| `DEPLOY_PORT` | SSH 端口（留空默认 `22`） | `22` |
| `DEPLOY_USER` | SSH 登录用户名 | `root` 或 `deploy` |
| `DEPLOY_SSH_KEY` | 用于免密登录服务器的 SSH 私钥 | `-----BEGIN OPENSSH PRIVATE KEY-----...` |
| `DEPLOY_PATH` | 服务器上 PocketBase 部署根目录 | `/opt/ktab` |

---

## 7. 可选：Cloudflare Worker 海外元数据/图标兜底

若服务器位于国内网络环境，抓取部分海外站点（如 GitHub / Figma / Linear 等）的页面标题或 Favicon 时可能直连超时。可按需部署 `packages/cf-worker` 作为 L3 兜底节点：

```bash
cd packages/cf-worker

# 1. 登录 Cloudflare（首次）
npx wrangler login

# 2. 设置共享鉴权密钥（与服务端 .env 中的 KTAB_CF_WORKER_SECRET 保持一致）
npx wrangler secret put KTAB_CF_WORKER_SECRET

# 3. 部署 Worker
npx wrangler deploy
```

部署完成后，将控制台输出的 Worker URL（如 `https://ktab-meta-worker.<你的子域>.workers.dev`）与相同密钥填入服务端 `.env`：

```env
KTAB_CF_WORKER_URL=https://ktab-meta-worker.your-subdomain.workers.dev
KTAB_CF_WORKER_SECRET=你刚才设置的共享密钥
```

执行 `docker compose up -d` 生效。之后当 PocketBase 直连目标站点超时或返回非 2xx/3xx 时，会自动携带 `X-Ktab-Secret` 请求 Cloudflare Worker 完成标题与高分图标抓取。
