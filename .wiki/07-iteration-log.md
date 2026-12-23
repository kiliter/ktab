# 07 — 功能迭代与演进台账

> 本文档按时间倒序（最新迭代置顶）记录 `ktab` 的里程碑迭代、重构成果与关键验证指标。  
> **维护强制要求**：每次合并新功能、架构重构或显著优化后，必须按照 [`AGENTS.md`](../AGENTS.md) 第 4.1 节模板在本文件顶部追加新条目（位于「迭代记录规范」下方）。

---

## 新迭代记录规范

追加新版本条目时请包含：**版本号与日期**、**迭代目标**、**按包分类的核心变更（含真实文件路径）**、**构建/测试/浏览器实测结果**以及**同步更新的 `.wiki` 文档**。

---

## v1.2.5 — 精准回退全部图标动画，保留高性能鼠标粒子特效与悬停流动网格（2026-12-24）

- **迭代目标**：精准回退所有图标动画（101 枚 SVG 内嵌动图与 `.live-icon*` CSS 动效）解决滚动与渲染卡顿，同时完整保留并优化用户喜爱的鼠标指针香槟金星轨/点击星爆/切组流星粒子特效，以及卡片/日历/多环境面板的悬停背景菱格流动与扫光交互。
- **核心变更**：
  - `[web/assets]` 无损还原 `packages/web/public/brand-icons/` 下全部 **101 枚 SVG** 为 100% 纯净静态官方原图（剥离所有 `<style data-ktab-anim="1">`），并删除脚本 `scripts/animate-brand-svgs.mjs`、[`brandIcons.ts`](../packages/web/src/data/brandIcons.ts) 中的 `resolveIconMotion` 与 [`index.css`](../packages/web/src/index.css) 中的全部 `.live-icon*` 图标动画。
  - `[web]` [`GoldParticleCanvas.tsx`](../packages/web/src/components/GoldParticleCanvas.tsx) & [`App.tsx`](../packages/web/src/App.tsx)：100% 原版高清恢复 2x Retina DPR 矢量粒子系统（0ms 紧贴香槟金丝带、光标尖端微光星芒、漂浮金尘磁吸、点击双环涟漪星爆、切组流星风切、Retina 1:1 坐标锁定与后台暂停），彻底修复 1x 缓冲发糊问题。
  - `[web]` [`index.css`](../packages/web/src/index.css)、[`EnvHudPopover.tsx`](../packages/web/src/components/EnvHudPopover.tsx)、[`ShortcutCard.tsx`](../packages/web/src/components/ShortcutCard.tsx)、[`SettingsModal.tsx`](../packages/web/src/components/SettingsModal.tsx)、[`CalendarWidget.tsx`](../packages/web/src/components/CalendarWidget.tsx) & [`DaylightCanvas.tsx`](../packages/web/src/components/DaylightCanvas.tsx)：恢复悬停背景菱格流动（仅 `:hover::before` 启用 `will-change: transform`）、卡片扫光与搜索框聚焦流光；移除 `EnvHudPopover` 引发软件光栅化的嵌套 3D 透视与每行 `will-change-transform` 并将弹出收敛至 `110ms`；为 `SettingsModal` 补齐 `if (!open) return null`、`CalendarWidget` 包裹 `React.memo`、`DaylightCanvas` 仅模糊激活壁纸，并清零残留的 `backdrop-blur-[7px]`，根治“点啥都慢半拍”与 env 弹出卡顿。
  - `[test]` [`ui-regression-guards.test.mjs`](../packages/web/tests/ui-regression-guards.test.mjs)：双轨守卫「0 图标动画 + 0 `backdrop-filter` + 101 枚静态 SVG」、「`GoldParticleCanvas` 2x DPR 高清对齐 + `diamond-lattice-flow` + `tile-hover-sheen`」以及 `ShortcutModal` 精选应用库搜索栏与分类筛选条永久固定在 `ModalShell` `header` 插槽。
- **验证与实测结果**：
  - 单测与构建：`pnpm test`（54/54 通过：`shared` 32 + `server` 12 + `web` 10）、`pnpm run build`（`shared` / `web` / `extension` 0 错误）。
- **关联文档更新**：[`README.md`](./README.md)、[`05-pitfalls-and-anti-patterns.md`](./05-pitfalls-and-anti-patterns.md)、[`07-iteration-log.md`](./07-iteration-log.md)。

---

## v1.2.4 — 方案 A：101 枚部件级原生动态 SVG 动图 + 全站零实时模糊 120fps 高透晶面重构（2026-12-24）

