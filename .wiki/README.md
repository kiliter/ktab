# `ktab` 工程知识库（`.wiki/`）总导航

> 本目录是 `ktab` v1.0 项目的唯一权威工程文档库，沉淀了全部技术方案、UI/性能红线、安全规范、架构决策（ADR）、历史踩坑与迭代台账。  
> 所有 AI Agent 与开发者在动手修改前，请务必先阅读仓库根目录的 [`AGENTS.md`](../AGENTS.md) 协作契约。

---

## 一、知识库目录索引

| 编号 | 文档 | 核心内容 |
| :---: | :--- | :--- |
| **总纲** | [`AGENTS.md`](../AGENTS.md) | AI Agent 前置必读协议、全局 10 条铁律、`.wiki` 维护闭环、标准模板与 DoD 自检清单 |
| **01** | [`01-architecture-and-sync.md`](./01-architecture-and-sync.md) | 总体单容器同源架构、`@ktab/shared` 契约、Local-First 持久化（`fastSnap` + IndexedDB）、LWW + Tombstone 同步引擎与 4 级 Favicon 瀑布流 |
| **02** | [`02-ui-ux-and-performance.md`](./02-ui-ux-and-performance.md) | 亮色清透光学玻璃规范、空间布局与交互约束、Round 2 模块拆分组织图、Z-Index 层级表与浏览器量化性能预算 |
| **03** | [`03-server-auth-and-deploy.md`](./03-server-auth-and-deploy.md) | 单容器 PocketBase v0.25.9、6 张集合 Schema 与隔离规则、Goja JSVM 模块化规范、Passkey/TOTP 鉴权、SSRF 与 CF Worker、Lucky 反代及 CI/CD |
| **04** | [`04-extension-and-bridge.md`](./04-extension-and-bridge.md) | Chrome MV3 极薄扩展架构、0ms 防白屏策略、WebAuthn `iframe allow` 委托、双向 `postMessage` 协议与纵深校验、Popup/右键抓取链路 |
| **05** | [`05-pitfalls-and-anti-patterns.md`](./05-pitfalls-and-anti-patterns.md) | **防踩坑红线库**：用户明确否决的产品/UI 反模式清单 + 历史工程/性能/安全真实踩坑复盘 |
| **06** | [`06-adr-decisions.md`](./06-adr-decisions.md) | 架构与交互决策档案（ADR-001 ~ ADR-013）：记录关键技术取舍背景与被否决方案 |
| **07** | [`07-iteration-log.md`](./07-iteration-log.md) | 项目功能迭代与演进台账（`v0.1` → `v1.0.0` → `v1.0.1` → `v1.0.2` 及后续持续记录） |

---

## 二、按任务类型的必读路由表

| 你即将执行的任务 | 必读文档组合 |
| :--- | :--- |
| **修改共享数据结构、ID/排序算法、LWW 合并或桥接协议** | `01` → `04` → `05` |
| **新增/调整前端页面、卡片、弹窗、CSS 样式或动效** | `02` → `05` → `06` |
| **排查卡顿、掉帧、拖拽错位或内存/定时器泄漏** | `02`（性能预算）→ `05`（性能与布局坑点） |
| **修改 PocketBase 表结构、Hooks、Passkey/TOTP 或部署脚本** | `03` → `01` → `05` |
| **修改 Chrome 扩展新标签页、Popup、右键菜单或图标抓取** | `04` → `01` → `05` |
| **规划新版本功能或推翻既有方案** | `06`（查已有 ADR）→ `07`（看近期演进）→ `AGENTS.md` |

---

## 三、Monorepo 五包职责与真实目录树

项目由根 [`pnpm-workspace.yaml`](../pnpm-workspace.yaml)（`packages/*`、`storeDir: .pnpm-store`、`verifyDepsBeforeRun: false`、`allowBuilds: { esbuild: true }`）与 [`package.json`](../package.json) 统一编排：

