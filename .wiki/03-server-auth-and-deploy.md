# 03 · 服务端架构、安全认证与生产部署规范

> 返回导航：[`.wiki/README.md`](./README.md) ｜ 关联文档：[总体架构与同步](./01-architecture-and-sync.md) · [Chrome 扩展与桥接](./04-extension-and-bridge.md) · [踩坑红线库](./05-pitfalls-and-anti-patterns.md) · [ADR 决策档案](./06-adr-decisions.md) · [`AGENTS.md`](../AGENTS.md)

本文档定义 `ktab` 服务端（`packages/server/`）、海外抓取兜底 Worker（`packages/cf-worker/`）、离线品牌图标索引脚本（`scripts/sync-brand-icons.mjs`）以及 GitHub Actions CI/CD（`.github/workflows/`）的权威技术规范与安全基线。

---

## 一、单容器 PocketBase Docker 编排规范

`ktab` 后端采用**单容器 PocketBase `v0.25.9`** 架构，**严禁在容器编排中内置 Caddy 或 Nginx**——HTTPS SSL 证书签发、域名路由与反向代理统一由宿主机已有的 **Lucky** 接管。

### 1.1 一体化多阶段镜像、容器内守护进程与单卷持久化要点

- **生产一体化镜像定义**（根 [`Dockerfile`](../Dockerfile) 与 [`packages/server/Dockerfile`](../packages/server/Dockerfile)）：
  - 根 `Dockerfile` 采用三阶段构建（`node:22-alpine` 构建 `@ktab/shared` + `@ktab/web` 与 `version.json` → `alpine:3.21` 按 `TARGETARCH` 下载官方静态 `pocketbase v0.25.9`（支持 `amd64` / `arm64` / `armv7`） → `alpine:3.21` 极简运行时）。
  - 镜像将黄金基线产物固化在 `/pb/defaults/{pb_public,pb_hooks,pb_migrations,version.json}`，并由 [`packages/server/entrypoint.sh`](../packages/server/entrypoint.sh) 作为容器 PID 1 轻量进程守护器托管 PocketBase 子进程（**彻底免去高危 `/var/run/docker.sock` 挂载**）：
    - 启动时自动比对「镜像基线版本 `/pb/defaults/version.json`」与「持久化热更版本 `/pb/pb_data/ota/state.json`」，若用户手动 `docker compose pull` 了更高版本镜像则自动采用镜像新版本（防旧 OTA 降级），否则继续加载持久化 OTA 版本（重建容器绝不丢失在线升级）；
    - 接收 Web 设置面板写入的 `/pb/pb_data/ota/pending.json` 指令原地热重启 PocketBase，并在 8 秒内探测 `http://127.0.0.1:8090/api/health`；若新版本启动崩溃或自检未通过，立即自动回滚至上一可用版本并在 `state.json` 中记录回滚告警。
- **容器编排**（根 [`docker-compose.yml`](../docker-compose.yml) 与 [`packages/server/docker-compose.yml`](../packages/server/docker-compose.yml)）：
  - 默认镜像地址：`ghcr.io/kiliter/ktab:latest`（同时支持本地 `docker compose up -d --build` 源码直构）。
  - **回环绑定红线**：端口仅映射 `127.0.0.1:${PB_PORT:-8090}:8090`，避免公网裸露明文 HTTP 端口。
  - **单目录持久化挂载**：生产环境仅需挂载 `./pb_data:/pb/pb_data` 一个目录，即可同时持久化 SQLite 主库、壁纸与图标附件、`backups/` 数据库快照以及 `ota/releases/<version>/` 在线热更新版本包。

### 1.2 环境变量配置表

模板见 [`packages/server/.env.example`](../packages/server/.env.example)：

| 变量名 | 默认值 / 示例 | 说明 |
| --- | --- | --- |
| `TZ` | `Asia/Shanghai` | 容器时区 |
| `PB_VERSION` | `0.25.9` | PocketBase 构建版本号 |
| `PB_PORT` | `8090` | 宿主机 `127.0.0.1` 回环监听端口（供 Lucky 反代） |
| `KTAB_APP_URL` | 留空（可选） | 对外访问地址（默认留空自动适配当前浏览器访问域名；也可显式填入 Lucky 反代 HTTPS 地址） |
| `KTAB_RP_ID` | 留空（自动适配） | WebAuthn Relying Party ID（**默认留空**，按请求 `Origin` / `X-Forwarded-Host` 自动签发并锁入 HMAC Challenge，天然兼容本机 `localhost:5178/8090` 与多个 Lucky 反代域名；**严禁填纯 IP**） |
| `KTAB_RP_NAME` | `ktab` | WebAuthn 与 TOTP 显示的发行方名称 |
| `KTAB_RP_ORIGINS` | 留空（自动适配） | 可选 WebAuthn Origin 白名单（**默认留空**，由 HMAC Challenge 精确锁定发起 Origin；仅在需显式限制固定来源列表时填写） |
| `KTAB_CHALLENGE_SECRET` | 64 位随机十六进制 | WebAuthn Challenge HMAC-SHA256 签名密钥（生产必改，可用 `openssl rand -hex 32` 生成） |
| `KTAB_FETCH_TIMEOUT_MS` | `4500` | L3 服务端直连抓取超时毫秒数（内部夹紧至 `2~15s`） |
| `KTAB_CF_WORKER_URL` | 留空（可选） | 海外站点 L3 抓取兜底 Cloudflare Worker URL |
| `KTAB_CF_WORKER_SECRET` | 留空（可选） | 与 CF Worker 共享的 `X-Ktab-Secret` 鉴权密钥 |
| `KTAB_UPDATE_REPO` | `kiliter/ktab` | 在线更新检查的目标 GitHub 仓库（`owner/repo`，可在 Web 设置随时修改） |
| `KTAB_AUTO_CHECK_UPDATE` | `true` | 是否开启每 6 小时后台静默检测新版本并在设置图标展示提醒（绝不阻塞启动） |
| `KTAB_GITHUB_PROXY` | 留空（可选） | 国内网络拉取 GitHub Release 更新包的加速前缀（如 `https://ghfast.top`） |
| `KTAB_GITHUB_TOKEN` | 留空（可选） | 可选 GitHub Token（解除 GitHub REST API 匿名 60 次/小时限流） |

