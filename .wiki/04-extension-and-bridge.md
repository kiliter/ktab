# 04 · Chrome MV3 极薄扩展与双向桥接规范

> 导航：[Wiki 首页](./README.md) · [总架构与同步](./01-architecture-and-sync.md) · [UI/UX 与性能预算](./02-ui-ux-and-performance.md) · [服务端与安全](./03-server-auth-and-deploy.md) · [踩坑与红线库](./05-pitfalls-and-anti-patterns.md) · [ADR 决策档案](./06-adr-decisions.md)

`packages/extension`（`@ktab/extension`）采用 **Chrome Manifest V3 极薄宿主壳（Ultra-Thin Shell）** 架构：扩展本身不包含重型 React UI 或复杂业务逻辑，仅承担四项原位浏览器能力：

1. **0ms 防白屏新标签页宿主**：通过全屏 `<iframe>` 加载自托管的同源 `ktab` Web PWA，避免每次前端发版都要重新审核/手动重装扩展。
2. **安全权限委托**：显式向 `<iframe>` 委托 WebAuthn Passkey 与剪贴板能力，确保 Bitwarden 扩展、Touch ID / Face ID / Windows Hello / YubiKey 零阻碍工作。
3. **L2 双速高清图标与内网抓包通道**：在扩展 Service Worker 内统一兼容 Discourse 动态 `data:image/...`、HTTP 内网无混合内容阻断转码、Chrome `/_favicon/` 哨兵去灰地球缓存，并在保存节点时自动抓取站点 `<head>` / `manifest.webmanifest` 中的 `SVG` / `180×180` `apple-touch-icon` / `512×512` 高清大图。
4. **免二次登录一键收藏**：借助双向 `postMessage` 自动同步的 PocketBase 登录态与分组列表，通过 Popup 弹窗与页面右键菜单一键收藏当前页，并直传 PocketBase 实时 SSE 广播至全端设备。

---

## 一、目录结构与构建产出

源码与静态资源全部位于 [packages/extension/](../packages/extension/)：

| 路径 | 职责 |
| :--- | :--- |
| [public/manifest.json](../packages/extension/public/manifest.json) | Chrome Manifest V3 清单（最小权限集 + `newtab` 覆盖 + SW + Popup） |
| [public/newtab.html](../packages/extension/public/newtab.html) | 极简新标签页宿主 HTML（含 `#ktab-backdrop`、全屏 `#ktab-frame`、离线/未配置玻璃浮层） |
| [public/popup.html](../packages/extension/public/popup.html) | 浅色光学玻璃风格一键收藏 Popup 页面 |
| [public/icons/](../packages/extension/public/icons/) | `icon-16.png` / `32` / `48` / `128`，与 [KtabLogo.tsx](../packages/web/src/components/KtabLogo.tsx) 几何 `K` 琥珀折片一致 |
| [scripts/generate-icons.py](../packages/extension/scripts/generate-icons.py) | 基于 Pillow 8x/16x 超采样抗锯齿生成 4 档 PNG 图标脚本 |
| [scripts/build.mjs](../packages/extension/scripts/build.mjs) | `esbuild` 打包脚本（`chrome120` + ESM + 压缩），将 `public/` 与 3 个入口输出至 `dist/` |
| [src/newtab/newtab.ts](../packages/extension/src/newtab/newtab.ts) | 0ms 双层防白屏绘制、iframe 生命周期、双向 `postMessage` 桥接、离线看门狗 |
| [src/background.ts](../packages/extension/src/background.ts) | MV3 Service Worker：右键菜单注册与一键收藏、L2 图标抓取、活动标签页抓取、`flashBadge` 徽章状态 |
| [src/popup/popup.ts](../packages/extension/src/popup/popup.ts) | Popup 交互逻辑：自动读取当前标签页与 `/_favicon/`、拉取/刷新分组、可选环境标签与 WebP 直传 |
| [src/image.ts](../packages/extension/src/image.ts) | `captureFaviconL2` 双速高清管道（`data:image` 解码、魔数嗅探、哨兵去默认灰地球、`<128px` 自动探测 `<head>`/`manifest` 大图、无损 SVG 保留 + `<=256px @ 0.92` WebP 压缩） |
| [src/pocketbase.ts](../packages/extension/src/pocketbase.ts) | PocketBase REST 直传客户端（`groups` 查询 + `bookmarks` `multipart/form-data` 创建） |
| [src/storage.ts](../packages/extension/src/storage.ts) | `chrome.storage.local` 强类型封装、`normalizeBaseUrl` 严格协议校验、`isHttpUrl` / `toErrorMessage` |
| [src/messages.ts](../packages/extension/src/messages.ts) | 扩展内部页面（`newtab`/`popup`）与 Service Worker 间的 `chrome.runtime` 消息契约 |
| [src/chrome-types.d.ts](../packages/extension/src/chrome-types.d.ts) | 自包含轻量 MV3 Chrome API 类型声明（离线编译不强依赖 `@types/chrome`） |