- **迭代目标**：彻底根治「动态内容叠加 `backdrop-filter` 实时模糊 + 鼠标移动全屏粒子重绘」导致的全局滚动/交互卡顿，按用户拍板的方案 A 全面落地真·部件级原生动态 SVG 图标与全站零实时模糊高透晶面玻璃。
- **核心变更**：
  - `[scripts/web]` 新增 [`scripts/animate-brand-svgs.mjs`](../scripts/animate-brand-svgs.mjs)（幂等无损脚本）：为 `packages/web/public/brand-icons/` 全部 **101 枚官方彩色 SVG** 注入原生矢量 `<style data-ktab-anim="1">` 动图动画（如 Kubernetes 蓝盾内白舵轮自转、ChatGPT 绿底内白结旋转、Chrome 外环绕中心蓝核旋转、Figma 5 色块级联弹跳、Tailscale 7 节点网络波纹、Emby/Jellyfin 播放三角心跳、B 站小电视眨眼、Proxmox 橙翼律动等），零 React 额外节点、100% 保留原版色彩、支持 `prefers-reduced-motion`。
  - `[web]` [`index.css`](../packages/web/src/index.css) & [`ModalShell.tsx`](../packages/web/src/components/ui/ModalShell.tsx) & [`ConfirmDialog.tsx`](../packages/web/src/components/ConfirmDialog.tsx)：全面移除全站 7 处实时 `backdrop-filter: blur()`，升级为无模糊高透晶面玻璃渐变 + 镜面高光 + 四角 `1px` 细金线；移除 `<main>` 滚轮杀手 `.ktab-scroll-mask`；弹窗 116 图标网格增加 `[content-visibility:auto]` 虚拟化跳过离屏绘制。
  - `[web]` [`GoldParticleCanvas.tsx`](../packages/web/src/components/GoldParticleCanvas.tsx) & [`BookmarkIcon.tsx`](../packages/web/src/components/BookmarkIcon.tsx)：移除鼠标移动全屏重绘与常驻微尘循环，仅在点击（星芒爆裂 + 双环金波纹）和切换分组（同向流星风切）按需启动脏矩形精灵渲染，结束即停帧（0% 空闲与晃动鼠标占用）；精简 `BookmarkIcon` 移除多余叠加 DOM 节点。
  - `[test]` [`ui-regression-guards.test.mjs`](../packages/web/tests/ui-regression-guards.test.mjs)：锁定全站 0 `backdrop-filter`、大弹窗 `.glass-modal`、无 `<main>` 滚动遮罩及旗舰 SVG 均携带原生 `data-ktab-anim="1"` 动画守卫。
- **验证与实测结果**：
  - 单测与构建：`pnpm test`（54/54 通过：`shared` 32 + `server` 12 + `web` 10）、`pnpm run build`（`shared` / `web` / `extension` 0 错误）。
- **关联文档更新**：[`05-pitfalls-and-anti-patterns.md`](./05-pitfalls-and-anti-patterns.md)、[`07-iteration-log.md`](./07-iteration-log.md)。

---

## v1.2.3 — 116 款分类应用库（预置原版图标与链接一键添加）、去除废除光晕色盘与搜索框引擎栏优化（2026-12-24）

- **迭代目标**：彻底清理失效的「悬停底部光晕色」配置项；大幅扩充全网知名开源/闭源软件及站点官方原版彩色图标（覆盖 NAS 自托管、程序员开发运维、AI 大模型、效率设计与普通用户社交影音五大分类）并预置默认链接，新增节点时支持分类筛选、关键词实时搜索与一键添加到目标分组；优化搜索栏左侧引擎按钮仅切换显示/隐藏下方选择栏且移除 `按 Tab 切换` 提示。
- **核心变更**：
  - `[web]` [`packages/web/public/brand-icons/`](../packages/web/public/brand-icons/) & [`brandIcons.ts`](../packages/web/src/data/brandIcons.ts)：扩充至 **116 款**官方原版彩色图标，划分为 `nas`（30）/ `dev`（36）/ `ai`（12）/ `productivity`（16）/ `social`（22）五大分类，每项均内置官方/常见默认链接（`defaultUrl`）与中英文/域名检索词，提供 `searchBrandIcons()` 实时检索；同步更新 [`scripts/sync-brand-icons.mjs`](../scripts/sync-brand-icons.mjs) 支持 `.ico` 索引。
  - `[web]` [`ShortcutModal.tsx`](../packages/web/src/components/ShortcutModal.tsx) & [`ShortcutCard.tsx`](../packages/web/src/components/ShortcutCard.tsx)：彻底删除「悬停底部光晕色」与失效 `--card-accent`/`--card-halo` 样式变量；新增节点默认进入「精选应用库」视图，支持搜索、分类切换、目标分组选择、单次「+ 添加」连续批量入组（带 `已添加` 状态）及点卡片转入自定义/多环境编辑；自定义视图内的图标选择器同步升级为分类+搜索模式。
  - `[web]` [`PrismSearchBar.tsx`](../packages/web/src/components/PrismSearchBar.tsx)：点击左侧引擎按钮改为仅切换下方引擎选择栏的显示/隐藏（不再自动轮换搜索引擎），并移除「按 Tab 切换」文案提示。
  - `[web]` [`BookmarkIcon.tsx`](../packages/web/src/components/BookmarkIcon.tsx)、[`brandIcons.ts`](../packages/web/src/data/brandIcons.ts) 与 [`index.css`](../packages/web/src/index.css)：新增 8 大纯 GPU 活体图标动效引擎（`orbit-spin` / `radar-pulse` / `levitate-glow` / `elastic-bounce` / `wiggle-pop` / `kinetic-glide` / `mechanical-snap` / `creative-sway`），100% 保留官方原版彩色 Logo，常态错峰微动效 + 悬停加速爆发（含雷达声纳环、棱镜扫光与四角星芒）；同步为 [`ShortcutModal.tsx`](../packages/web/src/components/ShortcutModal.tsx) 的图标库按钮与精选应用卡片补齐统一的香槟金悬停高亮、抬升光影与悬停联动加速动效。
  - `[test]` [`ui-regression-guards.test.mjs`](../packages/web/tests/ui-regression-guards.test.mjs)：新增全量 116 枚品牌图标磁盘文件存在性、URL 合法性、8 类活体动效映射、中英文搜索过滤及光晕色盘/搜索框防回归单测。