---

## 二、数据库 Schema 与自动迁移规范

迁移入口：[`packages/server/pb_migrations/1700000001_init_ktab.js`](../packages/server/pb_migrations/1700000001_init_ktab.js)。

### 2.1 全局隔离与 PocketBase v0.23+ 硬性约束

1. **统一严格用户隔离规则**：全部 6 张业务集合的 `listRule`、`viewRule`、`createRule`、`updateRule`、`deleteRule` 一律锁定为：
   ```text
   @request.auth.id != "" && user = @request.auth.id
   ```
2. **显式声明 `autodate` 系统字段（PB v0.23+ 必守）**：
   - PocketBase v0.23+（含当前 `v0.25.9`）通过 `new Collection(...)` 建表时**不再自动创建** `created` / `updated` 字段。
   - `ensureCollection()` 已为全部 6 张表统一追加：
     ```js
     { name: "created", type: "autodate", onCreate: true, onUpdate: false },
     { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
     ```
   - 后续新增任何集合迁移都必须包含上述两个 `autodate` 字段，否则 `sort=-created` 或扩展 `sort=sort_order,created` 会直接报 HTTP 400。
3. **软删除过滤语法约束**：
   - PocketBase Filter 语法中**没有 `null` 关键字**，未赋值的数字字段默认为 `0`。
   - 所有客户端/服务端查询未删除记录必须使用 `deleted_at_ms <= 0`（或 `deleted_at_ms = 0`），严禁编写 `deleted_at_ms = null`。
4. **内网 URL 兼容性**：`url` 与 `wallpaper_url` 均采用 `text` 字段而非严格 `url` 字段，确保 `http://192.168.x.x:5000`、`http://nas:8080`、`/wallpapers/...` 等内网或相对路径不会触发校验失败。
5. **扩展 `users` 字段与私有部署注册锁死**：
   - 迁移脚本为内置 `users` 集合补充 `totp_enabled`（布尔，供密码登录判断是否触发 TOTP 二次验证）与 `role`（`admin` / `member`，标记系统管理员角色）。
   - **永久关闭公开自助注册**：`users.createRule = null`（普通 API 禁止自行创建用户，直接返回 HTTP 403）；`users.updateRule` 仅允许用户修改自身非角色字段（禁止自行提权修改 `role`）。
   - 首次部署时系统内用户数为 0，前端自动进入 [`SetupWizardPage.tsx`](../packages/web/src/components/SetupWizardPage.tsx) 调用 `POST /api/ktab/system/setup` 创建首位 `admin`；初始化后该接口永久锁定返回 403，后续仅管理员可通过 `/api/ktab/admin/users` 创建或删除成员账号。

### 2.2 六张核心集合 Schema 汇总

| 集合名 | 核心字段 | 关键索引与安全限制 |
| --- | --- | --- |
| `groups` | `user`(relation→users), `name`(text, max 120), `accent`(text), `wallpaper_url`(text, max 2048), `wallpaper_file`(file, max 15MB), `sort_order`(number), `updated_at_ms`(number), `deleted_at_ms`(number), `created`/`updated`(autodate) | `idx_groups_user_updated (user, updated_at_ms)`<br>`idx_groups_user_sort (user, sort_order)` |
| `bookmarks` | `user`, `group_id`(text, 无强 FK 避免离线乱序同步失败), `title`(max 200), `url`(max 2048), `environments`(json, max 1MB), `icon_type`, `icon_value`(max 262144), `icon_file`(file, max 2MB), `accent_color`, `source_tag`, `subtitle`(max 240), `sort_order`, `updated_at_ms`, `deleted_at_ms`, `created`/`updated` | `idx_bookmarks_user_updated (user, updated_at_ms)`<br>`idx_bookmarks_user_group (user, group_id, sort_order)` |
| `wallpapers` | `user`, `name`(max 120), `image_file`(file, max 15MB), `thumb_file`(file, max 2MB), `dominant_tone`(`light`/`dark`), `updated_at_ms`, `deleted_at_ms`, `created`/`updated` | `idx_wallpapers_user_updated (user, updated_at_ms)` |
| `user_settings` | `user`, `appearance`(json, max 1MB), `engines`(json, max 1MB), `schema_version`(number), `updated_at_ms`(number), `created`/`updated` | `UNIQUE idx_user_settings_user (user)` |
| `passkeys` | `user`, `credential_id`(text, max 512), `public_key`(text, max 4096), `counter`(number), `name`(max 120), `aaguid`(max 64), `platform`(max 120), `last_used_at`(text), `created`/`updated` | `UNIQUE idx_passkeys_credential_id (credential_id)`<br>`idx_passkeys_user (user)` |
| `totp_secrets` | `user`, `secret`(text, max 256, **`hidden: true`**), `enabled`(bool), `verified_at`(text), `created`/`updated` | `UNIQUE idx_totp_secrets_user (user)`；`secret` 标记 `hidden: true` 永不通过普通 Collection API 泄漏 |