构建命令与产出：

```bash
pnpm --dir /Volumes/Extend/ktab run build:ext
# 等价于：tsc -p packages/extension/tsconfig.json --noEmit && node packages/extension/scripts/build.mjs && node scripts/pack-extension-zip.mjs
```

`packages/extension/dist/` 为完整解包目录，同时由 [`scripts/pack-extension-zip.mjs`](../scripts/pack-extension-zip.mjs)（纯 Node PKZIP 编码器，零宿主机 `zip` 命令依赖）自动生成同源静态包 `/ktab-extension.zip` 打入 Docker 镜像与 OTA 热更新包，供网页端右上角 **「扩展」** 按钮（[`ExtensionGuideModal.tsx`](../packages/web/src/components/ExtensionGuideModal.tsx)）直接从自有服务器毫秒级下载（零 GitHub 依赖）。

---

## 二、Manifest V3 权限设计（最小权限原则）

在 [public/manifest.json](../packages/extension/public/manifest.json) 中，扩展仅申请 4 个核心权限与 1 个按需可选主机权限：

| 字段 | 值 | 用途与安全边界 |
| :--- | :--- | :--- |
| `permissions` | `["favicon", "activeTab", "tabs", "contextMenus", "storage"]` | `favicon` 读 Chrome 本地 `/_favicon/` 缓存；`activeTab` 读取当前页；`tabs` 支持在 `ktab`「收藏」弹窗通过 `KTAB_LIST_TABS_REQ` 直接列出当前窗口全部已打开的真实网页标签页并一键批量保存到分组；`contextMenus` 注册右键收藏；`storage` 持久化地址、同步登录态与壁纸防白屏缓存 |
| `host_permissions` | `["http://*/*", "https://*/*"]` | 允许扩展 MV3 Service Worker 免 CORS / 免 HTTPS 混合内容阻断抓取内网 HTTP/SSO 页面与 Cloudflare 防护站点的 `<head>`、`manifest.webmanifest`、`180×180` `apple-touch-icon` 与 `512×512` 高清大图 |
| `chrome_url_overrides` | `{ "newtab": "newtab.html" }` | 接管新标签页入口 |
| `background` | `{ "service_worker": "background.js", "type": "module" }` | MV3 事件驱动型 ESM Service Worker |
| `action` | `{ "default_popup": "popup.html", "default_title": "收藏当前页到 ktab" }` | 工具栏一键收藏 Popup |

> 后端同源策略配合：服务端 [main.pb.js](../packages/server/pb_hooks/main.pb.js) 必须下发 `Content-Security-Policy: frame-ancestors 'self' chrome-extension://*`，允许扩展安全嵌入的同时阻止任意第三方站点劫持嵌入。

---

## 三、New Tab 宿主核心机制

### 1. 0ms 双层防白屏（Anti-Flash Backdrop）

新标签页打开瞬间若直接等待远程 `<iframe>` 渲染会产生明显白屏闪烁。`newtab.ts` 采用 **同步镜像 + 异步权威** 双层零白屏方案：

1. **Web 侧生成缩略图**（[useExtensionBridgeSync.ts](../packages/web/src/hooks/useExtensionBridgeSync.ts)）：
   - 仅当 `isRunningInExtensionHost()` 为 `true` 时触发（普通浏览器标签页直接跳过，0 开销）。
   - 壁纸切换时先查内存 `Map` 缓存；未命中则延迟 `700ms` 空闲时通过 `generateAntiFlashBlurThumb()` 生成极小的 `64px` WebP 模糊缩略图 DataURL，经 `KTAB_THEME_SYNC` 发给宿主。