- **验证与实测结果**：
  - 单测与构建：`pnpm test`（全仓 53/53 通过：`shared` 32 + `server` 12 + `web` 9）、`pnpm run build`（`shared` / `web` / `extension` 0 错误）。
- **关联文档更新**：[`README.md`](./README.md)、[`07-iteration-log.md`](./07-iteration-log.md)。

---

## v1.2.2 — 弹窗头尾永久固定规范、日历平滑折叠动效、SQLite WebDAV 备份与悬停流动菱格/星尘粒子特效（2026-12-24）

- **迭代目标**：为日历增加流畅的折叠/展开过渡动效；彻底修复弹窗头部与底部按钮随滚动消失的问题并固化为 `ModalShell` 架构约束；新增管理员专属 PocketBase SQLite → WebDAV 云端备份（含测试、手动、本地下载与定时自动备份）；为卡片/浮层加入悬停无缝流动菱格与全屏交互式香槟金星尘粒子系统。
- **核心变更**：
  - `[web]` [`CalendarWidget.tsx`](../packages/web/src/components/CalendarWidget.tsx)：保持恒定宽度 `w-[224px] px-2.5 py-1.5`，通过 CSS `grid-template-rows: 1fr ↔ 0fr` + `opacity` + `translateY` 与 180° 旋转箭头实现平滑展开/折叠动效。
  - `[web]` [`ModalShell.tsx`](../packages/web/src/components/ui/ModalShell.tsx)、[`ShortcutModal.tsx`](../packages/web/src/components/ShortcutModal.tsx)、[`QuickCaptureModal.tsx`](../packages/web/src/components/QuickCaptureModal.tsx)、[`SettingsModal.tsx`](../packages/web/src/components/SettingsModal.tsx)：`ModalShell` 新增结构化 `header`/`footer` 固定插槽，全仓弹窗统一改为固定头尾 + 中部独立滚动（`flex-1 min-h-0 overflow-y-auto ktab-scroll`）。
  - `[server/web]` 增量迁移 [`1700000002_webdav_backup.js`](../packages/server/pb_migrations/1700000002_webdav_backup.js)、[`ktab_webdav.js`](../packages/server/pb_hooks/ktab_webdav.js)、[`main.pb.js`](../packages/server/pb_hooks/main.pb.js)、[`webdavClient.ts`](../packages/web/src/auth/webdavClient.ts) 与 [`BackupTab.tsx`](../packages/web/src/components/settings/BackupTab.tsx)：基于 `$app.createBackup()` + `curl -T` 实现字节无损 SQLite ZIP → WebDAV 上传、连通性测试、本地一键下载、历史记录与每小时定时自动备份。
  - `[web]` [`index.css`](../packages/web/src/index.css)、[`ShortcutCard.tsx`](../packages/web/src/components/ShortcutCard.tsx)、新建 [`GoldParticleCanvas.tsx`](../packages/web/src/components/GoldParticleCanvas.tsx)、[`DaylightCanvas.tsx`](../packages/web/src/components/DaylightCanvas.tsx) 与 [`App.tsx`](../packages/web/src/App.tsx)：卡片/多环境面板/日历悬停触发 GPU `translate3d` 无缝流动菱格 + 对角香槟金扫光光刃 + 四角瞄准星角标扩张锁定；全局单 `<canvas>` 叠加环境漂浮金尘、鼠标星轨拖尾、点击星芒爆裂与波纹环、切组流星粒子风切（支持 `visibilitychange` 后台暂停）。
  - `[test]` 新增 PocketBase Goja 高保真仿真测试套件（[`pbHarness.mjs`](../packages/server/tests/pbHarness.mjs)、[`ktab_webdav.test.mjs`](../packages/server/tests/ktab_webdav.test.mjs)、[`ktab_admin_and_auth.test.mjs`](../packages/server/tests/ktab_admin_and_auth.test.mjs)）与 Web 客户端逻辑/UI 回归守卫测试（[`webdav-client.test.ts`](../packages/web/tests/webdav-client.test.ts)、[`ui-regression-guards.test.mjs`](../packages/web/tests/ui-regression-guards.test.mjs)），统一接入根 [`package.json`](../package.json) 的 `pnpm test`（全仓总计 **51/51** 单测通过）。
- **验证与实测结果**：
  - 单测、构建与语法：`pnpm test`（51/51 通过：`shared` 32 + `server` 12 + `web` 7）、`pnpm run build`（`shared` / `web` / `extension` 0 错误）、全部服务端迁移与 Hook 通过 `node --check`。
  - 服务端联调：无损重启 PocketBase 保留现有数据，增量迁移生效，`/api/ktab/admin/webdav/config` 严格鉴权生效（未登录 `401`）。