---

## 三、PocketBase Goja JSVM 模块化规范

PocketBase 的 JSVM 基于 Goja VM 池运行：**每个 `routerAdd` / `routerUse` 回调都在独立池化 VM 中执行**，在 `main.pb.js` 顶层声明的函数或 `require` 变量无法跨池化闭包访问（会抛 `ReferenceError`）。

因此 `packages/server/pb_hooks/` 严格遵守以下架构规范：

1. **命名规范**：仅入口文件以 `.pb.js` 结尾（`main.pb.js`），所有业务子模块以 `.js` 结尾，防止 PocketBase 重复将其当成独立 Hook 入口加载。
2. **回调内动态加载**：每次路由回调内部通过 `require(__hooks + "/ktab_*.js")` 加载对应模块，并将当前 VM 上下文 `$app` / `$http` / `$os` / `$security` / `Record` 通过 `ctx` 显式注入，既保证 100% VM 池安全，又便于在 Node.js `vm` 沙箱内做无依赖单元测试。
3. **纯 ES6 无宿主机 API 依赖**：Goja 不内置 `URL`、`Buffer`、`atob`/`btoa`、`TextEncoder`/`TextDecoder`、`crypto`，因此编解码、SHA-1/HMAC-SHA1、URL 解析、CBOR 解码全部在 `ktab_lib.js` 内纯 JS 实现。

### 3.1 `pb_hooks/` 模块职责分工

| 文件路径 | 职责 |
| --- | --- |
| [`packages/server/pb_hooks/main.pb.js`](../packages/server/pb_hooks/main.pb.js) | 薄入口：全局响应头中间件 `routerUse` + `$apis.bodyLimit` 请求体限流守卫（公开认证/meta 路由 `64KB`、Agent apply `2MB`）+ 自定义路由注册 |
| [`packages/server/pb_hooks/ktab_admin.js`](../packages/server/pb_hooks/ktab_admin.js) | 私有部署引导与管理员鉴权：`GET /api/ktab/system/status`、`POST /api/ktab/system/setup`（0 用户首启建管理员并自动初始化默认分组）及管理员专属 `GET/POST/DELETE /api/ktab/admin/users` |
| [`packages/server/pb_hooks/ktab_webdav.js`](../packages/server/pb_hooks/ktab_webdav.js) | 管理员专属 SQLite → WebDAV 备份、远端列表与恢复管理：`GET/POST /api/ktab/admin/webdav/config`、`POST /api/ktab/admin/webdav/test`、`POST /api/ktab/admin/webdav/backup`、`POST /api/ktab/admin/webdav/backups`、`POST /api/ktab/admin/webdav/restore`、`POST /api/ktab/admin/sqlite/download` 与每小时定时检查任务 `ktab_webdav_auto_backup` |
| [`packages/server/pb_hooks/ktab_update.js`](../packages/server/pb_hooks/ktab_update.js) | 管理员专属免 `docker.sock` 容器内在线 OTA 热更新与回滚：`GET /api/ktab/admin/update/status`、`POST /api/ktab/admin/update/{config,check,apply,rollback}` 与 6 小时定时检测 `ktab_update_auto_check` |
| [`packages/server/pb_hooks/ktab_lib.js`](../packages/server/pb_hooks/ktab_lib.js) | 纯 JS 高性能工具库：O(1) 查表法 UTF-8/Base64/Base64URL/Base32、纯 JS SHA-256 与 `BigInt` COSE 公钥验签（支持 ES256 / ECDSA P-256 `alg: -7` 与 RS256 `alg: -257`）、RFC 6238 HMAC-SHA1 TOTP、RFC 4291 `2000::/3` IPv6 + Tailscale IPv4 严格 SSRF 校验、`</head>` 提前截断 HTML Title/Favicon 提取、精确首个 CBOR 值边界切取与剩余字节上限防 DoS 解析、20+ AAGUID 映射表及有界 Store 原语 |
| [`packages/server/pb_hooks/ktab_meta.js`](../packages/server/pb_hooks/ktab_meta.js) | `POST /api/ktab/fetch-meta`：`curl --proto "=http,https" --globoff --max-filesize` 逐跳手动重定向 SSRF 校验 + 容器 `getent ahosts` / `--resolve` 防 DNS Rebinding、`1024B` SVG 头部嗅探、高清图标转 Data URI 与 CF Worker 兜底 |
| [`packages/server/pb_hooks/ktab_passkey.js`](../packages/server/pb_hooks/ktab_passkey.js) | `POST /api/ktab/auth/passkey/{options,register,login}` + 真实 COSE 公钥密码学验签（`authenticatorData \|\| SHA256(clientDataJSON)`）+ 登录 `options` 密钥加盐邮箱摘要防 `userId` 枚举 + `rpIdHash === SHA256(rpId)` 强校验与有界单次消费防重放 Store |
| [`packages/server/pb_hooks/ktab_totp.js`](../packages/server/pb_hooks/ktab_totp.js) | `POST /api/ktab/auth/totp/{setup,verify,disable}` + 未携带 JWT 时强制密码联合校验、6 位码单次消费防重放与连续失败锁定 + `users.totp_enabled` 同步 |
| [`packages/server/pb_hooks/ktab_agent.js`](../packages/server/pb_hooks/ktab_agent.js) | 用户级 Agent 访问令牌签发/列表/吊销（`GET/POST/DELETE /api/ktab/auth/agent-tokens`）与纯 `ktab_pat_` Bearer Token 鉴权的工作台快照读取（`GET /api/ktab/agent/workspace`）及防误删声明式幂等编排引擎（`POST /api/ktab/agent/apply`） |
| [`packages/server/pb_hooks/ktab_brand_catalog.js`](../packages/server/pb_hooks/ktab_brand_catalog.js) | 与前端 `brandIcons.ts` 100% 同源（单测强校验）的 116 款内置品牌图标目录与词边界安全 `matchBrandIcon` 匹配器 |

