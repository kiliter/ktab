# 01 — 总体架构、`@ktab/shared` 契约与 Local-First 同步体系

> 本文档定义 `ktab` 的同源单容器系统架构、`@ktab/shared` 跨包纯算法契约、Web 端 Local-First 持久化与同步引擎，以及 4 级 Favicon 与站点标题抓取瀑布流。

---

## 一、总体同源单容器架构

`ktab` 采用 **「极薄 Chrome MV3 扩展壳 + 同源 Local-First Web PWA + 单容器 PocketBase」** 架构：

- 宿主机既有的 **Lucky** 负责 HTTPS 证书终结、域名反代与 SSE 长连接透传，**不额外部署 Caddy 容器**；
- 单个 **PocketBase v0.25.9** 容器同时承担静态托管（`pb_public/` 托管 `packages/web/dist`）、SQLite WAL 数据库、文件存储（WebP 壁纸与图标）、实时 SSE 推送，以及 Goja JSVM 自定义路由（Passkey / TOTP / L3 元数据抓取）；
- 浏览器内无论直接访问 Web 域名，还是通过 Chrome 新标签页扩展 iframe 承载，均运行同一套同源 Web PWA 代码，实现界面更新**零扩展商店审核**、纯前端发布**零容器重启**。

```mermaid
flowchart LR
  subgraph Client["客户端（浏览器 / 移动端 PWA）"]
    EXT["Chrome MV3 极薄扩展<br/>newtab.html / popup.html / background.js"]
    WEB["Local-First Web PWA<br/>React 19 + IndexedDB + SW"]
    EXT <-->|"postMessage 双向桥接<br/>KTAB_READY / AUTH / THEME / FAVICON"| WEB
    WEB <-->|"BroadcastChannel('ktab-sync')<br/>同机多标签即时同步"| WEB
  end

  subgraph Edge["宿主机网关"]
    LUCKY["Lucky 反向代理<br/>HTTPS TLS + SSE 透传"]
  end

  subgraph Server["单容器后端 (127.0.0.1:8090)"]
    PB["PocketBase v0.25.9"]
    PUBLIC["pb_public/<br/>Web PWA 静态产物"]
    DB["pb_data/<br/>SQLite WAL + 文件存储"]
    HOOKS["pb_hooks/<br/>安全头 / Passkey / TOTP / fetch-meta"]
    PB --- PUBLIC
    PB --- DB
    PB --- HOOKS
  end

  CF["可选 Cloudflare Worker<br/>海外 L3 抓取兜底"]

  WEB -->|"HTTPS API / SSE"| LUCKY
  EXT -->|"一键收藏直传 PocketBase"| LUCKY
  LUCKY -->|"HTTP 127.0.0.1:8090"| PB
  HOOKS -.->|"国内超时回退<br/>X-Ktab-Secret"| CF
```

---

## 二、`@ktab/shared` 跨包核心契约

位置：[`packages/shared/src/`](../packages/shared/src/)，严格采用 `ES2022` 编译目标（继承 [`tsconfig.base.json`](../tsconfig.base.json)），**零 DOM、零 Chrome API、零 Node 专属依赖**，可在 Web PWA、MV3 Service Worker、Popup 与单元测试环境中无缝复用。

### 2.1 数据模型与集合常量（[`schema.ts`](../packages/shared/src/schema.ts)）

- **同步基类 `SyncEntity`**：所有支持多端同步的记录均包含 `id: string`（15 位 PocketBase 兼容 ID）、`updatedAtMs: number`（最新修改毫秒时间戳）、`deletedAtMs?: number`（软删除 Tombstone 时间戳，未删除为 `undefined` 或 `0`）。
- **核心实体类型**：
  - `GroupRecord`：`id`、`name`、`accent`、`wallpaperUrl?`、`wallpaperFile?`、`sortOrder`、`updatedAtMs`、`deletedAtMs?`
  - `BookmarkRecord`：`id`、`groupId`、`title`、`url`、`environments?: ProjectEnvItem[]`（`id`/`label`/`tone`/`url`/`note?`）、`iconType`（`'brand' | 'uploaded' | 'letter'`）、`iconValue`、`iconFile?`、`accentColor`、`sourceTag`、`subtitle?`、`sortOrder`、`updatedAtMs`、`deletedAtMs?`
  - `WallpaperRecord`：`id`、`name`、`url`、`imageFile?`、`thumbFile?`、`dominantTone?: 'light' | 'dark'`、`updatedAtMs`、`deletedAtMs?`
  - `UserSettingsRecord`：`id`、`appearance: AppearanceConfig`、`engines: CustomSearchEngine[]`、`schemaVersion`、`updatedAtMs`
  - 认证与会话：`PasskeyDevice`（含 `aaguid?`）、`SecuritySettings`、`UserSession`（`authMethod: 'passkey' | 'totp' | 'password' | 'password+totp'`）
  - 离线写队列：`OutboxMutation<TPayload>`（`id`、`collection`、`recordId`、`op: 'upsert' | 'delete'`、`payload`、`updatedAtMs`、`createdAtMs`、`retryCount`、`lastError?`）