| 子包 / 目录 | 包名 | 核心职责 |
| :--- | :--- | :--- |
| [`packages/shared/`](../packages/shared/) | `@ktab/shared` | 零 DOM/Chrome 依赖的纯 TypeScript 契约与算法库（Schema、15 位 ID、分数排序、LWW+Tombstone 合并、桥接协议、URL/编码/SSRF 网络校验/HTML Head 元数据解析），Vitest 38/38 单测保障 |
| [`packages/web/`](../packages/web/) | `@ktab/web` | Local-First 亮色光学玻璃 Web PWA（React 19 + Vite 6 + Tailwind v4 + `@dnd-kit` + IndexedDB + PocketBase SDK），固定端口 `5178` |
| [`packages/extension/`](../packages/extension/) | `@ktab/extension` | 极薄 Chrome MV3 扩展壳（0ms 防白屏 `newtab` iframe 宿主、右键菜单与一键收藏 Popup、L2 `/_favicon/` WebP 抓取） |
| [`packages/server/`](../packages/server/) | PocketBase 单容器 | PocketBase v0.25.9 Docker 编排（无 Caddy，配合宿主机 Lucky）、自动建表迁移、模块化 Goja JSVM Hooks（安全头、L3 元数据抓取、Passkey/TOTP） |
| [`packages/cf-worker/`](../packages/cf-worker/) | `@ktab/cf-worker` | 可选轻量 Cloudflare Worker，为自建服务端提供海外 L3 网页标题与 Favicon 抓取兜底（含 `X-Ktab-Secret` 鉴权与逐跳 SSRF 拦截） |

### 关键源码目录树（v1.3.0 终态）