---

## 四、安全认证协议（Passkey + TOTP，零 Email OTP）

### 4.1 WebAuthn Passkey 自定义路由

| 接口 | 鉴权 | 核心行为与契约 |
| --- | --- | --- |
| `POST /api/ktab/auth/passkey/options` | `register` 需登录；`login` 公开 | 签发一次性 `challenge`（32 字节高熵 Base64URL），同时存入 `$app.store()` 与 HMAC `challengeToken`；返回顶层 WebAuthn 参数（兼容 `@ktab/web` 直接读取）与 `publicKey`/`challengeToken`。 |
| `POST /api/ktab/auth/passkey/register` | 需登录（`$apis.requireAuth()`） | 兼容顶层 `{ id, rawId, name, response }` 及嵌套 `{ challengeToken, credential }`；校验 `webauthn.create`、Challenge、Origin，解析 `attestationObject`/`authenticatorData` 提取 `aaguid`/`counter`/公钥并入库 `passkeys`，返回含 `passkey` 对象。 |
| `POST /api/ktab/auth/passkey/login` | 公开 | 校验 `webauthn.get`、Challenge、Origin、`UP` 标志位、`authenticatorData \|\| SHA256(clientDataJSON)` 的真实 COSE 公钥签名（ES256 / RS256）与 Counter 单调性，更新 `counter` 与 `last_used_at`，签发 PocketBase JWT（`userRec.newAuthToken()`），返回 `{ token, record, authMethod: "passkey", passkey }`。 |

**核心安全与兼容性设计**：

- **严格省略 `authenticatorAttachment`**：`authenticatorSelection` 仅设置 `{ residentKey: "preferred", requireResidentKey: false, userVerification: "preferred" }`，确保 **Bitwarden Chrome 扩展**、1Password、macOS Touch ID、iOS Face ID、Windows Hello 与 YubiKey 全系认证器无缝唤起。
- **AAGUID 自动识别提供方**：内置 20+ 常见认证器映射（如 Bitwarden `d548826e-79b4-db40-a3d8-11116f7e8349`、iCloud Keychain `fbfc3007-154e-4ecc-8c0b-6e020557d7bd` / `dd4ec289-e01d-41c9-bb89-70fa845d4bf2`、Chrome on macOS Touch ID `adce0002-35bc-c60a-648b-0b25f1f05503`、Google Password Manager `ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4`、1Password `bada5566-a7aa-401f-bd96-45619a55120d`、Windows Hello、YubiKey 5/Bio/Security Key 等）；未知 AAGUID 时回退至 UA 友好提示。
- **双路径单次消费防重放 + 有界内存清理**：
  - `verifyClientDataChallengeAndOrigin()` 对 HMAC `challengeToken` 与 `$app.store()` 两条路径**统一执行原子单次消费**：校验通过即删除 `ktab_webauthn_ch:<challenge>` 并写入 `ktab_webauthn_used:<challenge>`，彻底阻断 5 分钟 TTL 内的同路径与跨路径重放攻击。
  - 待用池（`ktab_webauthn_ch_idx`）与已消费池（`ktab_webauthn_used_idx`）均设置上限 `MAX_TRACKED_CHALLENGES = 256`，每次写入自动清理过期项并 FIFO 淘汰最旧键，防止 `$app.store()` 内存泄漏。
- **云同步 Passkey Counter 兼容**：Bitwarden / iCloud Keychain 等云同步密钥的 `signCount` 恒为 `0`，因此仅当 `parsedAuth.counter > 0 && prevCounter > 0` 时校验 `parsedAuth.counter > prevCounter`。

### 4.2 TOTP 6 位动态口令（无 Email OTP）