2. **宿主侧双写缓存**（[newtab.ts](../packages/extension/src/newtab/newtab.ts)）：
   - 收到 `KTAB_THEME_SYNC` 后同时写入 `chrome.storage.local`（`ktab_theme_cache`）与扩展同源 `window.localStorage`（`ktab_ext_theme_mirror_v1`）。
3. **下次开页 0ms 瞬时上色**：
   - `newtab.ts` 模块顶层立即同步执行 `paintAntiFlashBackdrop(readSyncThemeMirror())`，在浏览器首帧绘制前就把 `#ktab-backdrop` 涂成上次壁纸底色 + 64px 模糊缩略图（`filter: blur(22px) saturate(1.08); transform: scale(1.06)`）。
   - 随后异步 `readExtensionState()` 对齐 `chrome.storage.local` 权威值。
   - `<iframe id="ktab-frame">` 初始 `opacity: 0`，直到收到合法同源的 `KTAB_READY` 才添加 `.ready` 类，以 `240ms cubic-bezier(0.22, 1, 0.36, 1)` 平滑淡入。

### 2. 绝不抢占 Chrome Omnibox 焦点

- `newtab.html` 与 `newtab.ts` **严禁**对 `#webapp-url-input` 或 `#ktab-frame` 调用 `.focus()`，也不在 `<input>` 上写 `autofocus`。
- 新开标签页时，用户键入网址或搜索词始终留在 Chrome 地址栏（Omnibox）。

### 3. Passkey / Bitwarden / 剪贴板权限委托

[public/newtab.html](../packages/extension/public/newtab.html) 的 `<iframe>` 显式声明：

```html
<iframe
  id="ktab-frame"
  title="ktab"
  allow="publickey-credentials-get *; publickey-credentials-create *; clipboard-read; clipboard-write"
  referrerpolicy="strict-origin-when-cross-origin"
></iframe>
```

- `publickey-credentials-get *` 与 `publickey-credentials-create *` 是跨源 `<iframe>` 内调用浏览器原生 WebAuthn（macOS Touch ID、Windows Hello、YubiKey）的硬性前置条件，**严禁删除**。
- **独立顶层同源小窗穿透 Chrome 扩展隔离唤起 Bitwarden 插件**：由于 Chromium 严禁第三方密码器扩展（如 Bitwarden / 1Password 浏览器插件）向 `chrome-extension://` 顶层页面及其子 `<iframe>` 注入 Content Script，[`passkeyClient.ts`](../packages/web/src/auth/passkeyClient.ts) 在检测到 `isRunningInExtensionHost() === true` 时自动通过 [`passkeyPopupBridge.ts`](../packages/web/src/auth/passkeyPopupBridge.ts) 打开居中独立顶层同源小窗 [`PasskeyPopupWindow.tsx`](../packages/web/src/components/auth/PasskeyPopupWindow.tsx)（URL 仅带随机 `nonce` 零凭据泄漏），让 Bitwarden 插件在纯 `http(s)://` 顶层窗口 100% 注入唤起，验证成功后通过同源 `window.opener.postMessage` 穿透 Chrome 三方存储分区回传会话/设备并自动关闭小窗。
- `clipboard-read; clipboard-write` 保证工作台内一键复制环境链接与 `Ctrl+V` 贴图上传图标正常工作。

### 4. 未配置与离线兜底浮层

- 本地开发默认提示与快捷按钮统一指向 **`http://localhost:5178`**（严禁使用 `5173` / `5174`）及 **`http://localhost:8090`**（避免使用 `127.0.0.1:8090` 触发浏览器 WebAuthn `This is an invalid domain.` 限制）。
- 若尚未配置 `webAppUrl`，直接展示浅色光学玻璃配置卡片。
- 若已配置地址，启动双阶段看门狗并在 `pagehide` 时通过 `clearWatchdogs()` 清理：
  - `2.4s` 未收到 `KTAB_READY`：右下角显示轻量的 `配置 ktab 地址` 浮标。
  - `8.5s` 仍未就绪：展开离线/重连浮层，展示当前 URL 提示并提供 `重试连接` 或一键切换地址；一旦远端恢复并发送 `KTAB_READY`，浮层立即自动收起。