- **统一集合常量 `PB_COLLECTIONS`**：`users`、`groups`、`bookmarks`、`wallpapers`、`user_settings`、`passkeys`、`totp_secrets`，确保 Web、Extension 与 Server 集合名 100% 一致。

### 2.2 客户端 ID 与分数索引排序（[`id.ts`](../packages/shared/src/id.ts)）

- **`generatePbId()` / `isValidPbId(id)`**：
  - 基于 Web Crypto `getRandomValues` + **拒绝采样**（`byte < 252`，消除 256 对 36 取模偏差）生成 15 位小写字母数字 ID（`/^[a-z0-9]{15}$/`），离线新建时即具备与 PocketBase 主键完全一致的 ID，避免联网后主键替换导致的外键断裂。
- **`midpointOrder(prev?, next?)` / `rebalanceOrders(items, step?)`**：
  - 默认步长 `SORT_ORDER_STEP = 1000`；
  - 均缺省返回 `1000`；仅 `prev`（尾部追加）返回 `prev + 1000`；仅 `next`（头部插入）返回 `next - 1000`（天然支持 `0` 与负数且无趋零下溢）；两者皆有返回 `low + (high - low) / 2`；
  - 拖拽单次排序仅修改**被拖动那 1 条记录**的 `sortOrder`，不触发整组重排风暴；极端密集插队时可调用 `rebalanceOrders()` 均匀重置。

### 2.3 条目级 LWW + Tombstone 合并引擎（[`sync-merge.ts`](../packages/shared/src/sync-merge.ts)）

- **`isTombstoned(record)`**：兼容 PocketBase 空数字字段返回 `0` 的特性，仅当 `Number.isFinite(deletedAtMs) && deletedAtMs > 0` 时判定为已软删除。
- **`mergeRecordsLWW<T extends SyncEntity>(local, remote, options?)` & `mergeSingleRecordLWW(...)`**：
  - 纯函数、不修改入参、同数组内重复 ID 幂等归并；
  - **并发新增保留**：仅存在于 `local` 或仅存在于 `remote` 的记录全部保留；
  - **软删除防复活（默认 `tombstoneWins: true`）**：只要本地或远端任一方已标记 Tombstone，合并结果保持 Tombstone，并将 `updatedAtMs` 提升至 `Math.max(tomb.updatedAtMs, live.updatedAtMs, tomb.deletedAtMs)`，彻底杜绝离线设备旧编辑或时钟偏移编辑复活已删除数据；
  - **活跃态冲突裁决**：双方均未删除时，`updatedAtMs` 更大者胜出；同毫秒平局由 `remote`（服务端规范态）确定性胜出。
- **`filterActiveRecords(records)`**：过滤 Tombstone 供 UI 渲染。
- **`compactTombstones(records, nowMs?, maxAgeMs?)`**：默认按 `DEFAULT_TOMBSTONE_TTL_MS`（30 天）定期清理过期 Tombstone，始终保留活跃记录与窗口内 Tombstone。
- **`mergeAppearanceOnConflict(...)` & `sanitizeAppearanceReferences(...)`**：当远端 `user_settings.updated_at_ms` 较新但本地 Outbox 存在未冲洗变更时，对 `appearance.folders`（按 `id` + `updatedAtMs` LWW 及 `lastSyncAt` 水位线保留本地新建文件夹）与 `gridPositions` 做字段级无损合并；并在合并远端 `groups` / `bookmarks`（含软删墓碑）后，自动剔除已删分组下的 `folders`、失配或已删的 `bookmarkIds`、孤儿/入夹/跨组移动的 `gridPositions` 以及已删的 `dockBookmarkIds`。

