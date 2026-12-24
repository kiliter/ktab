# 06 · 架构与交互决策记录（ADR）

> 本文档按 ADR（Architecture Decision Record）格式沉淀 `ktab` 核心架构、认证安全、产品交互与工程约束的决策依据、被否决方案及演进边界。后续新增或推翻任何重大选型时，必须在本文件末尾按编号顺序追加新的 ADR（参考 [AGENTS.md](../AGENTS.md)）。

---

## 决策总览索引

| 编号 | 决策主题 | 状态 | 核心结论 |
| :--- | :--- | :--- | :--- |
| [ADR-001](#adr-001--极薄-chrome-mv3-扩展壳--同源-web-pwa-主应用) | 极薄 Chrome MV3 扩展壳 + 同源 Web PWA 主应用 | 已锁定 | 扩展仅做 `newtab` 0ms 壳 + Popup/右键抓取，业务逻辑全在 Web PWA |
| [ADR-002](#adr-002--单容器-pocketbase--宿主机既有-lucky-反代禁内置-caddy) | 单容器 PocketBase + 宿主机既有 Lucky 反代 | 已锁定 | 单容器仅绑定 `127.0.0.1:8090`，绝不内置 Caddy |
| [ADR-003](#adr-003--local-first-本地优先--条目级-lww--tombstone-同步) | Local-First 本地优先 + 条目级 LWW + Tombstone | 已锁定 | `localStorage` 0ms 快照 + IndexedDB + 15 位 ID + 分数排序 + 软删防复活 |
| [ADR-004](#adr-004--4-级-favicon-与元数据瀑布流--客户端-webp-压缩) | 4 级 Favicon 与元数据瀑布流 + 客户端 WebP 压缩 | 已锁定 | L1 本地品牌库 → L2 扩展 `/_favicon/` → L3 服务端/CF Worker → L4 首字徽章 |
| [ADR-005](#adr-005--无下拉框标准-webauthn-passkey--aaguid-自动识别--纯-totp禁-email-otp) | 无下拉框 Passkey + AAGUID + 纯 TOTP | 已锁定 | 严禁 `authenticatorAttachment` 与手动平台下拉框，彻底移除 Email OTP |
| [ADR-006](#adr-006--多环境入口采用-portaled-垂直列表-hud禁卡片内斜切坍缩) | 多环境采用 Portaled 垂直列表 HUD | 已锁定 | 悬停在 `document.body` 展开 `EnvHudPopover`，废除卡片内斜切/坍缩与角标 |
| [ADR-007](#adr-007--高透亮色光学玻璃--原版无篡改图标) | 高透亮色光学玻璃 + 原版无篡改图标 | 已演进（见 ADR-011） | 原版图标禁令永久保留；透明玻璃材质于 v1.1.0 演进为 18K 香槟烫金实体材质 |
| [ADR-008](#adr-008--左上角纯本地节假日日历禁-icloud-日历同步) | 左上角纯本地节假日日历 | 已锁定 | 仅提供法定节假日/调休/农历/节气，移除 iCloud 同步 |
| [ADR-009](#adr-009--持久双缓冲-gpu-壁纸池--零离屏滤镜渲染管线) | 持久双缓冲 GPU 壁纸池 + 零离屏滤镜管线 | 已锁定 | 废除 `clip-path`/`mix-blend-mode`/卡片 `blur`/`drop-shadow`，锁定 60/120fps |
| [ADR-010](#adr-010--本地开发与调试端口统一固定为-5178禁-5173) | 本地开发端口统一固定为 `5178` | 已锁定 | 全仓禁用默认 `5173`，统一固定 `http://localhost:5178` |
| [ADR-011](#adr-011--放弃透明毛玻璃材质全面升级高定-18k-香槟烫金实体卡片体系) | 放弃透明毛玻璃，全面升级 18K 香槟烫金实体材质 | 已锁定 | 前景全面 `backdrop-filter: none`，亮态珠光白瓷+暗态哑光曜石黑 + 18K 烫金流光 |
| [ADR-012](#adr-012--容器内轻量-entrypointsh-进程守护--pb_dataota-持久化原子在线热更新免-dockersock) | 容器内轻量 `entrypoint.sh` 守护 + `pb_data/ota` 在线热更 | 已采纳 | 免 `docker.sock` 原地热升级、8s 健康自检回滚与四重静态缓存刷新提示 |
| [ADR-013](#adr-013--基于-sha-256-独立-agent-访问令牌--默认-merge-防误删熔断的纯-curl--skill-工作台编排体系) | 独立 Agent 访问令牌 + 默认 Merge 防毁熔断纯 `curl` Skill | 已采纳 | 零独立 CLI，基于 `ktab_pat_` 作用域隔离令牌 + `workspace`/`apply` 双接口 + `SKILL.md` |

---

## ADR-001 · 极薄 Chrome MV3 扩展壳 + 同源 Web PWA 主应用

- **状态**：已锁定（Accepted）
- **背景**：新标签页既需要接管 Chrome `newtab`、读取浏览器内网 `/_favicon/` 缓存与当前标签页一键收藏，又希望像普通 Web 应用一样秒级发布更新（免去每次改 UI 都重新审核/重载扩展），并能在手机/其他浏览器通过 URL 直接访问。
- **决策**：采用「**极薄 MV3 扩展壳（`packages/extension`）+ 同源 Web PWA（`packages/web`，由 PocketBase `pb_public/` 托管）**」架构。扩展的 `newtab.html` 仅负责 0ms 防白屏底图与全屏 `<iframe allow="publickey-credentials-get *; publickey-credentials-create *; clipboard-read; clipboard-write">`，通过 `@ktab/shared` 定义的严格 `postMessage` 协议与 Web PWA 共享登录态、主题缩略图与 L2 图标抓取能力。
- **被否决方案**：
  - 将完整 React 主界面直接打包进 Chrome 扩展：每次 UI/交互微调都要重新打包并手动重载扩展，且无法直接以 PWA 形式跨设备访问。
- **影响与约束**：服务端必须下发 `Content-Security-Policy: frame-ancestors 'self' chrome-extension://*`；两端 `postMessage` 必须双向校验 `event.source` 与 Origin（见 [04 · 扩展与桥接规范](./04-extension-and-bridge.md)）。

---

## ADR-002 · 单容器 PocketBase + 宿主机既有 Lucky 反代（禁内置 Caddy）

- **状态**：已锁定（Accepted）
- **背景**：个人私有云节点宿主机已部署 **Lucky** 统一管理反代规则与自动 HTTPS SSL 证书；同时需要极低内存占用的数据持久化、文件存储、SSE 实时推送与静态前端托管。
- **决策**：后端采用 **单 Docker 容器 PocketBase（`v0.25.9`）**，仅映射 `127.0.0.1:8090:8090` 供宿主机 Lucky 反代转发；前端编译产物直接发布至 `pb_public/`，纯前端更新通过 `rsync` 零容器重启生效。
- **被否决方案**：
  - `docker-compose` 内置 Caddy / Nginx 容器自动签发证书：与宿主机既有 Lucky 抢占 80/443 端口，增加运维复杂度与证书冲突风险。
  - 引入 PostgreSQL + Redis + 独立 Node/Go API 多容器栈：对个人新标签页场景过度设计、内存占用高。
- **影响与约束**：Lucky 必须正确透传 SSE 长连接（关闭响应缓冲，超时 `>= 3600s`），具体配置见 [03 · 服务端认证与部署](./03-server-auth-and-deploy.md)。

---

## ADR-003 · Local-First 本地优先 + 条目级 LWW + Tombstone 同步

- **状态**：已锁定（Accepted）
- **背景**：新标签页高频打开（每天数十至上百次），必须保证 0ms 首屏可用、离线弱网可正常编辑与重排，且多端（公司电脑、家用电脑、多标签页）并发修改不能互相覆盖整份 JSON 或复活已删除书签。
- **决策**：
  - **两级本地存储**：`localStorage` 轻量快照（`ktab_fast_snapshot_v1`）保证首帧 0ms 同步渲染 + IndexedDB（`ktab_local_v1`）持久化完整高清 WebP 壁纸、图标与离线写队列 `outbox`；通过 `dbHydrated` 门控与 500ms 防抖写库防止覆盖与卡顿。
  - **冲突收敛模型**：客户端统一生成 15 位 PocketBase 兼容 ID（`generatePbId()`）与分数索引（`midpointOrder()`），拖拽排序仅同步单条记录；增量拉取（`updated_at_ms > lastSyncAt`）使用 `@ktab/shared` 的 `mergeRecordsLWW()` 执行条目级 LWW + `deleted_at_ms` Tombstone 软删除优先归并。
  - **多端实时性**：跨设备走 PocketBase SSE，同机多标签页走 `BroadcastChannel('ktab-sync')`。
- **被否决方案**：
  - 整包 JSON 快照全量覆盖同步：并发编辑必然相互覆盖丢数据，且每次修改都要上传整份书签与配置。
  - 物理删除记录：离线端重新上线时旧缓存会复活已删除书签。

---

## ADR-004 · 4 级 Favicon 与元数据瀑布流 + 客户端 WebP 压缩

- **状态**：已锁定（Accepted）
- **背景**：开发者工作台同时包含公网高频站点、公司内网 SSO/私网 IP 系统（云服务器无法访问）以及海外站点（国内云服务器直连易超时），单一抓取方案必然大量裂图。
- **决策**：建立 `packages/web/src/icons/iconResolver.ts` 4 级瀑布流，并将所有上传/粘贴/抓取的图片在客户端 Canvas 压缩为 WebP（图标 `<= 128px`，壁纸 `<= 1920px` + `480px` 缩略图，扩展防闪白图 `64px`）：
  1. **L1 本地官方品牌库**（33+ 离线原版图标，0ms 零外网请求）；
  2. **L2 Chrome 扩展桥接**（读取本机 `/_favicon/` 缓存及可选 `<all_urls>` 内网带 Cookie 抓取）；
  3. **L3 私有云服务端 `/api/ktab/fetch-meta`**（严格 SSRF 防护，超时自动兜底至 `packages/cf-worker` 边缘节点）；
  4. **L4 确定性首字徽章** + 随时支持 `Ctrl+V` 剪贴板贴图。
- **被否决方案**：
  - 依赖第三方公共 Favicon API（如 Google S2 / DuckDuckGo）：无法抓取内网站点、国内网络不稳定且存在隐私与可用性外链风险。

---

## ADR-005 · 无下拉框标准 WebAuthn Passkey + AAGUID 自动识别 + 纯 TOTP（禁 Email OTP）

- **状态**：已锁定（Accepted）
- **背景**：用户日常主力使用 **Bitwarden Chrome 扩展**、macOS Touch ID、iOS Face ID 等多端通行密钥，且个人私有云不想维护 SMTP 邮件服务器。
- **决策**：
  - **Passkey 注册与登录**：服务端 `/api/ktab/auth/passkey/options` 与前端 `webauthnClient.ts` **严格省略 `authenticatorSelection.authenticatorAttachment`**，设置界面**绝不提供手动选择平台类型的下拉框**，点击「绑定新 Passkey」直接唤起浏览器标准 WebAuthn API（Bitwarden 扩展、Touch ID、Face ID、Windows Hello、YubiKey 均自动接管），后端通过凭证 AAGUID 映射表自动识别提供方名称；同时强制双路径单次消费防重放与有界 Store 清理。
  - **动态口令仅保留 TOTP**：基于 RFC 6238 HMAC-SHA1 实现标准 6 位身份验证器动态码（支持独立 TOTP 登录与密码+TOTP 2FA），**彻底移除 Email OTP**（零 SMTP 运维负担）。
- **被否决方案**：
  - 设置 `authenticatorAttachment: 'platform'` 或手动选平台下拉框：会直接屏蔽 Bitwarden 等浏览器扩展密码管理器接管 WebAuthn。
  - 支持邮箱验证码（Email OTP）：需额外配置 SMTP 凭据且易进垃圾箱，与极简个人自托管理念冲突。

---

## ADR-006 · 多环境入口采用 Portaled 垂直列表 HUD（禁卡片内斜切坍缩）

- **状态**：已锁定（Accepted）
- **背景**：同一研发项目通常对应 2~6 个环境地址（本地 / 开发 / 测试 / 灰度 / 灾备 / 生产 或 内网 / 公网），用户需要极速区分环境、查看备注与主机名，并经常需要连续点击打开多个环境做联调对比。
- **决策**：
  - 卡片本体保持极简 V1 方形磁贴（零四角角标、零灰点、零底部圆点），悬停时通过 `createPortal(..., document.body)` 弹出 **Sci-Fi 光学玻璃垂直列表 HUD（`EnvHudPopover.tsx`）**，展示完整环境标签、备注、短域名（`formatShortHost`）、一键复制按钮与 `1`~`9` 快捷键。
  - 点击或按键启动某环境后闪现翡翠绿 `✓` 且**浮层保持打开**支持连续启动；底行卡片自动使用 `bottom` 定位向上翻转弹出并反转琥珀激光系泊线。
- **被否决方案**：
  - 卡片内 2/3/4/5/6 区域斜切或网格坍缩分割（早期原型已废弃）：在 `96px` 紧凑磁贴内分割 4~6 块导致热区极小、无法展示 URL/备注、误触率高。
  - 卡片四角堆叠环境数量徽章/底部小圆点：破坏高透视觉秩序与图标主体纯粹感。

---

## ADR-007 · 高透亮色光学玻璃 + 原版无篡改图标

- **状态**：已演进（Superseded in part by [ADR-011](#adr-011--放弃透明毛玻璃材质全面升级高定-18k-香槟烫金实体卡片体系) · 2026-12-23；原版无篡改图标与壁纸自适应明暗切换机制继续永久生效）
- **背景**：用户明确偏好「清晰展现精美壁纸 + 锐利克制工业感」的亮色系桌面体验，反感传统导航页厚重乳白卡片、白色边框、以及千篇一律的 AI 紫粉渐变。
- **决策**：确立 `--glass-blur: 5px`、`--glass-opacity: 0.16` 极净光学玻璃基调，配色采用曜石黑（`#0B1120`）+ 电琥珀金（`#F59E0B`/`#F97316`）精密度点缀；原版品牌图标不做任何二次包装；引入 `useWallpaperTone` 自动感知浅/深壁纸并切换高对比度文字与玻璃底色。
- **被否决方案**：
  - 重度磨砂乳白卡片（`glassOpacity >= 0.6` + `1px solid white` 边框）：遮挡壁纸层次，呈现浑浊灰白感。
  - 强行暗黑主题或 AI 紫粉渐变装饰：与产品定位不符。

---

## ADR-008 · 左上角纯本地节假日日历（禁 iCloud 日历同步）

- **状态**：已锁定（Accepted）
- **背景**：开发者在桌面新标签页需要一眼看到今日日期、农历、法定节假日 `休`/`班` 调休安排及近期节日倒计时，但不需要重型日程管理系统。
- **决策**：在左上角 `top-[68px] left-5`（与顶栏 `K ktab` 严格左对齐）放置轻量可折叠节假日微件 `CalendarWidget.tsx`，纯本地驱动，点击向下展开月历。
- **被否决方案**：
  - 接入 macOS iCloud / CalDAV 日程同步：增加个人隐私凭据暴露面、跨域代理复杂度，且与轻量启动台定位偏离。

---

## ADR-009 · 持久双缓冲 GPU 壁纸池 + 零离屏滤镜渲染管线

- **状态**：已锁定（Accepted）
- **背景**：Round 1 真实 Chrome 性能实测发现，在 35~49 张 `backdrop-filter` 透明磁贴下方运行全屏 `clip-path: polygon` + `mix-blend-mode: screen` 壁纸切换动画，并叠加每卡 6 个空装饰 `div`、`filter: blur(14px)`、`drop-shadow` 与 `preserve-3d`，会导致切分组 P95 帧耗时高达 `183.3ms`、多环境列表扫滑卡顿高达 `549.9ms`。
- **决策**：
  - `DaylightCanvas.tsx` 改为常驻去重 GPU 图层池（`.wp-pool-layer`），仅做纯合成器 `opacity` + `transform: translate3d` 过渡，光刃移除 `mix-blend-mode`。
  - 卡片彻底消除 `filter: blur()`、`filter: drop-shadow()`、`preserve-3d` 与冗余空 `div`（213 → 38），改用零模糊径向渐变伪元素 + 轻量 `text-shadow`。
  - 时钟拆为独立 `HeroClock.tsx`、移除全部空闲无限动画（5 → 0）；多环境行悬停彻底移除 `hoveredEnvId` 状态改用 100% 纯 CSS `group/row`；持久化改 500ms 防抖。
- **实测收益**：切分组 P95 从 `183.3ms` 降至 **`16.8ms`（-90.8%）**，多环境扫滑最大帧耗时从 `549.9ms` 降至 **`16.8ms`（-96.9%）**，0 Long Tasks。

---

## ADR-010 · 本地开发与调试端口统一固定为 `5178`（禁 `5173`）

- **状态**：已锁定（Accepted）
- **背景**：Vite 默认端口 `5173` 经常与用户本机其他前端项目或历史演示进程冲突，容易造成扩展 iframe 联调错连或 DEV Service Worker 缓存串扰。
- **决策**：全仓（`packages/web/vite.config.ts`、`packages/web/package.json`、`seedData.ts`、`packages/extension` 默认本地地址、`packages/server/.env.example`、`README.md`）统一固定本地 Web 端口为 **`5178`**（`strictPort: false`），且 `packages/web/src/main.tsx` 在 `import.meta.env.DEV` 下自动注销开发端口可能残留的 Service Worker。
- **被否决方案**：
  - 继续沿用默认 `5173` 或混用 `5174`/`4173`：引发端口冲突与跨包配置不一致。

---

## ADR-011 · 放弃透明毛玻璃材质，全面升级高定 18K 香槟烫金实体卡片体系

- **状态**：已锁定（Accepted · 2026-12-23 · v1.1.0）
- **背景与问题**：透明毛玻璃（`backdrop-filter: blur(...)`）在复杂高细节壁纸前容易显得脏乱发灰、文字与浅色壁纸对比度不稳，且 35~49 张卡片及浮层同时开启 `backdrop-filter` 在高频切壁纸与滚动画布时会持续消耗 GPU 实时采样合成预算；同时用户明确期望告别廉价透明玻璃感，升级为极具辨识度与实体触感的高级烫金名片质感。
- **最终决策**：
  - **彻底取消前景透明毛玻璃**：工作台所有前景载体（`.tech-tile`、`.glass-pill`、`.glass-crystal`、`.prism-search-body`、`.env-hud-surface`、`.drag-overlay-tile`、`.glass-popover`）全部切换为 `backdrop-filter: none` 实心实体材质。
  - **双壁纸态 18K 香槟烫金材质**：
    - 亮壁纸主态采用 **珠光象牙白瓷素笺**（`#FFFDF9 → #FAF5EB → #F2E8D7`）+ 18K 压印金边（`rgba(196, 154, 69, 0.44)`）+ 曜石棕黑墨色（`#1C1917`）；
    - 暗壁纸自适应态（`[data-wp-tone="dark"]`）采用 **哑光黑曜石漆面**（`#17181E → #121318 → #1B1A17`）+ 18K 拉丝金边（`rgba(212, 175, 55, 0.36)`）+ 暖象牙白墨色（`#FAF6EE`）；
    - 悬停与 3D 晃动时通过 `--mx`/`--my` 呈现 24K 镜面烫金边框（`#FFF8DC` → `#E5C158` → `#D4AF37` → `#8C6620`）与零模糊丝缎香槟折光；顶栏激活分组、主 CTA 按钮（`.codex-fast-btn`）与多环境悬停行统一采用黑金铭牌语言。
  - **Schema 零破坏与图标零篡改**：保持 `@ktab/shared` `AppearanceConfig` 持久化字段不变；`BookmarkIcon.tsx` 仍 100% 原样渲染官方彩色图标。
- **被否决的备选方案**：
  - 继续保留高透 `backdrop-filter` 仅叠加金色边框：实测在复杂风景壁纸上仍显浑浊，缺乏实体高定质感且保留毛玻璃 GPU 开销。
  - 使用高饱和亮黄或赛博橙（`#F97316`）模拟金色：观感廉价刺眼，不符合克制的高级烫金工艺审美。
- **影响与约束**：
  - 后续新增任何前景卡片、胶囊或弹窗严禁重新引入 `backdrop-filter: blur(...)`、`#F97316` 或厚重白边；
  - 配合双端 3D 晃动重构（`ShortcutCard` 使用 DOM `contains` 判定 + `EnvHudPopover` 内层 `.env-hud-surface` rAF 倾斜），在彻底消除毛玻璃后进一步释放 GPU 合成余量，稳定锁死 60/120fps。

---

## ADR-012 · 容器内轻量 `entrypoint.sh` 进程守护 + `pb_data/ota` 持久化原子在线热更新（免 `docker.sock`）

- **状态**：已采纳（Accepted · 2026-12-24 · v1.2.8）
- **背景与问题**：用户希望为 `ktab` 提供开箱即用的单容器生产 Docker 镜像，并借鉴开源项目 `MoviePilot`（V3）在设置中心直接支持可视化在线更新与国内 `GITHUB_PROXY` 加速，同时不能破坏单容器轻量架构、不能挂载等价宿主机 `root` 权限的 `/var/run/docker.sock`，也不能在容器重建后回退到旧镜像代码或因浏览器静态缓存滞留导致旧 JS 分包白屏。
- **最终决策**：
  1. **三阶段单容器镜像 + PID 1 轻量 POSIX 守护器**：根 [`Dockerfile`](../Dockerfile) 将默认静态产物与 Hooks 固化于 `/pb/defaults/`，由 [`entrypoint.sh`](../packages/server/entrypoint.sh) 作为 PID 1 托管 PocketBase 子进程；无需安装重型 Python `supervisord` 或挂载 `/var/run/docker.sock`。
  2. **单卷 `pb_data/ota/` 持久化 + 智能版本仲裁 + 8 秒健康自检回滚**：在线更新下载并经 SHA-256 校验、防 Tar-Slip 解压后的版本落盘于 `/pb/pb_data/ota/releases/<version>/`，切换前自动调用 `$app.createBackup()` 生成 SQLite 快照；热切换后 8 秒内探测 `/api/health` 失败自动切回上一版本；容器启动时自动比对 `镜像版本 vs OTA 版本`，当用户拉取更高版本 Docker 镜像时自动升级采用镜像新基线。
  3. **MoviePilot V3 风格异步体验 + 四重静态缓存刷新提示**：内置 `GITHUB_PROXY` 加速与 `/releases/latest` 限流兜底，后台 6 小时静默检查绝不阻塞容器启动；前端通过编译版本号 + `/version.json` 指纹对账、`vite:preloadError` 拦截、Service Worker 监听与跨标签 `BroadcastChannel` 驱动 [`AssetUpdateBanner.tsx`](../packages/web/src/components/AssetUpdateBanner.tsx) 弹出零动画压力的「立即刷新」胶囊。
- **被否决的备选方案**：
  - 挂载 `/var/run/docker.sock` 在容器内拉取新镜像重建自身：相当于赋予 Web 容器宿主机最高 `root` 逃逸权限，安全风险不可接受。
  - 启动脚本 `entrypoint.sh` 每次启动同步联网拉 GitHub 代码并写容器临时层（早期 MoviePilot V1/V2 模式）：国内网络抖动会直接卡死容器启动导致新标签页无法访问，且 `docker compose down && up -d` 重建容器会丢失更新。
- **影响与约束**：
  - 生产部署仅需挂载 `./pb_data:/pb/pb_data` 单目录，保持单容器 PocketBase + 宿主机 Lucky 反代红线不变；
  - 顶栏更新提示点与静态资源刷新胶囊严禁使用 `animate-ping`/`animate-pulse` 或定时高频轮询，维持工作台空闲态 `0` 无限动画与 `0` 新标签页额外 GitHub 请求。

---

## ADR-013 · 基于 SHA-256 独立 Agent 访问令牌 + 默认 Merge 防误删熔断的纯 `curl` + Skill 工作台编排体系

- **状态**：已采纳（Accepted · 2026-12-24 · v1.3.0）
- **背景与问题**：用户希望让本机 AI Agent（如 Antigravity、Claude Code、Codex 等）能够自动读取并管理 `ktab` 的空间分组、书签节点、项目多环境与底部 Dock 固定项，但明确要求**不维护独立重型 CLI 二进制/包**（仅提供服务端接口 + 纯 `curl` `SKILL.md`），同时必须严格保证多用户隔离，且绝不能因大模型偶发生成局部 JSON 载荷就在覆盖收敛时把用户既有书签数据清空搞崩。
- **最终决策**：
  1. **最小权限 `ktab_pat_` 访问令牌（仅存 SHA-256 摘要）**：新增 `agent_tokens` 表（禁用全部通用 Collection API 规则），在「设置 → 账号与安全」（顶部账号卡片 `shrink-0` 固定不滚动）提供一次性明文生成与二次确认吊销；该令牌**仅允许访问 `/api/ktab/agent/{workspace,apply}`**，且与 PocketBase 登录会话 JWT 严格互不混用，即使令牌泄露也无法修改账号密码、Passkey/TOTP、成员管理或系统更新/备份设置。
  2. **双接口极简契约 + 服务端同源 116 品牌图标匹配**：`GET /api/ktab/agent/workspace` 一次性返回当前用户分组、节点、多环境、Dock 固定列表及 116 款 `brandIcons`；`POST /api/ktab/agent/apply` 在服务端复用与前端 `brandIcons.ts` 100% 同源（单测强校验）的词边界安全匹配器自动指派官方品牌图标或 L4 首字徽章，所有删除统一走 Tombstone 软删除（`deleted_at_ms = updated_at_ms = now`）并通过 PocketBase SSE 毫秒级同步至已打开页面。
  3. **默认 `mode: "merge"` + 多层防数据干崩熔断门禁**：默认增量幂等合并（未列出的分组、节点、用户已上传自定义 WebP 图标/壁纸与既有 Dock 固定项 100% 保留）；严禁跨用户 ID 读写（`403`）、严禁复用已软删 Tombstone ID、严禁删空最后一个活跃分组、非空分组删除默认 `409` 拦截；当 `mode: "sync"` 或 `pruneBookmarks: true` 将隐式软删除 `>= 3` 个节点、`>= 50%` 现有节点或含节点的分组且未显式携带 `confirmMassDelete: true` 时，在写库前直接 `HTTP 409` 熔断并返回 `impactPreview`；配合 `skills/ktab-agent/SKILL.md` 强制执行 `Read → dryRun: true → Apply → Verify` 四步闭环。
- **被否决的备选方案**：
  - 编写并分发独立 Node/Go CLI 工具：增加用户每台电脑的安装与版本同步负担，而所有现代系统均自带 `curl`，配合结构化 `SKILL.md` 即可零依赖开箱即用。
  - 直接让 AI Agent 复用浏览器登录 JWT 调用 PocketBase 原生 `/api/collections/bookmarks/records`：JWT 权限过大（可操作安全设置/管理接口）且存在过期刷新问题，同时 Agent 需自行处理 15 位 ID、Fractional `sortOrder`、品牌图标匹配、Tombstone 软删除与 `user_settings.appearance.dockBookmarkIds` 并发合并，极易写坏结构。
  - `apply` 默认按全量声明式替换（未传即删）：大模型在执行“帮我加一个节点”指令时极易只传增量节点，若默认全量替换会瞬间软删除全部存量数据。
- **影响与约束**：
  - 前端 `packages/web/src/data/brandIcons.ts` 后续增删品牌图标时，必须同步更新 `packages/server/pb_hooks/ktab_brand_catalog.js`（由 `ui-regression-guards.test.mjs` 自动守卫一致性）。