---

## 四、双向 `postMessage` 桥接协议与安全校验

协议契约单一真相源位于 [packages/shared/src/bridge.ts](../packages/shared/src/bridge.ts)（`KTAB_BRIDGE_CHANNEL = 'ktab-bridge'`），Web 端客户端实现见 [packages/web/src/bridge/extensionBridge.ts](../packages/web/src/bridge/extensionBridge.ts)，扩展宿主实现见 [packages/extension/src/newtab/newtab.ts](../packages/extension/src/newtab/newtab.ts)。

```mermaid
sequenceDiagram
  autonumber
  participant Web as ktab Web PWA (iframe)
  participant Host as newtab.ts (Extension Host)
  participant SW as background.ts (MV3 SW)
  participant PB as PocketBase Server

  Host->>Host: 0ms 读取 localStorage 镜像绘制防白屏底图
  Host->>Web: 加载 webAppUrl (不抢 Omnibox 焦点)
  Web->>Host: KTAB_READY
  Host->>Host: 取消看门狗 + iframe opacity 淡入
  Web->>Host: KTAB_AUTH_SYNC { serverUrl, token, userId, groups }
  Host->>Host: 校验 isHttpUrl + normalizeBaseUrl 后存入 chrome.storage.local
  Web->>Host: KTAB_THEME_SYNC { bgColor, blurThumbDataUrl, dominantTone }
  Host->>Host: 同步更新防白屏底图 + localStorage/chrome.storage 双写
  Web->>Host: KTAB_FETCH_FAVICON_REQ { requestId, url, size, allowIntranetFetch }
  Host->>SW: chrome.runtime.sendMessage(EXT_FETCH_FAVICON)
  SW->>SW: /_favicon/ 或内网 Cookie 抓取 + OffscreenCanvas WebP 压缩
  SW-->>Host: { ok, dataUrl, title, source }
  Host-->>Web: KTAB_FETCH_FAVICON_RES (指定 targetOrigin)
  Note over SW,PB: 右键菜单 / Popup 直接复用同步态 POST /api/collections/bookmarks/records
  SW->>PB: multipart/form-data (含 WebP icon_file)
  PB-->>Web: SSE 实时推送新书签到全端设备
```

### 消息协议矩阵

| 消息 `type` | 方向 | Payload 核心字段 | 行为说明 |
| :--- | :--- | :--- | :--- |
| `KTAB_READY` | Web → Ext | `{ version?, readyAtMs? }` | 通知宿主页面就绪，触发淡入与清除超时看门狗 |
| `KTAB_AUTH_SYNC` | Web → Ext | `{ serverUrl, token \| null, userId \| null, email?, displayName?, groups? }` | 同步/清空登录态与分组摘要，实现 Popup 与右键菜单免二次登录 |
| `KTAB_THEME_SYNC` | Web → Ext | `{ bgColor, blurThumbDataUrl?, dominantTone?, wallpaperUrl? }` | 缓存 64px 模糊 WebP 缩略图与底色，供下次 0ms 防白屏 |
| `KTAB_FETCH_FAVICON_REQ` | Web → Ext | `{ requestId, url, size?, allowIntranetFetch?, fallbackFavIconUrl? }` | 请求 L2 高清图标（及可选内网标题）抓取，支持传入标签页 `fallbackFavIconUrl` 基线 |
| `KTAB_FETCH_FAVICON_RES` | Ext → Web | `{ requestId, url, ok, dataUrl?, title?, source?, error? }` | 返回无损 SVG 或 `<=256px` 高清 WebP DataURL 与来源标识（`chrome-favicon` / `intranet-fetch`） |
| `KTAB_LIST_TABS_REQ` | Web → Ext | `{ requestId }` | 请求当前浏览器窗口全部已打开的 `http(s)` 标签页（供 `QuickCaptureModal` 渲染） |
| `KTAB_LIST_TABS_RES` | Ext → Web | `{ requestId, ok, tabs?, error? }` | 返回已开标签页列表，其 `favIconUrl` 已由扩展 SW 预转为安全的 `data:image/...` DataURL |
| `KTAB_CAPTURE_TAB_REQ` | Web → Ext | `{ requestId }` | 请求当前浏览器活动标签页信息 |
| `KTAB_CAPTURE_TAB_RES` | Ext → Web | `{ requestId, ok, title?, url?, faviconDataUrl?, error? }` | 返回当前活动标签页标题、URL 与图标 |
| `KTAB_OPEN_URL` | Web → Ext | `{ url, openInNewTab?, active? }` | 由扩展宿主通过 `chrome.tabs.create`（或当前窗口跳转）安全打开 `http(s)` 链接 |