```text
ktab/
├── AGENTS.md                           # AI Agent 协作总纲与 .wiki 维护契约
├── README.md                           # 中文部署、运维与使用手册
├── Dockerfile                          # 生产级多阶段一体化单容器镜像（内置 /pb/defaults 与 /pb/entrypoint.sh 守护器）
├── docker-compose.yml                  # 生产级单目录挂载（pb_data）一键编排（配合宿主机 Lucky）
├── .dockerignore                       # 排除 node_modules/.pnpm-store/pb_data/.env/skills 等非构建上下文
├── package.json                        # 根脚本: dev:web / build / build:shared / build:web / build:ext / pack:ota / test
├── pnpm-workspace.yaml                 # pnpm Monorepo 工作区与离线 store 配置
├── tsconfig.base.json                  # ES2022 严格 TypeScript 基线配置（无 DOM）
├── .wiki/                              # 工程知识库（本目录，README + 01~07）
├── skills/
│   └── ktab-agent/SKILL.md             # 纯 curl 调用 /api/ktab/agent/{workspace,apply} 的本地 AI Agent 编排技能
├── .github/workflows/
│   ├── release.yml                     # v* 标签自动构建多架构 GHCR Docker 镜像 + ktab-ota-v*.tar.gz & .sha256 在线更新包
│   └── deploy-web.yml                  # main 分支 CI 构建测试与可选 SSH rsync 增量部署
├── scripts/
│   ├── sync-brand-icons.mjs            # 扫描品牌图标目录生成 brand-index.json
│   ├── pack-extension-zip.mjs          # 纯 Node PKZIP 归档器（将扩展打入服务端同源静态包 /ktab-extension.zip）
│   ├── write-version-json.mjs          # 生成统一版本元数据 version.json（支持零 git 二进制解析 .git/HEAD）
│   └── pack-ota-release.mjs            # 纯 Node POSIX USTAR 打包 ktab-ota-v*.tar.gz + .sha256
├── demo/ & demo-v1-snapshot/           # 只读历史 UI 演示定稿（未经指示禁止修改）
└── packages/
    ├── shared/src/                     # schema / id / bridge / sync-merge / url / encoding / net / html-meta / index + *.test.ts
    ├── web/
    │   ├── vite.config.ts              # 固定 port: 5178 + 编译注入 __KTAB_APP_VERSION__ + /api 代理 127.0.0.1:8090
    │   ├── public/                     # brand-icons/(116) / wallpapers/(2) / icon.svg / manifest.webmanifest / sw.js
    │   └── src/
    │       ├── App.tsx                 # 主工作台编排 + 低频重弹窗/登录页 React.lazy 按需分包与悬停预取
    │       ├── api/ktabHttpClient.ts   # 统一 HTTP JSON 请求、鉴权 PB 客户端构造与错误提取
    │       ├── auth/                   # sessionClient / passkeyClient / passkeyDomain / passkeyPopupBridge / totpClient / adminUsersClient / agentTokenClient / webauthnClient / webdavClient / updateClient
    │       ├── bridge/extensionBridge.ts # Extension <-> Web postMessage 桥接客户端
    │       ├── db/localDb.ts           # IndexedDB ktab_local_v1（按脏表增量落盘）+ localStorage fastSnap
    │       ├── sync/syncEngine.ts      # Outbox 冲洗（含字段长度夹紧）+ 增量拉取 + SSE + BroadcastChannel
    │       ├── icons/iconResolver.ts   # L1~L4 图标瀑布流与 Canvas WebP 压缩
    │       ├── utils/                  # freeGrid.ts / wallpaperTone.ts / qrCodeSvg.ts / browserIo.ts / staticCacheRefresh.ts（静态资源偏斜检测与原子清缓存重载）
    │       ├── hooks/                  # useWorkspacePersistence / useWorkspaceSync / useExtensionBridgeSync / useWorkspaceActions / useStaticAssetUpdatePrompt / useTimeoutRef / useDismissibleLayer
    │       ├── hooks/actions/          # useBookmarkActions / useFolderActions / useGroupWallpaperActions / useBackupActions
    │       ├── components/             # TopDock / BottomDock / HeroClock / PrismSearchBar / CalendarWidget / ShortcutCard / SilkFolderFrame / CreateFolderModal / EnvHudPopover / AssetUpdateBanner / ExtensionGuideModal / DaylightCanvas / LiquidPrismCanvas / GoldParticleCanvas / ContextMenu / ConfirmDialog / SetupWizardPage / AuthPage / SettingsModal / ShortcutModal / QuickCaptureModal / ...
    │       ├── components/auth/        # AuthCardLayout.tsx / PasskeyPopupWindow.tsx（扩展内拉起顶层 Bitwarden 认证小窗）
    │       ├── components/shortcut/    # ShortcutCatalogGrid.tsx / ShortcutCustomForm.tsx
    │       ├── components/settings/    # GeneralTab / AppearanceTab / SearchTab / AccountTab / BackupTab / UpdateTab
    │       ├── components/settings/account/ # PasskeySection / TotpSection / AgentTokenSection / AdminUsersSection
    │       ├── components/ui/          # ModalShell / OtpCodeInput / SegmentedControl
    │       └── ../tests/               # ui-regression-guards.test.mjs / webdav-client.test.ts / agent-token-client.test.ts / web-optimizations.test.ts
    ├── extension/
    │   ├── public/                     # manifest.json / newtab.html / popup.html / icons/icon-{16,32,48,128}.png
    │   ├── scripts/                    # build.mjs (esbuild) / generate-icons.py
    │   └── src/                        # background.ts / image.ts / messages.ts / pocketbase.ts / storage.ts / newtab/newtab.ts / popup/popup.ts
    ├── server/
    │   ├── Dockerfile & docker-compose.yml & .env.example & entrypoint.sh & version.json
    │   ├── pb_migrations/              # 1700000001_init_ktab.js / 1700000002_webdav_backup.js / 1700000003_system_update.js / 1700000004_agent_tokens.js
    │   ├── pb_hooks/                   # main.pb.js / ktab_admin.js / ktab_webdav.js / ktab_update.js / ktab_agent.js / ktab_brand_catalog.js / ktab_lib.js / ktab_meta.js / ktab_passkey.js / ktab_totp.js
    │   └── tests/                      # pbHarness.mjs（Goja VM 仿真）/ ktab_webdav.test.mjs / ktab_admin_and_auth.test.mjs / ktab_update.test.mjs / ktab_agent.test.mjs / ktab_meta.test.mjs
    └── cf-worker/src/index.ts          # 海外 L3 元数据抓取兜底 Worker（复用 @ktab/shared SSRF 与 HTML 解析）
```

---

## 四、维护约定

1. **全中文原则**：本目录所有文档一律使用简体中文撰写，专有名词与标识符（如 `PocketBase`、`WebAuthn`、`Tombstone`、`LWW`、文件名与函数名）保留原语言。
2. **零幽灵引用**：任何重构删除、重命名或新增文件时，必须同步更新相关 `.wiki` 文档中的文件路径和相对链接，严禁保留已删除文件的现存描述。
3. **强制闭环**：每次功能变更、架构决策或 Bug/性能修复后，须按 [`AGENTS.md`](../AGENTS.md) 第三节的触发矩阵及时更新对应文档，保持知识库与代码 100% 同步。