| 接口 | 鉴权 | 核心行为与契约 |
| --- | --- | --- |
| `POST /api/ktab/auth/totp/setup` | 需登录 | 生成 160-bit（32 位 Base32）随机密钥，以 `enabled: false` 写入 `totp_secrets`，返回 `{ secret, otpauthUrl, issuer, account, enabled: false }`。 |
| `POST /api/ktab/auth/totp/verify` | 按模式 | 支持 3 种模式：`enroll`（已登录验证并启用，置 `users.totp_enabled = true`）、`2fa`（密码登录后二次校验并刷新 Token）、`login`（未登录凭 `{ email, code, password? }` 签发 Token）；均返回 `valid: true`。 |
| `POST /api/ktab/auth/totp/disable` | 需登录 | 校验当前有效 6 位动态码后关闭 TOTP 并置 `users.totp_enabled = false`。 |

算法实现：纯 JS RFC 6238 HMAC-SHA1（`30s` 步长、`6` 位数字、`±1` 步长容差、常量时间比对），不依赖任何外部 SMTP 或邮件验证码服务。

### 4.3 首启初始化与管理员成员账号管理（私有部署模型）

| 接口 | 鉴权 | 核心行为与契约 |
| --- | --- | --- |
| `GET /api/ktab/system/status` | 公开 | 检查 `users` 表记录数，返回 `{ initialized: boolean, allowSelfRegister: false, instanceId: string }`（`instanceId` 为内存级进程代际标识）；前端启动时优先探测，未初始化自动重定向至首启管理员向导。 |
| `POST /api/ktab/system/setup` | 仅限 0 用户 | 仅在 `users` 为空时放行，创建 `role = "admin"` 管理员与默认分组「常用工作台」并签发 JWT；一旦存在任意用户，永久返回 HTTP 403。 |
| `GET /api/ktab/admin/users` | 管理员（`role === "admin"`） | 按创建时间倒序返回全部系统账号列表（仅返回 `id`/`email`/`name`/`role`/`totp_enabled`/`created`）。 |
| `POST /api/ktab/admin/users` | 管理员（`role === "admin"`） | 管理员创建新成员或管理员账号并初始化其默认分组；非管理员调用返回 HTTP 403。 |
| `DELETE /api/ktab/admin/users/{id}` | 管理员（`role === "admin"`） | 管理员删除指定账号（禁止删除自身，防止锁死系统）。 |

### 4.4 SQLite → WebDAV 备份、远端恢复与定时自动备份（仅系统管理员）

增量迁移：[`packages/server/pb_migrations/1700000002_webdav_backup.js`](../packages/server/pb_migrations/1700000002_webdav_backup.js) 创建 `system_webdav`（全部规则为 `null`，仅由 `ktab_webdav.js` 在校验 `role === "admin"` 后读写）。

| 接口 / 任务 | 鉴权 | 核心行为与契约 |
| --- | --- | --- |
| `GET /api/ktab/admin/webdav/config` | 管理员 | 返回 WebDAV 配置（永不回传明文密码，仅返回 `hasPassword`）、最近 20 条备份记录及当前 `data.db` 体积。 |
| `POST /api/ktab/admin/webdav/config` | 管理员 | 校验并保存 WebDAV 地址、远程目录、账号密码（留空保持原密码）、定时间隔与本地保留份数。 |
| `POST /api/ktab/admin/webdav/test` | 管理员 | 通过容器内 `curl -X PROPFIND -H "Depth: 0"`（兼容 `OPTIONS` 回退）实测 WebDAV 连通性与凭据。 |
| `POST /api/ktab/admin/webdav/backup` | 管理员 | 通过 `$app.store()` 备份互斥锁保护并发（防 Cron 与手动备份同秒冲突），调用 `$app.createBackup(ctx, fileName)` 生成在线一致的 SQLite ZIP 快照，经 `MKCOL` 自动建目录并用 `curl -T` 字节级无损 `PUT` 上传至 WebDAV，同时按 `keep_local_count` 自动清理旧本地快照。 |
| `POST /api/ktab/admin/webdav/backups` | 管理员 | 通过 `PROPFIND Depth: 1`（自动兼容空体回退与 `<propstat>` 2xx 过滤）实时列举 WebDAV 远程目录中可恢复的 `.zip` 备份，按修改时间倒序返回，404 空目录优雅返回空列表。 |
| `POST /api/ktab/admin/webdav/restore` | 管理员 | 严格校验目标文件名防路径遍历，互斥锁保护下从 WebDAV 下载至 `backups/` 同分区临时文件，经 `head -c 4` 校验 ZIP 魔数与 `unzip -l` 校验归档**顶层**存在 `data.db`，自动创建恢复前本地安全快照 `ktab-pre-restore-*.zip`（按 `keep_local_count` 自动轮转防堆积）并由 `onBackupCreate`/`onBackupRestore` 排除 `pb_data/ota` 后调用 `$app.restoreBackup(ctx, localRestoreName)` 原地恢复重启；前端严格比对 `/api/ktab/system/status` 进程内存 `instanceId` 变化后，冻结本地防抖/`pagehide` 落盘、清空 IndexedDB 业务缓存与 Outbox（保留会话）并通过 `BroadcastChannel` 同步冻结重载同源所有标签页。 |
| `POST /api/ktab/admin/sqlite/download` | 管理员 | 即时生成 SQLite ZIP 快照并通过 `e.fileFS` 流式下载到本地。 |
| `cronAdd("ktab_webdav_auto_backup", "0 * * * *")` | 服务端定时 | 每小时检查 `enabled && auto_interval_hours > 0`，超过设定间隔自动执行一次 SQLite → WebDAV 快照备份。 |