- **关联文档更新**：[`AGENTS.md`](../AGENTS.md)、[`03-server-auth-and-deploy.md`](./03-server-auth-and-deploy.md)、[`05-pitfalls-and-anti-patterns.md`](./05-pitfalls-and-anti-patterns.md)（`BAN-18`、`PIT-22`）、[`README.md`](./README.md)、[`07-iteration-log.md`](./07-iteration-log.md)。

---

## v1.2.1 — 首启管理员初始化向导、禁止公开注册与极简渐进式登录页重构（2026-12-24）

- **迭代目标**：消除未登录态开发提示条与公开注册入口，按生产级私有部署规范实现“0 用户自动跳转首启管理员向导 + 仅管理员可创建/删除成员账号”，并将登录页重构为极简 Cloudreve 风格渐进式两步登录流（邮箱 → 下一步 → 密码 → 按需自动 TOTP 2FA + 独立通行密钥器按钮）。
- **核心变更**：
  - `[shared]` [`schema.ts`](../packages/shared/src/schema.ts)：为 `UserSession` 增加 `role?: 'admin' | 'member'` 角色字段。
  - `[server]` [`1700000001_init_ktab.js`](../packages/server/pb_migrations/1700000001_init_ktab.js)、新建 [`ktab_admin.js`](../packages/server/pb_hooks/ktab_admin.js) 与 [`main.pb.js`](../packages/server/pb_hooks/main.pb.js)：为 `users` 增加 `role` 字段并永久锁定 `createRule = null`（API 层彻底阻断公开注册，HTTP 403）且防自助提权；新增 `GET /api/ktab/system/status`、`POST /api/ktab/system/setup`（0 用户初始化管理员并自动建默认分组，初始化后永久 403）及管理员专属 `GET/POST/DELETE /api/ktab/admin/users`。
  - `[web]` 新建 [`SetupWizardPage.tsx`](../packages/web/src/components/SetupWizardPage.tsx)，重构 [`AuthPage.tsx`](../packages/web/src/components/AuthPage.tsx) 与 [`webauthnClient.ts`](../packages/web/src/auth/webauthnClient.ts)、更新 [`App.tsx`](../packages/web/src/App.tsx) 与 [`AccountTab.tsx`](../packages/web/src/components/settings/AccountTab.tsx)：启动态自动分流至初始化向导或登录页；彻底移除 3-Tab 登录切换、注册按钮与未登录开发提示条；管理员可在设置中管理成员账号，登出清空同步日志防串号；补齐设置页关闭 TOTP 2FA 时的 6 位动态码校验。
  - `[web]` 布局回归热修：移除 [`index.css`](../packages/web/src/index.css) 中 `.glass-popover` 未分层 `position: relative`（根治 Tailwind v4 覆盖 `absolute`/`fixed` 导致顶栏下拉撑高、右键菜单与 Toast 错位），并锁定 [`CalendarWidget.tsx`](../packages/web/src/components/CalendarWidget.tsx) 展开/折叠恒定宽度 `w-[224px] px-2.5 py-1.5`。
- **验证与实测结果**：
  - 单测、构建与语法：`pnpm test`（32/32 通过）、`pnpm run build`（`shared` / `web` / `extension` 0 错误）、`node --check` 全部服务端脚本通过。
  - 接口与浏览器端到端实测（`http://localhost:5178/`，1440×900，0 Console/Page Error）：空库自动跳转首启向导 → 创建管理员 → 后台直调 `/api/collections/users/records` 返回 403 → 管理员创建普通成员 → 登出进入极简两步登录页 → 普通成员登录后无管理员管理权限，全部闭环验证通过。
- **关联文档更新**：[`03-server-auth-and-deploy.md`](./03-server-auth-and-deploy.md)、[`05-pitfalls-and-anti-patterns.md`](./05-pitfalls-and-anti-patterns.md)、[`README.md`](./README.md)、[`07-iteration-log.md`](./07-iteration-log.md)。

---

## v1.2.0 — 全量去 Mock 接入真实 PocketBase、日历默认展开、切组 3D 波浪动画与扩展真实抓标签（2026-12-23）