### 双向纵深安全校验清单

| 防线层级 | 校验实现位置 | 强约束规则 |
| :--- | :--- | :--- |
| **宿主收消息校验** | [newtab.ts](../packages/extension/src/newtab/newtab.ts) | ① `event.source === frameEl.contentWindow`；② `@ktab/shared` `isOriginAllowed(event.origin, currentWebAppUrl)`；③ `isKtabWebToExtMessage(event.data)` |
| **宿主发消息校验** | [newtab.ts](../packages/extension/src/newtab/newtab.ts) | 使用 `extractOrigin(currentWebAppUrl)` 作为精确 `targetOrigin`，严禁使用 `'*'` |
| **Web 收消息校验** | [extensionBridge.ts](../packages/web/src/bridge/extensionBridge.ts) | ① `event.source === window.parent`；② `event.origin` 必须以 `chrome-extension://` 或 `moz-extension://` 开头；③ `isKtabExtToWebMessage(event.data)` |
| **SW 运行时消息校验** | [background.ts](../packages/extension/src/background.ts) | 校验 `sender.id === chrome.runtime.id` + `isExtensionRuntimeRequest(message)` |
| **URL 协议纵深校验** | [storage.ts](../packages/extension/src/storage.ts) & [newtab.ts](../packages/extension/src/newtab/newtab.ts) | `KTAB_AUTH_SYNC` 写入前双重校验 `isHttpUrl` + `normalizeBaseUrl`；`normalizeBaseUrl` 使用 `EXPLICIT_NON_HTTP_SCHEME_RE` 显式拦截 `javascript:` / `data:` / `file:` / `ftp:` 等非 `http(s)` 协议；`saveAuthState` 再次复核拒绝非法 `serverUrl` 落盘 |

---

## 五、L2 图标抓包、Popup 与右键菜单直传链路

### 1. L2 双速高清图标抓取与 WebP 压缩管道（[image.ts](../packages/extension/src/image.ts)）

`captureFaviconL2()` 按场景区分 **快速预览模式**（`allowHostFetch: false`，供 `handleListOpenTabs` 并发转换已开标签页 `16×16` 列表小图标，`<20ms` 零网页抓取）与 **高清保存模式**（`allowHostFetch: true`，供快捷收藏落库、地址输入解析、Popup 与右键菜单保存，先 0ms 读取 `/_favicon/` 作为保底基线，再以 `3400ms` 总截止时间约束网络探测，严格小于前端 `4500ms` 桥接超时；所有远端下载均通过 `Content-Length` 预检 + `ReadableStream` 分块限流读取，超限立即 `reader.cancel()`）：

1. **实时标签页基线（`fallbackFavIconUrl` / 已开标签反查）**：
   - 同时支持标准 `http(s)://` 图标与 Discourse（如 `linux.do`）`<canvas>` 动态生成的 `data:image/png;base64,...` / 内联 `data:image/svg+xml,...`（通过 `dataImageUriToBlob` 解码）；
   - 通过 `sniffImageMimeFromBytes` 对响应字节做魔数嗅探（PNG / WebP / JPEG / GIF / ICO / AVIF / `<svg`），自动纠正内网 Tomcat/Nginx 将 `.ico` 标为 `application/octet-stream` 的问题，并**严格拦截 `<!DOCTYPE html>` / `<html` 登录跳转页或 Cloudflare 403 质询页伪装成图片**。