### 4.5 容器内免 `docker.sock` 在线 OTA 热更新与回滚（仅系统管理员）

增量迁移：[`packages/server/pb_migrations/1700000003_system_update.js`](../packages/server/pb_migrations/1700000003_system_update.js) 创建 `system_update`（全部规则为 `null`，`github_token` 设为 `hidden: true`）。

| 接口 / 任务 | 鉴权 | 核心行为与契约 |
| --- | --- | --- |
| `GET /api/ktab/admin/update/status` | 管理员 | 零外部请求返回当前 `bootId`、运行版本、镜像基线版本、`supervised` 状态、`canRollback`、缓存的最新远端 Release 与升级历史。 |
| `POST /api/ktab/admin/update/config` | 管理员 | 校验并保存 `repo`（默认 `kiliter/ktab`）、`channel`（`stable`/`beta`）、`autoCheck`、`githubProxy`（强制经 `validateSafeUrl` 阻断内网 SSRF）与加密保存 `githubToken`。 |
| `POST /api/ktab/admin/update/check` | 管理员 | 查询 GitHub Releases API（当匿名 API 触发 `403` 限流时自动回退 `GITHUB_PROXY` + `/releases/latest` 重定向与 `.sha256` 探测），缓存最新可升级包元数据。 |
| `POST /api/ktab/admin/update/apply` | 管理员 | 并发锁保护下经逐跳防 SSRF 下载 `ktab-ota-vX.Y.Z.tar.gz`（302 跳转至第三方 CDN/S3 自动剥离 `Authorization` 头）、强制核验 SHA-256、拦截 Tar-Slip 与符号链接、原子解压至 `pb_data/ota/releases/<ver>`、调用 `$app.createBackup()` 自动备份 SQLite、写入 `ota/pending.json` 并异步触发 `entrypoint.sh` 原地热切换。 |
| `POST /api/ktab/admin/update/rollback` | 管理员 | 备份当前 SQLite 后写入回滚 `pending.json`，由 `entrypoint.sh` 热切回上一可用版本（镜像基线或上一版 OTA 目录）。 |
| `cronAdd("ktab_update_auto_check", "15 */6 * * *")` | 服务端定时 | 每 6 小时在开启 `auto_check` 时异步刷新远端 Release 缓存，绝不在容器启动阶段联网阻塞。 |

### 4.6 本地 AI Agent 访问令牌与声明式工作台编排（用户级严格隔离）

增量迁移：[`packages/server/pb_migrations/1700000004_agent_tokens.js`](../packages/server/pb_migrations/1700000004_agent_tokens.js) 创建 `agent_tokens`（全部 Collection API 规则设为 `null`；数据库仅存 `token_hash` SHA-256 十六进制摘要并设为 `hidden: true`，永不落盘明文）。配套纯 `curl` 技能见 [`skills/ktab-agent/SKILL.md`](../skills/ktab-agent/SKILL.md)。

| 接口 | 鉴权 | 核心行为与防误删保护 |
| --- | --- | --- |
| `GET /api/ktab/auth/agent-tokens` | 用户登录（`$apis.requireAuth()`） | 仅返回当前登录用户名下的令牌元数据（`name`/`tokenPrefix`/`created`/`lastUsedAt`/`expiresAtMs`/`expired`），绝不返回明文或哈希。 |
| `POST /api/ktab/auth/agent-tokens` | 用户登录（`$apis.requireAuth()`） | 生成高熵 `ktab_pat_<40 chars>` 令牌（单用户上限 20 个，支持可选有效期），仅在本次 `201` 响应一次性返回明文 `token`。 |
| `DELETE /api/ktab/auth/agent-tokens/{id}` | 用户登录（`$apis.requireAuth()`） | 校验 `rec.user === e.auth.id`（跨用户 ID 统一返回 `404`），立即删除记录完成吊销。 |
| `GET /api/ktab/agent/workspace` | `Bearer ktab_pat_...` | 严格限定在令牌所属用户作用域，读取当前活跃分组、只读 `folders` 摘要、Link（含只读 `folderId` 与多环境）、底部 Dock 固定项及 116 款内置 `brandIcons`（支持 `?icons=none` 精简回读）；Lucky 同机回环反代下结合首跳转发 IP 或脱敏 Token 哈希前缀分桶限流防误连坐。 |
| `POST /api/ktab/agent/apply` | `Bearer ktab_pat_...` | 声明式幂等增删改分组、Link、多环境与 Dock 固定（上限 `<= 16` 项，超限返回 `400`），落盘阶段自动同步清洗 `user_settings.appearance` 中的孤儿 `folders` 与 `gridPositions`，自动匹配 116 款内置品牌图标（未命中回退 L4 首字徽章），软删除统一写 Tombstone（`deleted_at_ms = updated_at_ms = now`）并实时触发 SSE。内置**七重防数据损毁机制**：① 跨用户 ID 强制 `403` 拦截；② 默认 `mode: "merge"` 未列出分组/Link/文件夹/已上传自定义图标/壁纸/Dock 100% 原样保留；③ 禁止复用已软删除 Tombstone ID（防客户端 `tombstoneWins` 吞没新建项）；④ 非空分组删除未传 `cascadeDeleteBookmarks: true` 强制 `409` 拦截；⑤ 严禁删至 `0` 个活跃分组；⑥ `mode: "sync"` 或 `pruneBookmarks: true` 隐式软删除 `>= 3` 项、`>= 50%` 项或非空分组且未传 `confirmMassDelete: true` 时在落库前 `409 MASS_DELETE_CIRCUIT_BREAKER` 熔断并返回 `impactPreview`；⑦ `dryRun: true` 零写入预演 + `app.runInTransaction` 原子提交。 |