- **迭代目标**：彻底清除全仓硬编码 Mock 演示数据并全面接入真实 PocketBase 后端；日历改为默认展开且仅通过按钮手动折叠；为分组切换加入 3D 方向波浪卡片动效；升级 Chrome MV3 扩展协议支持在「收藏」弹窗直接读取当前窗口全部已打开的真实标签页并批量保存到目标分组。
- **核心变更**：
  - `[web]` [`CalendarWidget.tsx`](../packages/web/src/components/CalendarWidget.tsx)：改为默认展开（`useState(true)`）的一体化紧凑琉璃烫金月历牌，移除点击空白与 `Esc` 自动收起逻辑，仅由顶部按钮切换展开/折叠。
  - `[web]` [`index.css`](../packages/web/src/index.css) & [`App.tsx`](../packages/web/src/App.tsx)：新增 `.tile-wave-next` / `.tile-wave-prev`（`animation-fill-mode: backwards`）纯 GPU 3D 斜向波浪级联切组动画，切换分组时按方向产生弹性立体波浪入场，拖拽排序不误触发。
  - `[shared/extension/web]` [`bridge.ts`](../packages/shared/src/bridge.ts)、[`manifest.json`](../packages/extension/public/manifest.json)（新增 `"tabs"` 权限）、[`messages.ts`](../packages/extension/src/messages.ts)、[`background.ts`](../packages/extension/src/background.ts)、[`newtab.ts`](../packages/extension/src/newtab/newtab.ts)、[`extensionBridge.ts`](../packages/web/src/bridge/extensionBridge.ts) 与新建 [`QuickCaptureModal.tsx`](../packages/web/src/components/QuickCaptureModal.tsx)（删除 `MockPopupModal.tsx`）：扩展宿主下点击「收藏」直接调用 `chrome.tabs.query({ currentWindow: true })` 列出所有真实打开标签页，支持勾选/全选批量抓取 L2 `/_favicon/` 图标写入目标分组；纯 Web 下透明提示浏览器安全限制并提供真实网址抓取保存。
  - `[web]` 全面清除 Mock 接入真实后台：精简 [`seedData.ts`](../packages/web/src/data/seedData.ts)（删除 49 条假书签、`Kevin` 假账号、3 条假 Passkey 与假标签页）；[`webauthnClient.ts`](../packages/web/src/auth/webauthnClient.ts) 去除所有离线假登录/假密钥兜底，新增真实账号注册 `registerWithPassword`、查询 `fetchAccountSecurity`、删除 `deletePasskeyRecord` 与关闭 `disableTotpOnServer`；[`AuthPage.tsx`](../packages/web/src/components/AuthPage.tsx) 支持登录/注册切换；[`AccountTab.tsx`](../packages/web/src/components/settings/AccountTab.tsx) 与 [`useWorkspacePersistence.ts`](../packages/web/src/hooks/useWorkspacePersistence.ts) 自动清理旧 Mock 快照并从 PocketBase 拉取真实分组、书签、Passkey 与 TOTP 状态。
- **验证与实测结果**：
  - 单测与构建：`pnpm test`（32/32 通过）、`pnpm run build`（`shared` / `web` / `extension` 0 错误）。
  - 真实后端联调：本地单容器 PocketBase `127.0.0.1:8090` 与 `http://localhost:5178/` 全链路注册、登录、新建分组/节点、切组 3D 波浪动画与日历默认展开均通过实测。
- **关联文档更新**：[`02-ui-ux-and-performance.md`](./02-ui-ux-and-performance.md)、[`04-extension-and-bridge.md`](./04-extension-and-bridge.md)、[`README.md`](./README.md)、[`07-iteration-log.md`](./07-iteration-log.md)。

---

## v1.1.2 — 晶透光学琉璃 × 商务烫金（四角细金线 + 菱格暗纹）融合版（2026-12-23）

- **迭代目标**：将清透光学玻璃的通透壁纸呼吸感与名片级烫金工艺（四角 `1px` 直折角细金线 `┌ ┐ └ ┘` + 渐隐菱形暗纹 + 渐隐金线分隔 + 描边香槟金胶囊）融合呈现。
- **核心变更**：
  - `[web]` [`index.css`](../packages/web/src/index.css)、[`EnvHudPopover.tsx`](../packages/web/src/components/EnvHudPopover.tsx)、[`TopDock.tsx`](../packages/web/src/components/TopDock.tsx)、[`App.tsx`](../packages/web/src/App.tsx)：磁贴、顶栏胶囊、日历、搜索框与多环境面板恢复高透亮色/熏黑琉璃玻璃基底（接入 `--glass-blur` / `--glass-opacity` 实时可调），同时完整保留四角 `1px` 直角金线、边缘渐隐菱形细金线暗纹、渐隐金线分隔与光标 3D 晃动流光；多环境浮层调整为 `0.88→0.78` + `blur(20px)` 以兼顾通透与底层文字清晰度。
- **验证与实测结果**：
  - 构建与单测：`pnpm test`（32/32 通过）、`pnpm run build`（全包 0 错误）。
  - 浏览器实测：`http://localhost:5178/`（1440×900）0 控制台错误，亮色壁纸下琉璃透光与四角细金线/菱格暗纹融合清晰自然。
- **关联文档更新**：[`AGENTS.md`](../AGENTS.md)、[`02-ui-ux-and-performance.md`](./02-ui-ux-and-performance.md)、[`07-iteration-log.md`](./07-iteration-log.md)。

---

## v1.1.1 — 商务名片级雪白素纸烫金（四角直折角细金线 + 菱格暗纹）精修（2026-12-23）

- **迭代目标**：按用户提供的商务烫金名片参考图精修视觉语言，彻底去除偏黄米色卡底、厚重黑金激活块与亮黄边框，升级为纯净雪白素纸、四角 `1px` 直角细金线（`┌ ┐ └ ┘`）、渐隐菱形格纹暗纹与哑光香槟金描边胶囊。
- **核心变更**：
  - `[web]` [`index.css`](../packages/web/src/index.css)：基底升级为纯净雪白素纸 `#FFFFFF → #FFFEFC`；`.hud-corners` 以零额外 DOM 纯 CSS 渲染四角 `1px` 直折角细金线；卡片/浮层/日历/搜索栏新增边缘渐隐 `45°/-45°` 细金菱形暗纹与 `.gold-hairline-divider` 渐隐金线分隔。
  - `[web]` [`EnvHudPopover.tsx`](../packages/web/src/components/EnvHudPopover.tsx)、[`TopDock.tsx`](../packages/web/src/components/TopDock.tsx)、[`CalendarWidget.tsx`](../packages/web/src/components/CalendarWidget.tsx)、[`PrismSearchBar.tsx`](../packages/web/src/components/PrismSearchBar.tsx)、[`HeroClock.tsx`](../packages/web/src/components/HeroClock.tsx)、[`KtabLogo.tsx`](../packages/web/src/components/KtabLogo.tsx)、[`ShortcutCard.tsx`](../packages/web/src/components/ShortcutCard.tsx)、[`App.tsx`](../packages/web/src/App.tsx)：统一为低饱和哑光香槟古铜金（`#8E7347 ~ #DDCCB0`）与描边素白胶囊风格，去除多环境行与顶栏激活态的厚重黑底块。