### 2.4 扩展桥接协议、URL/编码、SSRF 网络校验与 HTML 解析（[`bridge.ts`](../packages/shared/src/bridge.ts) / [`url.ts`](../packages/shared/src/url.ts) / [`encoding.ts`](../packages/shared/src/encoding.ts) / [`net.ts`](../packages/shared/src/net.ts) / [`html-meta.ts`](../packages/shared/src/html-meta.ts)）

- **`bridge.ts`**：定义 `KTAB_BRIDGE_CHANNEL = 'ktab-bridge'`、`BRIDGE_MESSAGE_TYPES`（`KTAB_READY`、`KTAB_AUTH_SYNC`、`KTAB_THEME_SYNC`、`KTAB_FETCH_FAVICON_REQ`/`RES`、`KTAB_CAPTURE_TAB_REQ`/`RES`、`KTAB_LIST_TABS_REQ`/`RES`、`KTAB_OPEN_URL`）、强类型联合体 `KtabWebToExtMessage` / `KtabExtToWebMessage`，以及零 DOM 依赖的 `createBridgeMessage`、`isKtab*Message`（含 `payload` 对象结构校验）、`extractOrigin`、`isOriginAllowed`。
- **`url.ts`**：跨 `web`、`extension` 与 `cf-worker` 共享的纯函数与契约常量：
  - `normalizeHttpUrl(raw)` / `isHttpUrl(raw)` / `normalizeBaseUrl(raw)`：协议小写化、`//` 补 `https:`、无协议补 `https://`（兼容 `localhost:5178` / `192.168.x.x:8080`），并**严格拦截 `javascript:` / `vbscript:` / `data:` / `file:` / `ftp:` 等非 HTTP(S) 协议返回空串**；
  - `formatShortHost(url)` / `extractHostname(url)` / `deriveTitleFromUrl(url)`：纯正则解析主机、端口与路径；
  - `deriveFallbackLetters(title, url)` / `deriveDeterministicBadge(urlOrTitle)` / `hashString(str)` / `inferEnvTone(label)`：统一全端 L4 确定性首字徽章、哈希色板与多环境标签色系自动推断（生产→`emerald`、灰度→`amber`、测试→`violet`、开发→`indigo`、本地→`cyan`、其他→`slate`）；
  - `decodeHtmlEntities(input)`：单遍正则解码命名/十进制/十六进制实体，防止 `&amp;lt;` 二次反转义；
  - `PB_FIELD_LIMITS` & `clampText()`：统一 PocketBase 文本列长度上限（`title: 200`、`subtitle: 240`、`url: 2048`、`iconValue: 260_000` 等），以及 `ACCENT_COLOR_PALETTE`、`GROUP_ACCENT_PALETTE`、`PROJECT_ENV_TONES`。
- **`encoding.ts`**：纯 ES2022 查表法 `bytesToBase64` / `base64ToBytes` / `bytesToBase64Url` / `base64UrlToBytes`、`parseBase64DataUrl`、`dataUrlToBlob`（同时兼容 `;base64` 与百分号编码/UTF-8 `data:image/svg+xml,...`，强制校验 `<svg` 根节点与 `<= 256KB` 上限）及 `mimeToIconFilename`（精确映射 `svg`/`webp`/`png`/`ico`/`jpg`/`gif`/`avif`，避免 `nosniff` 下扩展名失配裂图）。
- **`net.ts`**：纯 ES2022 `parseHttpUrl`、IPv4 混淆表示解析（十进制整数/十六进制/八进制/短写）+ Tailscale `100.64.0.0/10` 等私网段阻断、基于 RFC 4291 `2000::/3` Global Unicast 的 8×16-bit IPv6 完整展开校验（覆盖 `::1`、`::ffff:*`、`fd0::1`、`fe8::1`、`fc00::/7`、`fe80::/10`、`2001:db8::/32`、`2002::/16` 6to4）、`validateSafePublicUrl`、`isPrivateOrIntranetUrl` 与拒绝非 HTTP 伪协议的 `resolveRelativeHttpUrl`。
- **`html-meta.ts`**：统一 `<head>` 提前截断（`</head>` 即停）、属性顺序无关的 `<title>` / `og:title` 提取与高分 Favicon 候选排序器 `extractHtmlMeta`（SVG > `apple-touch-icon` > 高分 WebP/PNG > `.ico`）。