---

## 五、L3 站点抓取、SSRF 防护与 Cloudflare Worker 兜底

### 5.1 PocketBase 服务端 `POST /api/ktab/fetch-meta`

- **强制鉴权**：挂载 `$apis.requireAuth()`，防止未登录滥用服务端网络资源。
- **严格 SSRF 防护（`validateSafeUrl`）**：
  - 仅允许 `http:` / `https:`，禁止 URL 内嵌凭据（`user:pass@host`）；
  - 拦截 `localhost`、`*.localhost`、`*.local`、`*.internal`、`*.home.arpa`、`ip6-localhost` 及无点号单标签内网主机名（如 `http://nas`）；
  - 拦截全部私有/特殊 IPv4（`0.0.0.0/8`、`10.0.0.0/8`、`100.64.0.0/10` CGNAT、`127.0.0.0/8`、`169.254.0.0/16` 云元数据、`172.16.0.0/12`、`192.168.0.0/16`、`192.0.0.0/24`、`198.18.0.0/15`、`224.0.0.0/4+`），同时识别并阻断十进制整数 IP（`2130706433`）、十六进制 IP（`0x7f000001`）、八进制与短写 IP（`127.1`）；
  - 拦截私有/链路本地/回环/多播及 IPv4 映射 IPv6（`::1`、`::`、`fc00::/7`、`fe80::/10`、`ff00::/8`、`::ffff:*`）。
- **图标评分与转码**：按 SVG > `apple-touch-icon` > 高分 PNG/WebP > `/favicon.ico` 优先级挑选最佳图标；二次抓取图标前同样执行 `validateSafeUrl()`，体积 `<= 256KB` 时转为 `data:<mime>;base64,...`。
- **CF Worker 自动兜底**：当直连返回非 `2xx/3xx` 或网络超时，且 `.env` 已配置 `KTAB_CF_WORKER_URL` 与 `KTAB_CF_WORKER_SECRET` 时，自动携带 `X-Ktab-Secret` 请求海外 Worker。

### 5.2 Cloudflare Worker（[`packages/cf-worker/src/index.ts`](../packages/cf-worker/src/index.ts)）

- 配置文件：[`packages/cf-worker/wrangler.toml`](../packages/cf-worker/wrangler.toml)、[`packages/cf-worker/package.json`](../packages/cf-worker/package.json)、[`packages/cf-worker/tsconfig.json`](../packages/cf-worker/tsconfig.json)（直接复用 `@ktab/shared` 的 `validateSafePublicUrl`、`extractHtmlMeta` 与 `bytesToBase64`，消除跨包重复逻辑）。
- **鉴权**：强制 `POST` 且对 `X-Ktab-Secret` 先做 SHA-256 定长摘要再执行常量时间比对（同时消除密钥长度侧信道），未通过返回 `401`。
- **逐跳手动重定向 SSRF 防护与非 2xx 污染拦截（`safeFetchWithRedirects`）**：
  - 页面与 Favicon 抓取一律采用 `redirect: "manual"`，最多追踪 `3` 跳（跳转前主动 `res.body?.cancel()` 释放底层连接），每跳均强制重新执行 `validateSafePublicUrl()`；
  - 对非 `res.ok`（如 `403`/`502` WAF 错误页）直接跳过 HTML `<title>` 提取，防止把 `"403 Forbidden"` 当成书签标题写回客户端；响应流统一通过有界字节读取器限流，防止恶意无 `Content-Length` 大响应打爆 Worker 内存。

---

## 六、Lucky 反代、响应头策略与 CI/CD 流水线

### 6.1 全局响应头策略（`main.pb.js` `routerUse`）