- **验证与实测结果**：
  - 单测与构建：`pnpm test`（32/32 通过）、`pnpm run build`（全包 0 错误，Web CSS `78.81 kB`）。
  - 浏览器实测：`http://localhost:5178/`（1440×900）0 控制台错误，视觉与多环境悬停 3D 倾斜表现全部达标。
- **关联文档更新**：[`AGENTS.md`](../AGENTS.md)、[`02-ui-ux-and-performance.md`](./02-ui-ux-and-performance.md)、[`07-iteration-log.md`](./07-iteration-log.md)。

---

## v1.1.0 — 18K 烫金高级质感重塑与多环境 3D 悬停晃动修复（2026-12-23）

- **迭代目标**：根治展开多环境浮层时鼠标滑动失去 3D 倾斜晃动的交互缺陷，并全面弃用透明毛玻璃（`backdrop-filter`）材质，升级为亮色珠光素笺 / 暗壁纸曜石黑金的 18K 香槟烫金高级材质体系。
- **核心变更**：
  - `[web]` **多环境卡面 + 浮层双端 3D 物理晃动修复**：[`ShortcutCard.tsx`](../packages/web/src/components/ShortcutCard.tsx) 移除 `handleMouseMove` 中的 `envDockOpen` 短路拦截，改由 `outerRef.current?.contains(e.target)` 精准区分卡面与 Portaled 浮层并惰性补读 `rectRef`；[`EnvHudPopover.tsx`](../packages/web/src/components/EnvHudPopover.tsx) 保持外层 `fixed` 定位容器与隐形桥接带绝对静止，内层 `.env-hud-surface` 通过 `requestAnimationFrame`（0 React `setState`）驱动平滑 3D 微倾晃动与 `--mx`/`--my` 金箔折光。
  - `[web]` **18K 香槟烫金高级材质全面升级**：[`index.css`](../packages/web/src/index.css)、[`TopDock.tsx`](../packages/web/src/components/TopDock.tsx)、[`PrismSearchBar.tsx`](../packages/web/src/components/PrismSearchBar.tsx)、[`CalendarWidget.tsx`](../packages/web/src/components/CalendarWidget.tsx)、[`EnvHudPopover.tsx`](../packages/web/src/components/EnvHudPopover.tsx)、[`AppearanceTab.tsx`](../packages/web/src/components/settings/AppearanceTab.tsx) 等前景载体全面移除 `backdrop-filter`，升级为亮壁纸珠光象牙白瓷素笺 + 18K 双层压印金边 / 24K 动态流光边框，暗壁纸自适应哑光曜石黑漆 + 18K 拉丝烫金，同时 100% 保留原版彩色品牌图标与原有 `AppearanceConfig` Schema 兼容。
  - `[extension]` [`packages/extension/public/newtab.html`](../packages/extension/public/newtab.html) 与 [`packages/extension/public/popup.html`](../packages/extension/public/popup.html) 同步对齐温润珠光白瓷 + 18K 香槟烫金视觉语言。
  - `[docs]` 更新 [`AGENTS.md`](../AGENTS.md) 第 2 条视觉铁律、[`02-ui-ux-and-performance.md`](./02-ui-ux-and-performance.md)、[`05-pitfalls-and-anti-patterns.md`](./05-pitfalls-and-anti-patterns.md)（更新 `BAN-02` 并新增 `PIT-20`）、[`06-adr-decisions.md`](./06-adr-decisions.md)（新增 `ADR-011`）及本迭代台账。
- **验证与实测结果**：
  - 单测与构建：`pnpm test`（32/32 通过）、`pnpm run build`（全包 0 错误，待 `@qa` 终局复测）。
  - 浏览器实测：交由 `@qa` 在 `http://localhost:5178/`（1440×900）实测多环境卡面与 `.env-hud-surface` 3D 晃动物理量、亮/暗壁纸 18K 烫金视觉截图及 0 `backdrop-filter` / 0 控制台错误。
- **关联文档更新**：[`AGENTS.md`](../AGENTS.md)、[`02-ui-ux-and-performance.md`](./02-ui-ux-and-performance.md)、[`05-pitfalls-and-anti-patterns.md`](./05-pitfalls-and-anti-patterns.md)、[`06-adr-decisions.md`](./06-adr-decisions.md)（`ADR-011`）、[`07-iteration-log.md`](./07-iteration-log.md)。

---

## v1.0.2 — 三轮全仓代码解耦、GPU 性能深度治理与 12/12 浏览器 E2E 闭环（2026-12-23）