2. **低于 `128×128` 自动高清大图升级（`probeHighResSiteIcons`）**：
   - 在 `allowHostFetch: true` 保存节点时，使用 `measureImageBlobMinDim` 测量当前候选图标真实像素尺寸；只要 `< 128px`（例如浏览器标签栏常见的 `16×16` / `32×32` 缩略图），立即携带站点 Cookie 流式读取目标页 `<head>`（读到 `</head>` 或满 `120KB` 立即断流）；
   - 调用 `@ktab/shared` 的 `extractHtmlMeta()` 与 `extractManifestIconCandidates()`，按清晰度打分择优抓取**彩色矢量 `SVG`（无损无限清晰）→ `manifest.webmanifest` `512×512` / `192×192` 高清图标 → `180×180` `apple-touch-icon` → 站点根目录 `/apple-touch-icon.png`**（同时自动降权纯黑单色剪影 `mask-icon` 与 `purpose="monochrome"`），选取解码尺寸最大的真高清原图。
3. **Chrome 本地 `/_favicon/` 哨兵去灰地球缓存 + SPA 根路径二次命中**：
   - Chrome 原生 `/_favicon/?pageUrl=...` 在缓存未命中时仍返回 `200 OK` 的内置灰色线框地球 PNG；`fetchRealChromeCachedFavicon` 通过请求不存在域名哨兵 `https://ktab-nonexistent-favicon-sentinel.invalid/` 缓存默认灰地球字节签名，并用 `areBytesIdentical` 100% 剔除假阳性灰地球；
   - 若内网 SPA 子路由（如 `http://dtf.js.cmcc:32101/ai-dmp/...`）未命中 `/_favicon/`，自动回退查询同源根路径 `${origin}/` 命中主站缓存图标。
4. **无损矢量保留与 Retina WebP 压缩（`<=256px`）**：
   - 矢量 `image/svg+xml`（体积上限 `<= 256KB`，头部嗅探窗口 `1024B`）**原样无损输出 DataURL，严禁送入 Canvas 栅格化**；
   - 位图通过 `createImageBitmap` + `OffscreenCanvas`（开启 `imageSmoothingQuality = 'high'`，`Math.min(1, 256 / maxDim)` 绝不放大低分小图）压缩为 `<= 256px` 的高清 `image/webp`（quality `0.92`）。

### 2. 右键菜单与 Popup 免二次登录直传（[background.ts](../packages/extension/src/background.ts)、[popup.ts](../packages/extension/src/popup/popup.ts)、[pocketbase.ts](../packages/extension/src/pocketbase.ts)）

- **右键菜单**：`chrome.runtime.onInstalled` 注册 `收藏到 ktab`（支持 `page` 与 `link` 上下文）。若尚未同步登录态，自动打开 `newtab.html` 引导单次登录；已同步则抓取图标并直传 PocketBase，使用 `flashBadge()` 闪烁绿标 `OK` 或红标 `!`。
  - **定时器防覆盖**：`flashBadge()` 通过 `badgeClearTimers: Map<string, ReturnType<typeof setTimeout>>` 按 `tabId`（或 `__global__`）管理清理定时器，连续多次收藏时先 `clearTimeout` 旧定时器，避免前一次的 2.6s 定时器提前抹掉最新状态徽章。
- **Popup 弹窗**：
  - 打开即从本地缓存瞬时渲染分组列表，并将 `captureFaviconL2()` 与 `fetchPocketBaseGroups()` 解耦为独立异步流水线（提交时若抓图未完则通过 `Promise.race` 最多等待 `1500ms`，防止秒点提交丢失高清图标）。
  - 支持编辑 Link 标题、选择分组（自动记住 `lastGroupId`）与填写可选环境标签（直接复用 `@ktab/shared` `inferEnvTone` 自动推断色系，零手动颜色选择下拉框）。
- **PocketBase 记录格式**：`createPocketBaseBookmark()` 全面复用 `@ktab/shared` 的 `generatePbId()`、`midpointOrder()`、`mimeToIconFilename(blob.type)`、`deriveDeterministicBadge()`、`formatShortHost()` 与 `PB_FIELD_LIMITS`；若新账号尚无任何分组则自动创建合法 15 位 ID 的默认分组「常用工作台」；当已作为二进制 `icon_file` 上传图标时，`icon_value` 置空避免双份冗余存储。