---

## 三、Web 端 Local-First 持久化与多端同步链路

### 3.1 双层本地存储（[`packages/web/src/db/localDb.ts`](../packages/web/src/db/localDb.ts) + [`useWorkspacePersistence.ts`](../packages/web/src/hooks/useWorkspacePersistence.ts)）

1. **0ms 同步首屏快映（`localStorage` `ktab_fast_snapshot_v1`）**：
   - 应用首帧渲染前同步调用 `readFastSnapshot()` 填充 React 初始 State，实现真正 0ms 白屏直出；
   - 写入前经 `trimForFastSnapshot()` 剥离超过 `180KB` 的 `data:` 内联大图及临时 `blob:` URL，防止撑爆 `localStorage` 5MB 配额（原高清 WebP 数据完整保存在 IndexedDB）。
2. **完整异步持久化（IndexedDB `ktab_local_v1`）**：
   - 包含 6 张 ObjectStore：`groups`、`bookmarks`、`wallpapers`、`settings`、`outbox`、`meta`；
   - 首屏挂载后异步调用 `hydrateWorkspaceFromDb()` 恢复高清 WebP 壁纸与图标；
   - **`dbHydrated` 门控红线**：只有在 IndexedDB 异步水合完成（`dbHydrated === true`）之后才允许触发写回，严禁启动初期用不完整的初始状态或快映覆盖库内完整 WebP 数据；
   - **按脏表差异化落盘（`DirtyStoreFlags`）+ 500ms 防抖 + `pagehide` 兜底**：通过引用对比追踪本次实际发生变更的 ObjectStore（`groups` / `bookmarks` / `wallpapers` / `settings`），例如仅切换 `activeGroupId` 时**只更新 `settings` 单条记录**，绝不清空重写全量书签或数 MB 的自定义壁纸库；`clearAllLocalData()` 在单事务内原子清空全部 6 张表。

### 3.2 实时同步引擎（[`packages/web/src/sync/syncEngine.ts`](../packages/web/src/sync/syncEngine.ts) + [`useWorkspaceSync.ts`](../packages/web/src/hooks/useWorkspaceSync.ts)）

`KtabSyncEngine` 协调 4 条同步通道，在未登录或节点不可达时自动降级为纯本地离线模式（0 报错、完整可用）：

1. **离线 Outbox 队列与 300ms 防抖冲洗**：
   - 本地任何增删改均立即更新 UI 状态并写入 IndexedDB `outbox`；
   - 联网状态下经 300ms 防抖批量调用 `flushOutbox()`；
   - 对每条记录使用 `upsertPbRecord()`：合法 15 位 ID 先尝试 `update(id, form)`，遇到 `404` 时携带同 `id` 执行 `create(form)`；通过 `PB_FIELD_LIMITS` 对标题/副标题/URL 做长度夹紧防止超长页面标题触发 HTTP 400 卡死队列；内联 `data:` 图像自动转为 `FormData` 文件字段并按 `mimeToIconFilename(blob.type)` 赋予真实后缀上传（若为超长/损坏未转文件 `data:` URI 则安全回退 `letter` 首字徽章，绝不拦腰截断）；`user_settings` 并发冲突时通过 `mergeAppearanceOnConflict` 字段级合并并在增量拉取与 SSE 归并后执行 `sanitizeAppearanceReferences` 清洗孤儿引用；
   - `deleted_at_ms` 未删除时统一写 `0`（绝不传 `null`），软删除写当前毫秒时间戳；首次登录全量拉取时统一走 `mergeRecordsLWW` 并自动为离线新建且远端尚不存在的本地卡片补齐 Outbox 推送，同时正确传播最后一张自定义壁纸的删除状态。
2. **增量拉取（Incremental Pull）**：
   - 读取 `meta.lastSyncAtMs`，以 `filter: "updated_at_ms > ${lastSyncAt}"` 拉取远端增量（首次全量），调用 `@ktab/shared` 的 `mergeRecordsLWW` 与本地状态合并，并用 `compactTombstones` 定期清理过期墓碑。