- **迭代目标**：通过严格的 3 轮全仓代码 Review（Round 1 性能与清理 → Round 2 巨石组件拆分与复用抽取 → Round 3 泄漏/边界/安全加固）与 Phase B 真实 Chrome 12 项端到端实操验收，彻底消除 GPU 渲染瓶颈、巨石代码与边界缺陷。
- **核心变更**：
  - `[shared]` 新增纯工具模块 [`packages/shared/src/url.ts`](../packages/shared/src/url.ts)（`normalizeHttpUrl`、`formatShortHost`、`deriveFallbackLetters`、`decodeHtmlEntities`、`ACCENT_COLOR_PALETTE`、`GROUP_ACCENT_PALETTE`、`PROJECT_ENV_TONES`）与 [`url.test.ts`](../packages/shared/src/url.test.ts)，单测增至 32/32。
  - `[web]` **Round 1 渲染负载治理**：消除空闲无限动画（`prism-spin` 仅聚焦态运行、时钟移除 `clock-sheen` 与双层 `drop-shadow`）；移除磁贴 `preserve-3d`、常态 `filter: blur()` 与 74 处 `drop-shadow`，将每张卡片 6 个空装饰 `div` 精简为 1 个；清理 [`index.css`](../packages/web/src/index.css) 21 组历史废弃样式（`1180 → 670` 行）；[`LiquidPrismCanvas.tsx`](../packages/web/src/components/LiquidPrismCanvas.tsx) 补齐 `visibilitychange` 后台暂停。
  - `[web]` **Round 2 消除巨石组件**：[`App.tsx`](../packages/web/src/App.tsx)（`1455 → 643` 行）抽取 4 个业务 Hooks（`useWorkspacePersistence` / `useWorkspaceSync` / `useExtensionBridgeSync` / `useWorkspaceActions`）；[`SettingsModal.tsx`](../packages/web/src/components/SettingsModal.tsx)（`1309 → 224` 行）拆分为 5 个独立 Tab 模块（`components/settings/*`）；[`ShortcutCard.tsx`](../packages/web/src/components/ShortcutCard.tsx) 拆出 [`EnvHudPopover.tsx`](../packages/web/src/components/EnvHudPopover.tsx)；沉淀 3 个复用 UI 原语（`components/ui/{ModalShell,OtpCodeInput,SegmentedControl}.tsx`）。
  - `[web]` **Round 3 与 Phase B E2E 闭环修复**：移除 `.ktab-scroll` 上的 `contain: layout` 并将 `<DragOverlay>` Portal 到 `document.body`（彻底修复拖拽垂直偏移 `+245px`）；[`ContextMenu.tsx`](../packages/web/src/components/ContextMenu.tsx) 增补 `useLayoutEffect` 实时尺寸视口夹紧与滚动兜底；[`EnvHudPopover.tsx`](../packages/web/src/components/EnvHudPopover.tsx) 放宽 `maxListHeight` 上限至 `340px` 消除 6 环境底行副标题半行裁切；[`AccountTab.tsx`](../packages/web/src/components/settings/AccountTab.tsx) 展开 TOTP 二维码时平滑 `scrollIntoView`；[`ConfirmDialog.tsx`](../packages/web/src/components/ConfirmDialog.tsx) 捕获阶段隔离 `Escape`。
  - `[server]` [`main.pb.js`](../packages/server/pb_hooks/main.pb.js)（`954 → 114` 行）按 PocketBase Goja VM 池规范拆分为 `ktab_lib.js` / `ktab_meta.js` / `ktab_passkey.js` / `ktab_totp.js`，加固 Passkey Challenge 单次消费防重放与 256 有界清理；[`packages/cf-worker/src/index.ts`](../packages/cf-worker/src/index.ts) 加固 `redirect: "manual"` 3 跳逐跳 SSRF 拦截。
  - `[extension]` 复用 `@ktab/shared` 纯 URL/实体工具、清理死代码并完善按 `tabId` 的 badge 定时器清理。
  - `[docs]` 沉淀 [`AGENTS.md`](../AGENTS.md) 与完整 [`.wiki/`](./README.md) 工程知识库（`README` + `01~07`）。
- **验证与实测结果**：
  - 浏览器性能对比（1440×900 Chrome 实测）：空闲 DOM `740 → 565`、空装饰 `div` `213 → 38`（**-82.2%**）、`filter: blur()` `35 → 0`、`drop-shadow` `74 → 0`、空闲无限动画 `5 → 0`；12 连切分组帧耗时 P95 `183.3ms → 16.8ms`（**-90.8%**，Long Tasks `4 → 0`）；6 环境 HUD 扫滑 Max `549.9ms → 16.8ms`（**-96.9%**）。
  - 真实 Chrome 12/12 全功能点 E2E 验收 100% 通过，全程 `console.error = 0`、`pageerror = 0`。
  - 全仓单测 `32/32` 通过，全包构建与 JS 语法检查 0 错误。

---

## v1.0.1 — 全宽 TopDock 布局、双缓冲壁纸池与纯 CSS 多环境悬浮优化（2026-12-23）