| 匹配路径 | 响应头 | 目的 |
| --- | --- | --- |
| 所有路径 | `Content-Security-Policy: frame-ancestors 'self' chrome-extension://*` | 允许 Chrome MV3 扩展 iframe 嵌入，阻断第三方网站点击劫持 |
| 所有路径 | `X-Content-Type-Options: nosniff`<br>`Referrer-Policy: strict-origin-when-cross-origin` | 防止 MIME 嗅探与 Referrer 泄漏 |
| `/api/files/*` | `Content-Security-Policy: default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox` | 沙箱隔离用户上传的 SVG/图标文件，阻断直接打开附件 URL 时的存储型脚本执行 |
| `/assets/*`、`/brand-icons/*` | `Cache-Control: public, max-age=31536000, immutable` | 带内容指纹资源与内置品牌图标 1 年强缓存 |
| `/`、`/index.html`、`/sw.js`、`/manifest.webmanifest` | `Cache-Control: no-cache` | 入口文档与 Service Worker 始终向源站校验更新 |
| `/version.json` | `Cache-Control: no-store, no-cache, must-revalidate` | 供前端静态资源缓存偏斜检测器读取实时版本指纹（Service Worker 同步跳过拦截） |
| `/ktab-extension.zip` | `Cache-Control: no-cache`<br>`Content-Type: application/zip`<br>`Content-Disposition: attachment; filename="ktab-extension.zip"` | 内置于镜像与 OTA 包的浏览器扩展同源静态直下入口（零 GitHub 依赖，Service Worker 跳过拦截） |

### 6.2 Lucky 反向代理与 SSE 透传要点

1. 反向代理目标填写 `http://127.0.0.1:8090`（由 Lucky 托管 443 HTTPS 与自动续签证书）。
2. **SSE 实时推送透传**：确保开启 WebSocket/长连接透传、禁用代理响应缓冲（如 `X-Accel-Buffering: no`）并将读超时设为 `>= 3600s`，保证 PocketBase `/api/realtime` `EventStream` 稳定不断连。
3. 透传 `Host`、`X-Real-IP`、`X-Forwarded-For`、`X-Forwarded-Proto`。

### 6.3 GitHub Actions 自动化与打包脚本

- **全量多架构 Docker 镜像与 OTA 热更包发版**（[`.github/workflows/release.yml`](../.github/workflows/release.yml)）：
  - 触发：推送 `v*` SemVer 标签（如 `v1.2.9`、`v1.3.0-beta.1`）或手动 `workflow_dispatch`。
  - 流程：执行全仓单测 `pnpm test` → 构建全包（由 [`scripts/pack-extension-zip.mjs`](../scripts/pack-extension-zip.mjs) 纯 Node PKZIP 将扩展内置入 `pb_public/ktab-extension.zip`）并由 [`scripts/pack-ota-release.mjs`](../scripts/pack-ota-release.mjs) 生成纯 POSIX USTAR 归档 `ktab-ota-v*.tar.gz` + `.sha256` 校验文件 → 创建 GitHub Release → 通过 Buildx 构建 `linux/amd64` 与 `linux/arm64` 多架构镜像推送至 `ghcr.io/kiliter/ktab`。
- **前端与 Hook 增量部署**（[`.github/workflows/deploy-web.yml`](../.github/workflows/deploy-web.yml)）：
  - 触发：`main` 分支变更或手动 `workflow_dispatch`（未配置 SSH Secrets 时仅执行单测与构建 CI 校验）。
  - 流程：`pnpm install` → `pnpm test` → `pnpm build:shared && pnpm build:web` → `rsync -az --delete packages/web/dist/ <server>:pb_public/`（纯前端发布零容器重启）。
- **纯 Node 浏览器扩展同源打包脚本**（[`scripts/pack-extension-zip.mjs`](../scripts/pack-extension-zip.mjs)）：
  - 零宿主机 `zip` 二进制依赖（基于 `node:zlib` `deflateRawSync` + IEEE 802.3 CRC-32），在镜像构建与 OTA 打包阶段自动生成 `pb_public/ktab-extension.zip`，由用户自有服务端直接提供下载（已移除冗余的独立 GitHub 扩展发版工作流）。
- **离线品牌图标库索引同步**（[`scripts/sync-brand-icons.mjs`](../scripts/sync-brand-icons.mjs)）：
  - 零外部依赖 ESM 脚本，扫描 `packages/web/public/brand-icons/` 生成 `brand-index.json`（同名优先保留 `.svg`，支持 `--sync-from <dir>` 与 `--dir <dir>` 参数）。

---

## 七、服务端修改后的必跑自检命令

```bash
# 1. 语法校验全部服务端 Shell / JS 与构建脚本
sh -n packages/server/entrypoint.sh
node --check packages/server/pb_migrations/1700000001_init_ktab.js
node --check packages/server/pb_migrations/1700000002_webdav_backup.js
node --check packages/server/pb_migrations/1700000003_system_update.js
node --check packages/server/pb_migrations/1700000004_agent_tokens.js
node --check packages/server/pb_hooks/main.pb.js
node --check packages/server/pb_hooks/ktab_admin.js
node --check packages/server/pb_hooks/ktab_webdav.js
node --check packages/server/pb_hooks/ktab_update.js
node --check packages/server/pb_hooks/ktab_agent.js
node --check packages/server/pb_hooks/ktab_brand_catalog.js
node --check packages/server/pb_hooks/ktab_lib.js
node --check packages/server/pb_hooks/ktab_meta.js
node --check packages/server/pb_hooks/ktab_passkey.js
node --check packages/server/pb_hooks/ktab_totp.js
node --check scripts/sync-brand-icons.mjs
node --check scripts/write-version-json.mjs
node --check scripts/pack-ota-release.mjs

# 2. Cloudflare Worker 严格类型检查
pnpm --filter @ktab/cf-worker exec tsc --noEmit
```