3. **PocketBase SSE 实时订阅**：
   - 订阅 `groups`、`bookmarks`、`wallpapers`、`user_settings` 的 `*` 实时事件流，跨设备增删改在毫秒级推送并经 LWW 归并到当前视图；监听浏览器 `online` 事件在断网恢复后自动补拉补推。
4. **同机多标签页广播（`BroadcastChannel('ktab-sync')`）**：
   - 本地变更落库后向同源其他打开的新标签页广播状态变更，无需往返服务端即可保持多标签即时一致；接收广播合并时通过 `applyingRemoteRef` 锁避免回环写入。

---

## 四、4 级 Favicon 与站点标题抓取瀑布流

实现位置：[`packages/web/src/icons/iconResolver.ts`](../packages/web/src/icons/iconResolver.ts)（`resolveSiteMetaAndIcon`），遵循 **「本地零延迟优先 → 扩展内网能力 → 服务端公网兜底 → 确定性兜底徽章」** 的 4 级瀑布流：

```mermaid
flowchart TD
  Start["用户输入 URL / 快捷收藏"] --> L1{"L1 离线官方品牌库<br/>116 个精选原版 SVG/PNG/ICO<br/>O(1) 索引 + 域名/词边界相关性打分"}
  L1 -->|"0ms 命中"| Done1["iconType='brand'<br/>sourceTag='L1 品牌库'"]
  L1 -->|"未命中"| L2{"L2 Chrome 扩展双速高清桥接<br/>KTAB_FETCH_FAVICON_REQ<br/>data:image + <head>/manifest 高清升级 + /_favicon/ 哨兵去灰地球"}
  L2 -->|"SVG 无损保留 / 位图压缩 WebP <=256px"| Done2["iconType='uploaded'<br/>sourceTag='L2 扩展缓存 / L2 内网抓包'"]
  L2 -->|"未安装扩展或未命中"| CheckNet{"是否为私网/内网地址?"}
  CheckNet -->|"是私网 IP / .local / localhost"| L4
  CheckNet -->|"公网地址且已配置 serverUrl"| L3{"L3 PocketBase 云端抓取<br/>POST /api/ktab/fetch-meta<br/>(<head> + manifest 512px 多候选探测，超时回退 CF Worker)"}
  L3 -->|"SVG 无损保留 / 位图压缩 WebP <=256px"| Done3["iconType='uploaded'<br/>sourceTag='L3 云端兜底'"]
  L3 -->|"失败或无图标"| L4["L4 确定性首字徽章<br/>deriveFallbackLetters + 哈希色板<br/>sourceTag='L4 首字徽章'<br/>（支持编辑器内 Ctrl+V 贴图）"]
```

- **高清图标择优与客户端压缩规范（`compressImageToWebP`）**：
  - 优先提取站点 `<head>` 与 `manifest.webmanifest` 中的彩色矢量 `image/svg+xml`（**无损原样保留矢量 DataURL，严禁经 `<canvas>` 栅格化降级**）、`180×180` `apple-touch-icon` 及 `192×192` / `512×512` PWA 高清大图（自动降权纯黑剪影 `mask-icon` 与 `purpose="monochrome"`，惩罚 `<=32px` 标签栏小图）；
  - 位图站点图标统一压缩为 Retina 高清 WebP，最大边长 **`<= 256px`**（quality `0.92`，使用 `Math.min(1, 256 / maxDim)` 绝不放大低分原图）；
  - 用户上传自定义壁纸压缩为全尺寸 WebP（`<= 1920px`）+ 列表缩略图（`480px`）；
  - 同步给扩展用于 0ms 防白屏的极小模糊预览图压缩至 `64px` WebP。
- **扩展端双速抓图与直传**：Chrome 扩展在「快捷收藏」已开标签页列表走零网络快速预览，在保存 Link、右键「收藏到 ktab」和 Popup 场景下自动对 `<128px` 标签栏小图执行同源高清升级（`3400ms` 总探测预算）并输出 `<= 256px` WebP（或 `<= 256KB` 无损 SVG）直传 PocketBase（详见 [`04-extension-and-bridge.md`](./04-extension-and-bridge.md)）。L3 云端兜底仅采纳服务端已校验魔数的非空 `iconDataUrl`（无真实图标时直接回退 L4 首字徽章），且 [`BookmarkIcon.tsx`](../packages/web/src/components/BookmarkIcon.tsx) 内置 `onError` 自动回退首字徽章杜绝裂图。