- **迭代目标**：响应大屏实测反馈，解决高频切分组卡顿、多环境悬浮列表扫滑跟手性、行黑框/序号箭头重叠、底行浮层向上弹出定位冲突及顶栏宽屏对齐问题。
- **核心变更**：
  - `[web]` [`DaylightCanvas.tsx`](../packages/web/src/components/DaylightCanvas.tsx) 废弃全屏 `clip-path` 与 `mix-blend-mode`，改用常驻持久壁纸图层池（`opacity` + `transform` 可打断 GPU 合成）与纯 `translate3d` 半透明琥珀光刃；`useWallpaperTone` 同步命中内存缓存避免明暗闪烁。
  - `[web]` 彻底删除 `hoveredEnvId` React 状态，改用纯 Tailwind `group/row` 控制多环境行底色/边框、左侧光条与右侧 `<kbd>` / `<ArrowUpRight>` 互斥显隐；修复底行向上弹出改用 `bottom` 定位与反向系泊线（`flex-col-reverse`）；`saveWorkspaceToDb` 改为 500ms 防抖落盘，普通网页跳过 `KTAB_THEME_SYNC` 64px 缩略图编码；[`main.tsx`](../packages/web/src/main.tsx) 在 `DEV` 模式自动注销残留 Service Worker。
  - `[web]` [`TopDock.tsx`](../packages/web/src/components/TopDock.tsx) 移除 `max-w-[1220px] mx-auto`，改为全宽 `md:grid md:grid-cols-[1fr_auto_1fr]`，实现左 `K ktab` 与左上角 `left-5` 日历严格左对齐、中分组居中、右操作区贴边。
- **验证与实测结果**：`pnpm --filter @ktab/web build` 0 错误；`@ktab/shared` 单测 26/26 通过。

---

## v1.0.0 — `ktab` Monorepo 全栈生产级架构落地（2026-12-22）

- **迭代目标**：基于定稿 UI Demo 构建完整的 Monorepo 生产工程，打通 Local-First 存储、PocketBase 多端实时同步、无密码 Passkey/TOTP 鉴权、4 级图标瀑布流、Chrome MV3 极薄扩展与自动化部署链路。
- **核心变更**：
  - `[core]` 建立根 `pnpm-workspace.yaml`、`package.json`、`tsconfig.base.json`、`.gitignore` 与零依赖共享包 [`packages/shared/`](../packages/shared/)（`schema.ts`、`id.ts`、`bridge.ts`、`sync-merge.ts` + 26 个 Vitest 单测）。
  - `[web]` 落地 [`packages/web/`](../packages/web/)（固定端口 `5178`），100% 保留定稿视觉与交互，并接入真实 IndexedDB（`localDb.ts`）、PocketBase SDK + Outbox + SSE + `BroadcastChannel` 同步引擎（`syncEngine.ts`）、扩展桥接客户端（`extensionBridge.ts`）、L1~L4 图标解析与 WebP 压缩（`iconResolver.ts`）、WebAuthn/TOTP 客户端（`webauthnClient.ts`）与 PWA Service Worker（`public/sw.js`、`manifest.webmanifest`）。
  - `[extension]` 落地 [`packages/extension/`](../packages/extension/) Chrome MV3 极薄壳（最小 4 权限 + 可选 `<all_urls>`、0ms 防白屏 `newtab`、WebAuthn `iframe allow` 委托、右键菜单与一键收藏 Popup、4 尺寸浅色几何 K 图标）。
  - `[server]` 落地单容器 PocketBase v0.25.9（无 Caddy，绑定 `127.0.0.1:8090`）、6 张用户隔离表迁移（`1700000001_init_ktab.js`）、Goja JSVM Hooks（安全缓存头、SSRF 拦截 `/api/ktab/fetch-meta`、无 `authenticatorAttachment` Passkey + 20+ AAGUID 表、RFC 6238 TOTP）、[`packages/cf-worker/`](../packages/cf-worker/)、[`scripts/sync-brand-icons.mjs`](../scripts/sync-brand-icons.mjs)、GitHub Actions 工作流（`deploy-web.yml` / `release-ext.yml`）与中文 [`README.md`](../README.md)。
- **验证与实测结果**：全 5 包构建与类型检查 0 错误，跨包协议与字段对齐审计通过。

---

## v0.1 — 亮色光学玻璃 UI Demo 视觉与交互定稿（2026-12-22）

- **迭代目标**：在独立沙盒 [`demo/`](../demo/)（历史快照归档于 [`demo-v1-snapshot/`](../demo-v1-snapshot/)）中快速迭代并锁定产品视觉语言、空间布局与核心交互范式。
- **核心定型成果**：
  - 确立亮色清透光学玻璃体系（零乳白磨砂、零白卡片边框、零 AI 紫粉渐变、保留原版品牌图标、曜石黑 + 琥珀金精密点缀）与重新设计的浅色几何 `KtabLogo`（去除 `FAST`）；
  - 定型全套桌面交互：极简 V1 方形磁贴（静止 `.tile-hit-zone` 防边缘悬停抖动、零角标/灰点/底点）、Portaled 垂直多环境 HUD 列表（取代卡片内斜切/坍缩方案，支持 `1~9` 快捷键与连续点击）、左上角极简法定节假日日历（含农历与 `休`/`班`，移除 iCloud 同步）、搜索框 52px 专属走廊引擎切换、明暗壁纸自适应墨色、`ConfirmDialog` 统一二次确认，以及全屏 `AuthPage` 与 5-Tab `SettingsModal`（Passkey 绑定去除手动平台下拉框，移除 Email OTP）。
