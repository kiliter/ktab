# 05 · 历史踩坑实录与绝对禁止反模式红线库

> 导航：[Wiki 首页](./README.md) · [总架构与同步](./01-architecture-and-sync.md) · [UI/UX 与性能预算](./02-ui-ux-and-performance.md) · [服务端与安全](./03-server-auth-and-deploy.md) · [Chrome 扩展与桥接](./04-extension-and-bridge.md) · [ADR 决策档案](./06-adr-decisions.md)

> **强制阅读契约**：本文档记录了 `ktab` 从 UI Demo 打磨到 `v1.0.2` 三轮全仓代码 Review 与 12/12 浏览器 E2E 验收过程中**所有用户明确否决的反模式**与**真实发生过的线上/性能/安全坑点**。任何开发者或 AI Agent 修改代码前必须先核对本清单，**绝对禁止重复踩坑**；未来每修复一处典型 Bug 或性能回退，必须按 [AGENTS.md](../AGENTS.md) 规范追加到本文档。

---

## 一、用户明确否决的产品 / UI 反模式禁令清单（18 项红线）

以下 18 项均为产品演进中**已被用户明确否决并移除**的设计或方案，任何后续迭代严禁回流：

| 编号 | 绝对禁止的反模式 | 正确规范（必须遵守） |
| :--- | :--- | :--- |
| **BAN-01** | **使用 `5173`（或 `5174`）作为本地 Web 开发/预览端口** | 全仓统一固定 **`5178`** 端口（[vite.config.ts](../packages/web/vite.config.ts)、[seedData.ts](../packages/web/src/data/seedData.ts)、[newtab.html](../packages/extension/public/newtab.html)、[README.md](../README.md)）。 |
| **BAN-02** | **发黄米色卡底、厚重乳白雾面磨砂、纯白亮边或大面积厚重黑金实心块** | 坚守**晶透光学琉璃 × 商务烫金**融合质感：高透琉璃玻璃基底（随 `--glass-blur`/`--glass-opacity` 可调，壁纸柔和透出）+ 四角 `1px` 直折角细金线（`┌ ┐ └ ┘`）+ 边缘渐隐菱形暗纹 + 低饱和哑光香槟古铜金（`#8E7347 ~ #DDCCB0`）描边胶囊（暗壁纸自适应熏黑琉璃细金线）。 |
| **BAN-03** | **“AI 味” 紫粉渐变配色、俗气土豪黄、赛博橙（`#F97316`）或廉价大光晕** | 坚持高定克制色系：深暖曜石黑（`#171512` / `#1C1917`）+ 18K 多阶香槟烫金（`#8C6620` 古铜暗部 → `#D4AF37` 缎金 → `#FFF8DC` 24K 镜面高光）。 |
| **BAN-04** | **Logo 保留 `FAST` 字样或深色黑底图标** | 品牌标识统一为 `ktab`（无 `FAST`），采用浅色晶透几何 `K + 琥珀折片` 标志（[KtabLogo.tsx](../packages/web/src/components/KtabLogo.tsx) 与扩展 PNG 图标）。 |
| **BAN-05** | **篡改/强行单色化/重绘官方原版品牌图标** | 必须原样展示 `public/brand-icons/` 官方彩色 SVG，零色罩、零额外滤镜破坏原图质感。 |
| **BAN-06** | **卡片内多环境斜切分割、扇形展开、卡片坍缩分裂** | 多环境统一使用独立 Portaled 悬浮垂直列表（[EnvHudPopover.tsx](../packages/web/src/components/EnvHudPopover.tsx)），点击某环境后列表保持常驻方便连续点开多环境，且底行自适应向上翻转。 |
| **BAN-07** | **多环境磁贴上叠加左上角 `Layers` 角标、灰点或底部状态圆点** | 保持极简 V1 方形晶透磁贴纯净外观，不在磁贴四角或底部堆砌角标/圆点指示器。 |
| **BAN-08** | **时钟两侧增加“侧翼装饰组件”或时钟下方重复日期胶囊** | 居中纪念碑大时钟（[HeroClock.tsx](../packages/web/src/components/HeroClock.tsx)）保持纯净，仅显示时间与底部秒数进度条；日期与节假日完全归口左上角日历组件。 |
| **BAN-09** | **日历集成 iCloud / CalDAV 外部日程同步** | 左上角简版日历（[CalendarWidget.tsx](../packages/web/src/components/CalendarWidget.tsx)）仅保留纯本地中国法定节假日 `休`/`班`、农历、二十四节气与国际节日，零外部日历同步。 |
| **BAN-10** | **顶栏 `TopDock` 使用 `max-w-[1220px] mx-auto` 导致大屏左右不贴边** | 顶栏必须全宽三列网格 `w-full px-5 md:grid md:grid-cols-[1fr_auto_1fr]`，左列 `K ktab` 与 `left-5` 日历严格左对齐（`20px`），中列分组胶囊绝对居中，右列操作区紧贴视口右侧。 |
| **BAN-11** | **使用 Email OTP（邮件验证码）作为登录/双因子方式** | 认证体系仅支持标准 WebAuthn Passkey、RFC 6238 6 位 TOTP 验证器与账号密码（+TOTP），全仓零 Email OTP 代码与 UI。 |
| **BAN-12** | **Passkey 绑定页提供手动“平台类型下拉框”或传 `authenticatorAttachment`** | 点击“添加 Passkey”直接调用浏览器标准 `navigator.credentials.create` 且**严格省略 `authenticatorAttachment`**，同时兼容 Bitwarden Chrome 扩展与本地生物识别，由后端通过 AAGUID 自动识别提供方名称。 |
| **BAN-13** | **在 Docker 编排中内置 Caddy 反向代理** | 用户宿主机已运行 **Lucky** 统一管理反代与 HTTPS 证书；`packages/server/` 仅提供单容器 PocketBase 并绑定 `127.0.0.1:8090:8090`。 |
| **BAN-14** | **使用浏览器原生 `window.confirm` / `window.alert` 处理破坏性操作** | 全部破坏性操作（删书签、删非空分组、删搜索引擎、解绑 Passkey、重置数据）统一走自定义玻璃态二次确认框 [ConfirmDialog.tsx](../packages/web/src/components/ConfirmDialog.tsx)。 |
| **BAN-15** | **未经明确指示修改 `demo/` 或 `demo-v1-snapshot/` 历史基线目录** | `demo/` 与 `demo-v1-snapshot/` 为历史终稿视觉基线存档，日常生产迭代仅修改 `packages/*`、`scripts/`、`.github/` 与文档。 |
| **BAN-16** | **未登录暴露空工作台并弹出“已清除演示 Mock 数据”等开发态横幅，或开放公开自助注册** | 系统启动优先探测 `GET /api/ktab/system/status`：0 用户时自动重定向至 [`SetupWizardPage.tsx`](../packages/web/src/components/SetupWizardPage.tsx) 创建首位管理员；已初始化但未登录时自动进入 [`AuthPage.tsx`](../packages/web/src/components/AuthPage.tsx)。PocketBase 永久设置 `users.createRule = null`，仅管理员可在设置页管理成员账号。 |
| **BAN-17** | **在登录页堆砌 `Passkey \| TOTP 口令 \| 密码登录` 三栏 Tab 或将 TOTP 当作平级独立登录 Tab** | 登录页采用 Cloudreve 风格极简渐进流：首屏仅呈现 `电子邮箱` 输入框 + `下一步` 主按钮 + 分割线 + `使用通行密钥器登录` 按钮；点击下一步后进入 `密码` 输入；仅当该账号已启用 TOTP 时在密码校验通过后自动切入 6 位 TOTP 两步验证（2FA）。 |
| **BAN-18** | **可滚动弹窗在外层容器使用 `overflow-y-auto` 导致头部标题栏或底部操作按钮随表单内容滚出屏幕** | 全仓所有弹窗统一采用 [`ModalShell.tsx`](../packages/web/src/components/ui/ModalShell.tsx) 的 `header` / `footer` 固定插槽（或显式 `flex flex-col overflow-hidden` + `shrink-0` 头尾 + `flex-1 min-h-0 overflow-y-auto` 中部滚动区），确保关闭、保存、删除按钮任何时候都停留在视口内。 |

---

## 二、工程、性能与安全历史踩坑复盘（20 条实战记录）

### A. 布局、交互与渲染性能坑点

#### PIT-01：`contain: layout` 导致 `@dnd-kit` 拖拽浮层垂直偏移 `+245px`
- **症状**：在工作台拖动第 1 行卡片向右移动 1 格时，`<DragOverlay>` 悬浮层落在鼠标下方约 `245px`（第 3 行位置），松手后卡片被错误排到下两行。
- **根因**：Round 1 中给 `<main class="ktab-scroll">`（距视口顶部约 `245px`）添加了 `contain: layout style;`。按 CSS Containment 规范，`contain: layout` 会让该元素成为内部 `position: fixed` 子元素的包含块，导致未 Portal 的 `<DragOverlay>`（`position: fixed; top: 0; left: 0`）坐标系整体下移 `mainRect.top`。
- **正确解法**：从 [index.css](../packages/web/src/index.css) 的 `.ktab-scroll` 移除 `contain: layout`，并在 [App.tsx](../packages/web/src/App.tsx) 中将 `<DragOverlay>` 通过 `createPortal(..., document.body)` 挂载到 `document.body`。
- **禁止写法**：严禁在包含 `position: fixed` 子元素或 `@dnd-kit` `<DragOverlay>` 的滚动祖先上设置 `contain: layout` / `contain: paint` / `transform` / `filter`。

#### PIT-02：卡片本体直接绑定 `:hover` 位移触发底边 `2px` 鬼畜抖动
- **症状**：鼠标悬停在磁贴底部边缘 `1~3px` 处时，卡片向上抬升 `translateY(-4px)` 后鼠标脱离卡片，卡片下落又重新触发 `:hover`，导致 60Hz 高频鬼畜抖动。
- **根因**：触发 `:hover` 的命中区与发生位移的视觉卡片是同一个 DOM 节点。
- **正确解法**：在 [ShortcutCard.tsx](../packages/web/src/components/ShortcutCard.tsx) 中分离静止外层命中区 `.tile-hit-zone`（永不位移）与内层视觉体 `.tech-tile`（仅由外层悬停驱动视觉抬升）。
- **禁止写法**：禁止直接对发生 `translateY` 的卡片本体绑定导致命中框移出光标的 `:hover` 状态。

#### PIT-03：底行多环境浮层 `translateY(-100%)` 被入场动画终态覆盖导致向上弹出失败
- **症状**：悬停底行卡片（如 `数据中台 BI`）时，向上弹出的多环境 HUD 列表没有上移，反而向下覆盖磁贴并被屏幕底边裁切。
- **根因**：[index.css](../packages/web/src/index.css) 中 `.env-hud-dock` 挂载了 `animation: env-dock-in 180ms ... both`，其 `100%` 关键帧 `transform: translate3d(0, 0, 0) scale(1)` 因 `both` 保持终态，强行覆盖了元素行内样式 `transform: translateY(-100%)`。
- **正确解法**：[ShortcutCard.tsx](../packages/web/src/components/ShortcutCard.tsx) 与 [EnvHudPopover.tsx](../packages/web/src/components/EnvHudPopover.tsx) 在 `placement === 'top'` 时改用 `bottom: window.innerHeight - rect.top + gap` 定位（彻底去掉行内 `translateY(-100%)`），并配合 `flex-col-reverse` + `bg-gradient-to-t` 翻转系泊线；同时将 6 行 `maxListHeight` 上限放宽至 `340px` 消除第 6 行副标题半行裁切。
- **禁止写法**：禁止在带 `animation-fill-mode: both/forwards` 修改 `transform` 的浮层容器上再用行内 `transform` 做方向定位。

#### PIT-04：React Portal 事件冒泡 + `hoveredEnvId` 状态导致多环境列表扫滑掉帧（Max `549.9ms`）
- **症状**：鼠标在 6 行多环境悬浮列表间快速上下滑动时明显卡顿掉帧，且曾出现黑色粗边框与右侧 `<kbd>1..6</kbd>` 和 `<ArrowUpRight>` 图标重叠。
- **根因**：
  1. React `createPortal` 的合成事件仍沿组件树冒泡至父卡片 `.tile-hit-zone` 的 `onMouseMove`，每移动 1px 都调用 `getBoundingClientRect()` 强制同步回流并改写父卡片 3D `transform`；
  2. 用 React `hoveredEnvId` state 驱动悬停，滑过 6 行触发高频整组件重渲染与 SVG 挂载/卸载；
  3. 列表行叠加 `transition-all` 与 `box-shadow` 过渡，在 `backdrop-filter` 浮层内每帧重算模糊；仅依赖外部自定义类覆盖边框/箭头显隐在样式未命中时回退为黑框与重叠。
- **正确解法**：
  1. Portal 根容器添加 `onMouseMove={(e) => e.stopPropagation()}`，且 `envDockOpen` 为 `true` 时暂停父卡片 3D 计算；父卡片 `onMouseEnter` 单次缓存 `rectRef` + `requestAnimationFrame` 合帧更新；
  2. 彻底删除 `hoveredEnvId` state，在 [EnvHudPopover.tsx](../packages/web/src/components/EnvHudPopover.tsx) 行 JSX 上直接用显式 Tailwind `group/row`（如 `opacity-100 group-hover/row:opacity-0` 与 `opacity-0 group-hover/row:opacity-100`）与精确 `transition-[transform,background-color,color,border-color] duration-100` 实现 **0 React 重渲染**纯 CSS 悬停。
- **禁止写法**：严禁在高频悬浮列表行上使用 React `hoveredId` state、严禁使用 `transition-all` 或动态 `box-shadow` 过渡。

#### PIT-05：未聚焦搜索框 `prism-spin` 24 小时主线程光栅化与时钟无限动画
- **症状**：页面完全静止无操作时，Chrome 仍持续运行 5 个无限动画，`@property --prism-angle` + `conic-gradient` + `filter: blur(14px)` 无法下沉至纯 GPU 合成器，每帧消耗主线程光栅化算力。
- **根因**：`.prism-search-shell::before` / `::after` 未区分聚焦状态全天候运行 `prism-spin`，且 `.prism-clock-text` 叠加无限 `clock-sheen` 与双层 `filter: drop-shadow`、冒号带 `animate-pulse`。
- **正确解法**：[index.css](../packages/web/src/index.css) 仅在 `.prism-search-shell[data-focused="true"]::before` 时启用 `prism-spin`，`::after` 去掉 `filter: blur(14px)` 改用零模糊径向渐变；[HeroClock.tsx](../packages/web/src/components/HeroClock.tsx) 与 `.prism-clock-text` 改为静态色值 + 轻量 `text-shadow`，实现空闲态 **`0` 个运行中无限动画**。
- **禁止写法**：严禁给空闲常驻元素挂载无限运行的非合成器动画（`@property` / `background-position` / `filter` 动画）。

#### PIT-06：49 张卡片叠加 35 层 `blur` + 74 层 `drop-shadow` + `clip-path` 全屏切壁纸严重掉帧
- **症状**：高频连续切换分组/壁纸时平均帧耗时 `36.8ms`、`P95 = 183.3ms`，出现最高 `373ms` Long Task。
- **根因**：
  1. 壁纸切换使用全屏 `clip-path: polygon(...)` + `mix-blend-mode: screen` + 每次切换 `new Image().decode()` 重建 DOM，在 40+ 毛玻璃卡片下方触发每帧全屏重光栅化与背景读回；
  2. 每张磁贴内嵌 6 个空装饰 `div`（含常驻 `filter: blur(14px)` 的 `.chromatic-floor`、`transform-style: preserve-3d`、图标与文字上的 `drop-shadow`）；
  3. 切 Tab 首帧同步调用 `saveWorkspaceToDb()`（全量 `JSON.stringify` + `localStorage` + IndexedDB 事务）与同步 `canvas.toDataURL()` 生成壁纸缩略图；
  4. 时钟每秒 `setInterval` 写在 `App.tsx` 顶层，每秒重渲染整棵组件树。
- **正确解法**：
  1. [DaylightCanvas.tsx](../packages/web/src/components/DaylightCanvas.tsx) 改为**常驻持久壁纸图层池** + 原生可打断 `opacity`/`transform` GPU 合成（无 `clip-path`、无 `mix-blend-mode`）；
  2. 磁贴去 `preserve-3d`、去图标 `drop-shadow`、`.chromatic-floor` 收口为 `.tech-tile::before` 零模糊径向渐变、文字改轻量 `text-shadow`；
  3. [useWorkspacePersistence.ts](../packages/web/src/hooks/useWorkspacePersistence.ts) 改为 `500ms` 防抖写库 + `pagehide` 兜底；[useExtensionBridgeSync.ts](../packages/web/src/hooks/useExtensionBridgeSync.ts) 在普通标签页直接跳过缩略图生成、扩展内按 URL 缓存并延迟 `700ms`；
  4. 拆出独立 `React.memo` [HeroClock.tsx](../packages/web/src/components/HeroClock.tsx) 与 `React.memo` 卡片，高频切分组实测 `P95` 由 `183.3ms` 降至 `16.8ms`（`-90.8%`）。
- **禁止写法**：严禁在毛玻璃卡片群下方做全屏 `clip-path` / `mix-blend-mode` 动画；严禁给批量网格卡片常驻挂载 `filter: blur` / `drop-shadow` / `preserve-3d`；严禁在切 Tab 热路径同步序列化整库。

#### PIT-07：`74px` 大时钟负字距被秒数子元素继承导致字符重叠
- **症状**：时钟父容器设置紧凑负字距（如 `tracking-[-0.04em]`）后，右侧较小字号的秒数（如 `:08`）继承负字距产生数字挤压粘连。
- **正确解法**：在 [HeroClock.tsx](../packages/web/src/components/HeroClock.tsx) 中为小时/分钟主数字与秒数分别设置独立字距（主时间紧凑负字距，秒数显式 `tracking-[0.04em] tabular-nums` 正字距隔离）。
- **禁止写法**：禁止让大字号负字距直接级联影响到小字号附属数字或单位文本。

#### PIT-08：底行多环境卡片右键菜单展开“移动到分组”后超出视口底边无法点击
- **症状**：右键底行多环境卡片并展开“移动到分组”子项后，菜单高度增至 `430~600px`，底部操作按钮（如“删除节点”）掉出 `900px` 视口外无法点击。
- **根因**：[ContextMenu.tsx](../packages/web/src/components/ContextMenu.tsx) 早期把估算高度写死为 `320px` 且无动态重测与滚动兜底。
- **正确解法**：菜单容器加 `max-h-[calc(100vh-24px)] overflow-y-auto ktab-scroll`，并用 `useLayoutEffect` 监听 `[menu, showMoveSub]` 实测 `ref.current.offsetHeight/offsetWidth` 动态夹紧 `top`/`left`。
- **禁止写法**：禁止用固定写死的估算高度做动态可展开菜单的视口边界裁切。

#### PIT-09：设置中心展开 TOTP 二维码面板落在滚动折线下方不可见
- **症状**：在 `账号与安全` Tab（上方有多个已绑定 Passkey）点击“配置验证器”后，展开的二维码与 6 位输入框藏在滚动容器可视折线下方，用户以为点击无响应。
- **正确解法**：[AccountTab.tsx](../packages/web/src/components/settings/AccountTab.tsx) 给 TOTP 配置区绑定 `totpSetupRef`，展开后在 `requestAnimationFrame` 中自动调用 `scrollIntoView({ behavior: 'smooth', block: 'nearest' })`。
- **禁止写法**：禁止在可滚动设置面板底部动态展开核心交互区而不滚动入视野。

#### PIT-10：嵌套确认弹窗与底层模态框按 `Escape` 同时关闭
- **症状**：在 `SettingsModal` 或 `ShortcutModal` 上方弹出 `ConfirmDialog` 时，按一次 `Esc` 键同时把确认框和底层设置弹窗一起关掉。
- **根因**：两个组件都在 `window` 上注册了 `keydown` 监听，彼此未做消费标记。
- **正确解法**：[ConfirmDialog.tsx](../packages/web/src/components/ConfirmDialog.tsx) 在捕获阶段监听 `Escape` 并调用 `e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();`；[ModalShell.tsx](../packages/web/src/components/ui/ModalShell.tsx) 监听首行检查 `if (e.defaultPrevented) return;`。
- **禁止写法**：禁止多层叠加弹窗各自裸监听 `window` `Escape` 而不做事件拦截与层级隔离。

#### PIT-11：开发环境残留 `sw.js` 劫持旧样式导致 HMR 与修复“看似不生效”
- **症状**：修改 Tailwind / CSS 后刷新本地 `http://localhost:5178`，页面仍渲染旧版 CSS（甚至导致 `.env-row` 样式缺失出现黑框）。
- **根因**：曾经在同端口运行过生产预览注册了 Service Worker（[sw.js](../packages/web/public/sw.js)），其缓存了旧静态资源并在 `vite dev` 下继续拦截请求。
- **正确解法**：[main.tsx](../packages/web/src/main.tsx) 在 `import.meta.env.DEV` 时自动遍历 `navigator.serviceWorker.getRegistrations()` 注销开发端口残留的 Service Worker，仅在生产环境 `import.meta.env.PROD` 注册 `sw.js`。
- **禁止写法**：禁止在本地 Vite 开发模式注册 Service Worker 或忽略清理同端口历史残留 SW。

---

### B. Local-First 数据同步与 PocketBase 服务端坑点

#### PIT-12：IndexedDB 未水合完成前提前触发持久化，覆盖高清 WebP 壁纸与图标
- **症状**：刷新页面后，保存在 IndexedDB 中的高清自定义 WebP 壁纸与上传图标偶发丢失，被退化为缩略/裁剪数据或初始种子数据。
- **根因**：首帧挂载同步从 `localStorage` 读取经 `trimForFastSnapshot()` 裁剪过的轻量快照，在异步 `hydrateWorkspaceFromDb()` 尚未完成时，持久化 `useEffect` 就执行了 `saveWorkspaceToDb()`，把裁剪快照反写覆盖了 IndexedDB。
- **正确解法**：[useWorkspacePersistence.ts](../packages/web/src/hooks/useWorkspacePersistence.ts) 使用严格的 `dbHydrated` 状态门控，`hydrateWorkspaceFromDb().finally(() => setDbHydrated(true))` 完成前 `if (!dbHydrated) return;` 绝不允许写库。
- **禁止写法**：严禁在异步 IndexedDB 水合完成前执行任何全量写回覆盖。

#### PIT-13：默认种子数据使用非 15 位 PocketBase ID 导致云端同步无限重复创建
- **症状**：编辑默认预置分组或书签后同步到 PocketBase，云端与本地出现重复卡片/分组。
- **根因**：早期 [seedData.ts](../packages/web/src/data/seedData.ts) 使用 `'workspace'`、`'bm-nas-home'` 等可读字符串 ID，不满足 PocketBase `^[a-z0-9]{15}$` 规则，`syncEngine.ts` 因 `isValidPbId()` 为 `false` 每次都走 `create()` 生成新纪录。
- **正确解法**：所有种子数据与客户端新建记录一律使用合法唯一 15 位 `[a-z0-9]{15}` ID（如 `ktabgrp00000001`、`ktabbm000000001` 与 `@ktab/shared` `generatePbId()`）。
- **禁止写法**：严禁在任何会进入同步表的实体中使用非 15 位小写字母数字 ID。

#### PIT-14：PocketBase v0.23+ `new Collection(...)` 不再自动生成 `created`/`updated` 系统字段
- **症状**：在 PocketBase `v0.25.9` 下，`findRecordsByFilter("passkeys", ..., "-created", ...)` 静默报错退化为空列表，扩展端请求 `sort=sort_order,created` 返回 HTTP 400。
- **根因**：PocketBase v0.23+ 迁移 API 创建集合时不再隐式附带 `created` / `updated` 字段，必须显式声明 `type: "autodate"`。
- **正确解法**：[1700000001_init_ktab.js](../packages/server/pb_migrations/1700000001_init_ktab.js) 在 `ensureCollection()` 中为全部 6 张业务集合统一追加 `{ name: "created", type: "autodate", onCreate: true, onUpdate: false }` 与 `{ name: "updated", type: "autodate", onCreate: true, onUpdate: true }`。
- **禁止写法**：禁止在 PocketBase v0.23+ 迁移脚本中漏写 `autodate` 却在查询/排序中使用 `created` 或 `updated`。

#### PIT-15：PocketBase Filter 语法无 `null` 关键字，写 `deleted_at_ms = null` 直接报 HTTP 400
- **症状**：扩展 Popup 调用 `/api/collections/groups/records?filter=deleted_at_ms = 0 || deleted_at_ms = null` 返回 HTTP 400，无法刷新远端分组列表。
- **根因**：PocketBase Filter 语法中没有 `null` 字面量（会被解析为不存在的字段名），未赋值的 `number` 字段默认存储为 `0`。
- **正确解法**：[pocketbase.ts](../packages/extension/src/pocketbase.ts) 统一改为 `deleted_at_ms <= 0`。
- **禁止写法**：禁止在 PocketBase `filter` 查询串中出现 `= null` 或 `!= null`。

#### PIT-16：PocketBase Goja JSVM 池中顶层 `require()` 与模块命名陷阱
- **症状**：将 `main.pb.js` 拆分为多个 `.pb.js` 或在文件顶层共享变量调用 `require()` 时，PocketBase 多 Goja VM 池初始化报错或路由回调内找不到闭合上下文变量。
- **根因**：PocketBase 会把所有 `*.pb.js` 当作独立入口脚本执行，且每个 `routerAdd` 回调在独立隔离的 Goja VM 实例中运行，无法访问外部闭包变量。
- **正确解法**：辅助模块一律以普通 `.js` 命名（[ktab_lib.js](../packages/server/pb_hooks/ktab_lib.js)、[ktab_meta.js](../packages/server/pb_hooks/ktab_meta.js)、[ktab_passkey.js](../packages/server/pb_hooks/ktab_passkey.js)、[ktab_totp.js](../packages/server/pb_hooks/ktab_totp.js)），仅保留 [main.pb.js](../packages/server/pb_hooks/main.pb.js) 作为薄入口，并在每条 `routerAdd` 回调内部动态 `require(__hooks + "/...")`。
- **禁止写法**：禁止把辅助模块命名为 `*.pb.js`，禁止在 `routerAdd` 回调内引用文件顶层闭包变量或顶层 `require` 返回对象。

---

### C. 认证、扩展桥接与网络安全坑点

#### PIT-17：Passkey 无状态 `challengeToken` 校验漏掉单次消费导致 5 分钟 TTL 重放
- **症状**：使用无状态 HMAC `challengeToken` 分支完成注册/登录后，若未在服务端记录已消费状态，同一签名载荷在 5 分钟有效期内可被重放提交。
- **根因**：早期 `verifyClientDataChallengeAndOrigin()` 在 HMAC 校验通过后直接放行，未消费 `$app.store()` 记录，且 `$app.store()` 缺少过期清理机制会导致废弃挑战累积。
- **正确解法**：[ktab_passkey.js](../packages/server/pb_hooks/ktab_passkey.js) 通过 `isChallengeConsumed()` / `markChallengeConsumed()` 强制双路径单次原子消费（拦截同路径及跨路径重放），并通过 `trackBoundedStoreEntry()` 维护上限 `256` 条的有界索引自动清理过期项。
- **禁止写法**：禁止只验签 HMAC/TTL 而不做单次消费标记，禁止无上限向 `$app.store()` 写入临时键。

#### PIT-18：Cloudflare Worker `redirect: "follow"` 被 302 跳转内网/云元数据 IP 绕过 SSRF 防护
- **症状**：攻击者传入公网 URL（通过首跳 SSRF 校验），该公网 URL 返回 `302 Location: http://169.254.169.254/...`，若 `fetch` 使用 `redirect: "follow"` 且落回 `|| safeUrl`，会直接读取并返回内网/元数据响应体。
- **根因**：只校验了初始 URL 而未拦截跳转目标，且二次校验失败时误回退继续读取响应。
- **正确解法**：[packages/cf-worker/src/index.ts](../packages/cf-worker/src/index.ts) 实现 `safeFetchWithRedirects()`，页面与图标请求全部使用 `redirect: "manual"`，最多 3 跳逐跳解析 `Location` 并调用 `validateSafeUrl()`，任意跳转命中私网/元数据 IP 或超过跳数立即抛出 `SsrfRedirectError` 返回 HTTP 400。
- **禁止写法**：严禁在代理抓取接口中使用 `redirect: "follow"`，严禁在 URL 校验失败时使用 `|| fallbackUrl` 兜底放行。

#### PIT-19：定时器未清理与桥接 `serverUrl` 协议校验缺口
- **症状**：① React 组件卸载或连续触发提示时旧 `setTimeout` 误更新状态/提前清除新 Toast 或扩展徽章；② 扩展收到恶意或异常 `serverUrl`（如 `javascript:` / `file:`）时被补全前缀后写入存储。
- **正确解法**：
  1. Web 端全部 19 处 `setTimeout` 统一以 `useRef` 管理并在重触发/卸载时 `clearTimeout`（含异步 `requestActiveTabFromExtension()` 的 `cancelled` 守卫）；
  2. 扩展 [background.ts](../packages/extension/src/background.ts) 的 `flashBadge()` 按 `tabId` 维护 `badgeClearTimers` `Map` 清理旧定时器；[newtab.ts](../packages/extension/src/newtab/newtab.ts) 注册 `pagehide` 清理 watchdog；
  3. 扩展 [storage.ts](../packages/extension/src/storage.ts) 的 `normalizeBaseUrl()` 显式拒绝非 `http(s)` 协议前缀，[newtab.ts](../packages/extension/src/newtab/newtab.ts) 在 `KTAB_AUTH_SYNC` 写入前双重校验 `isHttpUrl` + `normalizeBaseUrl`，Web 端 [extensionBridge.ts](../packages/web/src/bridge/extensionBridge.ts) 严格校验 `event.source === window.parent` 且 `event.origin` 为 `chrome-extension://` 或 `moz-extension://`。
- **禁止写法**：禁止“发后不管”的裸 `setTimeout`，禁止对跨源 `postMessage` 仅靠 `data.type` 而不校验 `event.source`、`event.origin` 与 URL 协议。

#### PIT-20：多环境卡片打开浮层时 `envDockOpen` 提前短路 `handleMouseMove` 导致鼠标滑动无 3D 晃动
- **症状**：悬停多环境卡片（如 `无纸化业务平台` 4 环境）弹出浮层后，鼠标在磁贴卡面上滑动或在展开的环境面板上滑动均完全静止，丧失与单环境卡片一致的 3D 物理倾斜晃动与 24K 金箔高光折射。
- **根因**：Round 1 修复 Portal 冒泡（见 `PIT-04`）时，在 [ShortcutCard.tsx](../packages/web/src/components/ShortcutCard.tsx) 的 `handleMouseMove` 顶部额外加入了 `if (isDragging || isAnyDragging || envDockOpen) return;`；而多环境卡片在鼠标一进入 `handleCardMouseEnter` 时就立刻 `setEnvDockOpen(true)`，结果把卡片本体的全部 `mousemove` 3D 倾斜与 `--mx`/`--my` 光斑更新永久短路；同时展开后的 [EnvHudPopover.tsx](../packages/web/src/components/EnvHudPopover.tsx) 浮层主体本身也没有独立的 3D 微倾反馈。
- **正确解法**：
  1. 在 [ShortcutCard.tsx](../packages/web/src/components/ShortcutCard.tsx) 的 `handleMouseMove` 中**移除 `|| envDockOpen`**，改为校验 `if (isDragging || isAnyDragging) return;` 与 `if (!outerRef.current?.contains(e.target as Node)) return;`（Portal 挂在 `document.body` 且已 `stopPropagation`，DOM `contains` 天然排除浮层事件误触父卡片），并在 `rectRef.current` 为空时惰性补读 `outerRef.current.getBoundingClientRect()`；
  2. 在 [EnvHudPopover.tsx](../packages/web/src/components/EnvHudPopover.tsx) 中保持最外层 `fixed` 定位容器（含隐形悬停桥接带与金针系泊线）**绝对静止**，仅在内层可视主体 `.env-hud-surface` 上通过 `onMouseEnter` 单次缓存 `rectRef` + `onMouseMove` `requestAnimationFrame`（零 React `setState`）更新 `--mx`/`--my` 与克制 3D 微倾（`onMouseLeave` 取消 `rAF` 并复位），实现卡面 + 浮层双端丝滑 3D 晃动且底边 0 抖动、底行向上翻转无冲突。
- **禁止写法**：严禁用 `if (envDockOpen) return;` 粗暴屏蔽多环境卡片自身的 `handleMouseMove` 3D 倾斜；也严禁直接对外层 `fixed` 定位容器施加 3D `transform`（会破坏边缘命中稳定与向上翻转定位）。

#### PIT-21：Tailwind v4 未分层组件类 `.glass-popover { position: relative }` 覆盖 `absolute` / `fixed` 撑爆顶栏与错位右键菜单
- **症状**：点击顶栏右上角用户头像或同步状态下拉菜单时，下拉面板落入普通文档流并把整个 `<header>` 顶栏撑高至 ~240px（导致 Logo、中间分组胶囊与右侧按钮整体下移错位）；同时使用 `.glass-popover` 的右键菜单和底部 Toast 也会丢失 `fixed` 定位。
- **根因**：Tailwind CSS v4 将所有原子工具类（`absolute`、`fixed`、`relative`）放在 `@layer utilities` 中；根据 CSS Cascade Layers 规范，任何**未声明 `@layer` 的普通 CSS 规则优先级永远高于 `@layer utilities`**，因此 [index.css](../packages/web/src/index.css) 中未分层的 `.glass-popover { position: relative; }` 无条件覆盖了 `absolute` 与 `fixed`。
- **正确解法**：从 [index.css](../packages/web/src/index.css) 的 `.glass-popover` 移除 `position: relative;`，仅在需要内部绝对定位角标（`.hud-corners`）的静态卡片（[AuthPage.tsx](../packages/web/src/components/AuthPage.tsx)、[SetupWizardPage.tsx](../packages/web/src/components/SetupWizardPage.tsx)）上显式加 Tailwind `relative` 工具类。
- **禁止写法**：严禁在 Tailwind v4 未分层的通用样式类（如 `.glass-popover`、`.glass-pill`）里写死 `position: relative` 等布局定位属性，避免静默覆盖 `fixed` / `absolute`。

#### PIT-22：弹窗外层 `overflow-y-auto` 导致标题栏与底部保存按钮滚出视口
- **症状**：在 [ShortcutModal.tsx](../packages/web/src/components/ShortcutModal.tsx) 中启用多环境并新增 3 个以上通道时，表单内容超出 `max-h-[90vh]`，由于 `overflow-y-auto` 挂在最外层容器上，顶部的关闭按钮与底部的“取消 / 保存更改 / 删除节点”按钮全部被滚动出可视区域。
- **根因**：弹窗未划分 `shrink-0` 固定头尾与 `flex-1 min-h-0 overflow-y-auto` 独立滚动体；同时在复合 flex 弹窗（如 [SettingsModal.tsx](../packages/web/src/components/SettingsModal.tsx)）中漏写 `min-h-0` 也会阻断内部滚动收缩。
- **正确解法**：升级 [ModalShell.tsx](../packages/web/src/components/ui/ModalShell.tsx) 原生提供 `header`、`footer`、`bodyClassName` 固定三段式插槽（自动施加 `flex flex-col overflow-hidden` + `shrink-0` + `flex-1 min-h-0 overflow-y-auto ktab-scroll`），并将 [ShortcutModal.tsx](../packages/web/src/components/ShortcutModal.tsx)、[QuickCaptureModal.tsx](../packages/web/src/components/QuickCaptureModal.tsx) 与 [SettingsModal.tsx](../packages/web/src/components/SettingsModal.tsx) 全部重构对齐。
- **禁止写法**：严禁在包含标题栏或底部提交/操作按钮的弹窗外层面板上直接写 `overflow-y-auto`；严禁在嵌套纵向 flex 滚动父容器上省略 `min-h-0`。

#### PIT-23：Retina 高分屏 `<canvas>` 放大物理像素却漏写 CSS 逻辑宽高导致粒子坐标整体偏移 2 倍
- **症状**：在 macOS Retina（`devicePixelRatio = 2`）屏幕下，鼠标粒子画布绘制的光标尾迹和点击星爆出现在鼠标右下 2 倍坐标位置（`(x, y)` 跑到 `(2x, 2y)`）。
- **根因**：`<canvas>` 是 HTML 替换元素，给 `canvas.width = width * dpr` 设成 `2880×1800` 后若未显式指定 CSS 逻辑尺寸（`w-screen h-screen` / `canvas.style.width = width + 'px'`），浏览器会直接以 `2880×1800` CSS 像素渲染画布，叠加 `ctx.setTransform(dpr, ...)` 后导致坐标双倍放大。
- **正确解法**：在 [GoldParticleCanvas.tsx](../packages/web/src/components/GoldParticleCanvas.tsx) 中同步设置 `canvas.style.width = `${width}px``、`canvas.style.height = `${height}px`` 与 `w-screen h-screen`，确保高分屏 1:1 像素贴合光标。
- **禁止写法**：严禁给 HiDPI `<canvas>` 乘以 `dpr` 却不显式锁定 CSS 逻辑尺寸。

#### PIT-24：PocketBase Goja `createBackup(null)` 空上下文 Panic 与 `rec.get("jsonField")` 返回字节数组 `[91, 93]`
- **症状**：① 调用 `app.createBackup(null, fileName)` 直接触发 `[PANIC RECOVER] cannot create context from nil parent` 返回 HTTP 500；② 对存储 `[]` 的 JSON 字段执行 `Array.isArray(rec.get("history"))` 返回 `true`，把 UTF-8 字节数组 `[91, 93]` 误渲染成两条 `0 B · Invalid Date` 幽灵记录。
- **根因**：① Go 底层 `context.WithTimeout(ctx, ...)` 严禁父 `ctx` 为 `nil`；② PocketBase Goja 对 `json` 字段的 `rec.get()` 返回 `types.JSONRaw`（Go `[]byte`），在 JS 中表现为数字数组而非解析后的 JSON 数组。
- **正确解法**：在 [ktab_webdav.js](../packages/server/pb_hooks/ktab_webdav.js) 中通过 `resolveGoContext(e, app)` 优先取 `e.request.context()`（定时任务回退 `app.rootCmd.context()`）传入 `app.createBackup()`；读取 JSON 字段一律改用 `rec.getString("history")` 后 `JSON.parse()` 并校验对象字段；读取文件大小使用 `$os.cmd("stat", "-c", "%s", path)`（PocketBase Goja `$os` 未导出 `stat()` 方法）；对含中文路径的 WebDAV URL（如 `/dav/备份`）按路径段做 RFC 3986 `encodeURIComponent` 编码。
- **禁止写法**：严禁向 PocketBase Goja `createBackup` 传 `null` 上下文；严禁对 PocketBase `json` 字段直接 `Array.isArray(rec.get(...))`；严禁在 Goja Hook 中调用不存在的 `$os.stat()`。

#### PIT-25：Vite 开发服务运行期间重命名模块扩展名（如 `.tsx` → `.ts`）导致模块图缓存 404 白屏
- **症状**：将 `src/data/brandIcons.tsx` 重命名为 `brandIcons.ts` 后，`pnpm build` 与单测全绿，但运行中的 `vite dev`（端口 `5178`）仍向客户端下发旧路径 `/src/data/brandIcons.tsx`，浏览器请求报 `404` 并整页白屏。
- **根因**：Vite dev server 的内存模块解析图缓存了无扩展名导入 `../data/brandIcons` 对应的旧物理文件路径，仅靠文件监听重命名无法自动失效所有上游引用方的预转换路径。
- **正确解法**：任何涉及源码文件重命名/更改扩展名后，**必须重启 `dev:web` 服务**并实际打开 `http://localhost:5178/` 确认 Network 0 条 404/500 与页面正常渲染。
- **禁止写法**：严禁在文件重命名后只看 `pnpm build` 通过而不重启 `vite dev` 也不打开页面实测就交付。

#### PIT-26：图标持续动图 + `backdrop-filter` 实时模糊 + 常驻空跑粒子循环叠加引发全局卡顿
- **症状**：不仅 116 图标弹窗滚动卡顿，工作台、设置弹窗与普通滑动操作整体发粘掉帧；即使将 101 枚 SVG 转为内嵌 `<style>` 原生矢量动图，100+ 枚图标持续同时播放矢量动画仍会导致明显卡顿。
- **根因**：
  1. 100+ 枚图标同时播放动效（无论是 CSS `.live-icon*` 还是 SVG 内嵌 `<style data-ktab-anim>`）持续触发合成/光栅重绘；
  2. 大尺寸可滚动弹窗（`SettingsModal` / `ShortcutModal`）的 `backdrop-filter: blur(...)` 与 `<main>` 的 `.ktab-scroll-mask`（`mask-image`）迫使浏览器高频重算大面积模糊与遮罩；
  3. 顶层 `<canvas>` 若常驻 2x Retina 全屏空跑 rAF + 每帧 `createRadialGradient()` + 全屏 `clearRect`，也会持续打穿下方合成层。
- **正确解法（`v1.2.5` 终态）**：
  1. **只彻底回退图标动画**：无损还原全部 101 枚 SVG 为 100% 纯净静态官方原图（0 个 `<style data-ktab-anim>`），删除 `.live-icon*` 与 `resolveIconMotion`；
  2. **完整保留原版高清粒子与悬停网格，同时根治 `EnvHudPopover` 与点击卡顿**：
     - [GoldParticleCanvas.tsx](../packages/web/src/components/GoldParticleCanvas.tsx) 保持 **2x Retina DPR 高清矢量渲染**（严禁降为 1x 逻辑像素导致粒子发糊）+ 显式 `canvas.style.width/height` 1:1 坐标对齐 + 丝滑香槟金丝带/光标尖端星芒/漂浮微尘/点击双环涟漪星爆/切组流星 + `visibilitychange` 后台暂停；
     - 悬停流动菱格（`diamond-lattice-flow`）仅在 `:hover::before` 动态挂 `will-change: transform`（空闲 0 图层、悬停独立 GPU 层）；
     - [EnvHudPopover.tsx](../packages/web/src/components/EnvHudPopover.tsx) 移除与 `overflow-hidden` + `mask-image` + 流动菱格冲突的每帧 3D 透视旋转及每行冗余 `will-change-transform`，并将弹出动画收敛至干脆的 `110ms`（[index.css](../packages/web/src/index.css) 弹窗 `animate-card-enter` 收敛至 `160ms`）；
     - [SettingsModal.tsx](../packages/web/src/components/SettingsModal.tsx) 补齐 `if (!open) return null;`、[CalendarWidget.tsx](../packages/web/src/components/CalendarWidget.tsx) 包裹 `React.memo`、[DaylightCanvas.tsx](../packages/web/src/components/DaylightCanvas.tsx) 仅对当前激活壁纸施加 `blurFilter`，消除点击与状态更新时的无谓重渲染与离屏开销；
  3. 全站保持 **0 个 `backdrop-filter: blur()`**（含 [App.tsx](../packages/web/src/App.tsx) 添加节点按钮也已清零）与 **0 个 `<main>` 滚动遮罩**，由 [ui-regression-guards.test.mjs](../packages/web/tests/ui-regression-guards.test.mjs) 自动守卫。
- **禁止写法**：严禁给图标库/工作台图标重新加装常驻或内嵌 SVG 动画（`data-ktab-anim` / `.live-icon*`）；严禁将 `GoldParticleCanvas` 降为 1x 逻辑像素导致 Retina 屏模糊；严禁在 `SettingsModal` 等大型弹窗省略 `if (!open) return null`；严禁在大弹窗/磁贴恢复 `backdrop-filter: blur(...)` 或 `<main>` 的 `mask-image`。

#### PIT-27：粒子画布每帧创建 `CanvasGradient`/字符串与时钟进度条 `width` 过渡引发隐形 GC 与主线程重排
- **症状**：在完全不牺牲 2x Retina 粒子特效的前提下剖析火焰图可见：① 晃动鼠标时 [GoldParticleCanvas.tsx](../packages/web/src/components/GoldParticleCanvas.tsx) 每帧调用 `ctx.createRadialGradient(...)`、200+ 次 `.replace('ALPHA', alpha.toFixed(3))` 临时字符串拼接、逐粒子 `ctx.save()/restore()` + 8 次 `Math.cos/sin` 以及全屏 `2880×1800` `clearRect`，产生高频短期对象 GC；② 空闲静置时 [HeroClock.tsx](../packages/web/src/components/HeroClock.tsx) 秒数进度条每秒对 `style={{ width: ... }}` 执行 `700ms` CSS `transition-all`，占用了空闲态约 70% 的主线程 Layout + Paint。
- **根因**：Canvas 2D 中 `createRadialGradient` 与字符串颜色解析属于高开销原生对象分配；CSS `width` 属于几何布局属性，无法交由 GPU 合成器线程独立插值。
- **正确解法**：
  1. [GoldParticleCanvas.tsx](../packages/web/src/components/GoldParticleCanvas.tsx) 保持 2x Retina DPR 与全部视觉特效不变，将光标星晕预烘焙至离屏 2x Sprite Canvas（每帧单次 `drawImage`）、改用静态 `GOLD_SOLID` RGB 常量 + `ctx.globalAlpha`（0 字符串分配）、定长预分配对象池（`trailPool`/`sparkPool`/`ripplePool` Swap-and-Pop 回收，运行时 0 对象分配）、无三角函数内联 `drawFourPointStarFast`/`drawDiamondFast`、上一帧包围盒脏矩形 `clearRect`，以及空闲态 30fps `dt` 归一化物理降频 + 鼠标移动/点击/切组 0ms 瞬时唤醒 120fps；
  2. [HeroClock.tsx](../packages/web/src/components/HeroClock.tsx) 秒数条改为 `origin-left` + `transform: scaleX(...)` + `transition-transform`，并在 `visibilitychange` 后台隐藏时暂停 `setInterval`；
  3. [index.css](../packages/web/src/index.css) `.hud-corners` 悬停动画由 `inset` + 8 层 `background-size` 改为纯 GPU `opacity` + `transform: scale(1.036)`，[ShortcutCard.tsx](../packages/web/src/components/ShortcutCard.tsx) 在 `rAF` 跟手 3D 倾斜期间通过 `data-tracking="true"` 暂停 `260ms` `transform` transition 消除跟手迟滞感。
- **禁止写法**：严禁在 60/120fps `requestAnimationFrame` 循环内每帧调用 `createRadialGradient` 或拼接高频临时 RGBA 字符串；严禁对每秒跳动的进度条使用 `width` CSS 过渡动画。

#### PIT-28：`SortableContext` 内联 `items` 数组 + 未记忆化动作回调击穿全网格 `React.memo`，以及切换分组全量重写 IndexedDB
- **症状**：① 任意打开设置弹窗、出现 Toast 或同步状态变化时，即使书签数据未变，工作台全部 `ShortcutCard` 仍整批重渲染；② 仅点击顶栏切换 `activeGroupId` 时，500ms 后 IndexedDB 事务对 `groups`、`bookmarks` 以及包含数 MB WebP 原图的 `wallpapers` 表全部执行 `store.clear()` + 全量重写。
- **根因**：① `<SortableContext items={visibleBookmarks.map((b) => b.id)}>` 每次渲染生成新数组引用导致 `@dnd-kit` Context 广播刷新，同时 `useWorkspaceActions` 每次返回新闭包函数引用并向 `ShortcutCard` 传入未使用的 `index` 属性，三重击穿 `React.memo`；② [localDb.ts](../packages/web/src/db/localDb.ts) 的 `saveWorkspaceToDb()` 未区分脏表，无条件清空重写全部 4 张业务 ObjectStore。
- **正确解法**：① 在 [App.tsx](../packages/web/src/App.tsx) 中用 `useMemo` 稳定 `visibleBookmarkIds`，移除 `ShortcutCard` 死属性 `index`，并在 `src/hooks/actions/*` 中通过 `latestSnapshotRef` + `useCallback` 稳定所有 CRUD 回调引用；② 在 [useWorkspacePersistence.ts](../packages/web/src/hooks/useWorkspacePersistence.ts) 与 [localDb.ts](../packages/web/src/db/localDb.ts) 中引入 `DirtyStoreFlags` 引用对比，仅打开并写入实际发生变更的 ObjectStore。
- **禁止写法**：严禁向 `<SortableContext items={...}>` 直接传未 `useMemo` 的 `.map()` 新数组；严禁在仅变更 `activeGroupId` 或外观设置时清空重写 IndexedDB `bookmarks` / `wallpapers` 大表。

#### PIT-29：离线品牌库 `matchBrandIcon` 短缩写子串碰撞与泛化分类词抢占导致 URL 图标张冠李戴
- **症状**：输入 `https://chatgpt.com` 因包含子串 `"ha"` 被误匹配为 `Home Assistant`；输入 `https://www.baidu.com` 因包含 `"ai"` 被误匹配为 `ChatGPT`；输入 `https://www.npmjs.com` 被排列在前的 `Nginx Proxy Manager`（关键词 `"npm"`）抢先命中；任意内网 `:8080` 地址因包含 `"80"` 被误判为 `CasaOS`；标题含 `"Claude AI"` 因 `ChatGPT` 排在 AI 分类首位且含泛化词 `"ai"` 被误判为 `ChatGPT`。
- **根因**：旧版 `matchBrandIcon` 直接按数组顺序对所有 `keywords` 执行无边界 `lower.includes(kw)`，未区分官方域名精确命中、短缩写词边界、端口号边界以及仅用于搜索分类的泛化词（`"ai"`、`"proxy"`、`"panel"`、`"nas"`）。
- **正确解法**：在 [brandIcons.ts](../packages/web/src/data/brandIcons.ts) 建立模块级 `BRAND_ICON_BY_SLUG`、`BRAND_SEARCH_HAYSTACK` 与 `BRAND_DEFAULT_HOSTS` 预索引：`matchBrandIcon` 先做官方 `defaultUrl` 域名/子域名精确匹配，再过滤泛化分类停用词（仍保留在 `searchBrandIcons` 搜索中），对 `<=3` 字符缩写强制校验完整词边界 Token，对纯数字关键词仅匹配非 `80/443/8080/3000` 的专属服务端口，并按「`slug` / 域名片段 / 专属端口 / 首关键词权重 + 多信号叠加奖励」全局打分选优（由 [web-optimizations.test.ts](../packages/web/tests/web-optimizations.test.ts) 单测守卫）。
- **禁止写法**：严禁在 URL 自动图标匹配器中对短英文缩写（如 `ha`、`ai`、`tr`、`jd`）或端口号做无词边界的 `.includes()` 子串匹配。

#### PIT-30：大尺寸 `rounded-2xl` 容器复用小磁贴 `.hud-corners` `scale(1.036)` 导致四角金线被 `overflow-hidden` 削角，以及去掉 `backdrop-filter` 后误删 `EnvHudPopover` 3D 悬停效果
- **症状**：① 在 `266px` 宽、`rounded-2xl`（`16px` 圆角）且带 `overflow-hidden` 的 [EnvHudPopover.tsx](../packages/web/src/components/EnvHudPopover.tsx) 上，悬停时四角 `┌ ┐ └ ┘` 金线外扩 `4.8px`（距边仅 `1.2px < 16 - 16/√2 ≈ 4.69px`），正好越过圆角弧线被裁掉尖角；② 此前为规避 `backdrop-filter` 复合透视光栅化退化曾移除了 `EnvHudPopover` 的 3D 倾斜与对角扫光，导致浮层失去与节点一致的灵动质感。
- **正确解法**：在全站 0 `backdrop-filter` 基础上，为 `.env-hud-surface` 恢复 `rAF` 驱动的 `perspective(720px) rotateX/Y(...) translateY(...) scale(...)` + `[data-tracking="true"]`（跟手期零 CSS `transform` 过渡延迟）+ `.tile-hover-sheen` 对角金箔扫光 + 游标径向聚光底色，并将大尺寸面板（`.env-hud-surface` / `.ktab-bottom-dock`）的 `.hud-corners` 设为 `inset: 7px`、悬停 `scale(1.015)`（`7 - 2 = 5px > 4.69px`），四角金线锐利完整永不削角。
- **禁止写法**：严禁在宽度 `>= 240px` 且带 `border-radius: 16px+` 和 `overflow-hidden` 的面板上直接套用 `inset: 6px` + `scale(1.036+)` 导致四角压印越过圆角边界被裁切。

#### PIT-31：自定义 Hook 返回未 `useMemo` 的对象字面量进入 `useEffect` 依赖数组导致特效死循环重复触发
- **症状**：将节点右键「固定到底部 Dock 栏」后，最后一个加入 Dock 的图标会每隔 `640ms` 无限循环播放入栏弹跳、金色光环与粒子星爆（一直闪烁不停）。
- **根因**：① [useTimeoutRef.ts](../packages/web/src/hooks/useTimeoutRef.ts) 原本直接 `return { schedule, clear, timerRef }`（每次组件重渲染都产生新对象引用），当 [BottomDock.tsx](../packages/web/src/components/BottomDock.tsx) 的入栏 `useEffect` 将 `arriveTimer` 放入依赖数组并在内部调用 `setArrivingId(...)` 时，状态更新触发重渲染 → `arriveTimer` 引用变化 → `useEffect` 再次触发形成死循环；② 同时未记录已消费的 `pinnedSignal.seq`，当 `items` 因云同步刷新引用时也会重放入栏动效。
- **正确解法**：① 在 [useTimeoutRef.ts](../packages/web/src/hooks/useTimeoutRef.ts) 中使用 `useMemo(() => ({ schedule, clear, timerRef }), [schedule, clear])` 保证返回句柄在组件全生命周期内引用恒定（同步稳定全仓所有调用方的 `useCallback`/`useEffect`）；② 在 [BottomDock.tsx](../packages/web/src/components/BottomDock.tsx) 中用 `lastHandledSeqRef` 记录已处理的 `pinnedSignal.seq`（`pinnedSignal.seq <= lastHandledSeqRef.current` 直接跳过），确保每次入栏特效严格只播放 1 次。
- **禁止写法**：严禁在会被放入 `useEffect` / `useCallback` 依赖数组的自定义 Hook 中直接返回未经 `useMemo` 包裹的新对象或数组字面量；严禁对一次性信号对象（`{ id, seq }`）省略 `seq` 去重守卫。

#### PIT-32：带 `padding` 与圆角边框的胶囊容器将 `onClick` 绑在内部零内边距子元素上导致边缘点击盲区
- **症状**：点击顶栏 [TopDock.tsx](../packages/web/src/components/TopDock.tsx) 空间分组胶囊的四周内边距或圆角边框区域时无法触发切换分组（只能点中正中间文字才生效），且双击改名时容易误触发浏览器蓝色/褐色文本选中高亮。
- **根因**：圆角背景与 `px-3.5 py-1.5` 内边距写在外层 `<div>` 上，而 `onClick` / `onDoubleClick` 却只绑在内层无 `padding` 的文字 `<button>` 上，造成外圈 `padding` 全部沦为点击盲区，同时缺少 `select-none`。
- **正确解法**：在 [TopDock.tsx](../packages/web/src/components/TopDock.tsx) 中将 `role="tab"`、`onClick`、`onDoubleClick`、`onKeyDown`、`cursor-pointer select-none` 直接绑定到携带完整 `padding` 和边框的最外层胶囊容器上，仅对内部嵌套的独立动作按钮（如 `···` 菜单按钮）执行 `e.stopPropagation()`。
- **禁止写法**：严禁将胶囊/按钮的视觉边框和 `padding` 放在外层无事件 `<div>`、却把 `onClick` 绑在内层窄文本节点上。

#### PIT-33：PocketBase Goja `$os.writeFile`/`mkdirAll` 漏传 `FileMode` 权限位、302 跳转透传 `Authorization` 头触发对象存储 400，以及热更后旧进程假阳性健康探针与静态缓存滞留
- **症状**：① 在 PocketBase Goja Hook 中调用 `os.writeFile(path, data)` 或 `os.mkdirAll(dir)` 省略末尾权限参数时，底层 Go `os.WriteFile`/`os.MkdirAll` 会因权限位异常报错或创建 `0000` 不可读写文件；② 携带 `Authorization: Bearer <GITHUB_TOKEN>` 下载 GitHub Release 资产时，若直接 `curl -L` 跟随 `302` 跳转至 `objects.githubusercontent.com`（已带 S3/Blob 预签名查询串），会因双重认证头触发 `HTTP 400 Only one auth mechanism allowed` 并泄漏 Token；③ 在线热更新接口返回 HTTP 200 后延迟 `0.8s` 向旧 PocketBase 发送 `SIGTERM`，若前端立即轮询 `/api/health` 会在旧进程尚未退出前误判为“新版本已启动”并提前刷新，同时其它已打开标签页或 Service Worker 旧缓存会继续驻留旧 JS 分包。
- **根因**：① Goja `$os` 直接映射 Go 标准库签名 `(name, data, perm)` 与 `(path, perm)`；② `curl -L` 默认或跨主机显式 `-H Authorization` 不会按域名剥离敏感头；③ `/api/health` 不携带进程代际标识，且 PWA `CacheStorage` 对 `/assets/*` 采用 Cache-First、旧 `sw.js` 曾把安装期 `/index.html` 存于 `STATIC_CACHE` 而把运行期更新写入 `RUNTIME_CACHE`。
- **正确解法**：
  1. 在 [ktab_update.js](../packages/server/pb_hooks/ktab_update.js) 中所有 `os.writeFile(..., 0o644)` 与 `os.mkdirAll(..., 0o755)` 显式传入合法 `FileMode`，并在 [pbHarness.mjs](../packages/server/tests/pbHarness.mjs) 强制断言 `perm > 0`；
  2. 下载与探测统一走不带 `-L` 的逐跳手动重定向 `curlFetchSafe()`：每跳调用 `lib.validateSafeUrl()`（校验 `.ok && .parsed`）阻断 SSRF，且**仅当目标主机为 `api.github.com` 或 `github.com` 时才附带 `Authorization` 头**；异步重启使用 `os.cmd("sh", "-c", "sleep 0.8; kill -TERM <pid>").start()` 避免阻塞当前 HTTP 响应流关闭；
  3. [entrypoint.sh](../packages/server/entrypoint.sh) 每次拉起子进程注入唯一 `KTAB_BOOT_ID`，[UpdateTab.tsx](../packages/web/src/components/settings/UpdateTab.tsx) 严格等待 `next.bootId !== previousBootId` 后再调用 [staticCacheRefresh.ts](../packages/web/src/utils/staticCacheRefresh.ts) 的 `purgeStaticCachesAndReload()` 清空 `CacheStorage`、更新 [sw.js](../packages/web/public/sw.js)（对 `/version.json` 严格 `no-store` 绕过缓存，且统一更新 `STATIC_CACHE` 中的 `/index.html`）并通过 `BroadcastChannel` 唤醒其余已打开标签页弹出 [AssetUpdateBanner.tsx](../packages/web/src/components/AssetUpdateBanner.tsx) 一键刷新胶囊（同时对账真实 `entryScript` 入口 JS 分包哈希、写入 `sessionStorage` 单次刷新防循环门闩，并拦截 `vite:preloadError` 杜绝懒加载分包 404 白屏与重复弹窗循环）。
- **禁止写法**：严禁在 Goja 中调用无 `perm` 参数的 `os.writeFile`/`os.mkdirAll`；严禁携带 `GITHUB_TOKEN` 直接 `curl -L` 跨域跳转下载；严禁在异步热重启期间仅凭无 `bootId` 的 `/api/health` 200 响应判定进程轮换完成。

#### PIT-34：本地 `127.0.0.1:8090` 触发 WebAuthn `This is an invalid domain.` 与 `KTAB_RP_ORIGINS` 漏配 `http://localhost:8090` 报 403
- **现象 / 症状**：① 通过 `http://127.0.0.1:8090`（或扩展快捷按钮、局域网纯 IP）打开页面点击「使用通行密钥器登录」时，浏览器直接抛出英文 `SecurityError: This is an invalid domain.`；② 改用 `http://localhost:8090` 打开服务端托管页后，浏览器成功唤起在 `http://localhost:5178` 绑定的同一把 Passkey（共享 `rpId = "localhost"`），但提交服务端时因 `.env` 中写的是 `http://localhost:5178,http://127.0.0.1:8090` 漏写了 `http://localhost:8090`，触发 `403 未授权的 WebAuthn Origin：http://localhost:8090`。
- **根本原因**：① W3C WebAuthn 规范永久禁止任何 IPv4/IPv6 数字 IP 字面量（含 `127.0.0.1`、`[::1]`、`192.168.x.x`）作为 Registrable Domain / `rpId`，本机非 HTTPS 调试仅特许 `localhost`；② 早期 `.env` 与扩展快捷预设误填入 `http://127.0.0.1:8090` 而漏掉 `http://localhost:8090`，且 `resolveRpId()` 在设置了非空线上 `KTAB_RP_ID` 时未对已列于 `KTAB_RP_ORIGINS` 白名单内的本机 `localhost` 请求动态签发 `rpId = "localhost"`。
- **正确解法**：
  1. 将 [`.env.example`](../packages/server/.env.example) 与本地 `.env` 的 `KTAB_RP_ID` / `KTAB_RP_ORIGINS` **默认设为空（零配置自动适配模式）**，在 [ktab_passkey.js](../packages/server/pb_hooks/ktab_passkey.js) 中优先按 `Origin` / `X-Forwarded-Host` 动态签发 `rpId` 并将精确 `Origin` 锁入 HMAC `challengeToken.o`（免改配置同时兼容本机 `localhost:5178/8090` 与多个 Lucky 反代 HTTPS 域名，且防跨端口盗用 Challenge）；显式配置白名单时亦自动兼容多源与本机双端口；
  2. 新建 [passkeyDomain.ts](../packages/web/src/auth/passkeyDomain.ts) 接入 [passkeyClient.ts](../packages/web/src/auth/passkeyClient.ts)，在纯 IP 访问或 `rpId` 域名不匹配时给出精准中文引导（如引导改用 `http://localhost:8090` 或检查 `KTAB_RP_ID`），并将 [newtab.html](../packages/extension/public/newtab.html) 快捷入口与 `.env` / `.env.example` 统一对齐为 `http://localhost:8090`。
- **绝对禁止**：严禁在 WebAuthn 配置（`KTAB_RP_ID` / `KTAB_RP_ORIGINS`）或前端本地快捷入口中将 `127.0.0.1` 当作支持 Passkey 的访问域名；严禁直接把浏览器原生英文 `This is an invalid domain.` 裸露给终端用户。

#### PIT-35：Chrome 扩展新标签页（`chrome-extension://` 顶层 `iframe`）阻断 Bitwarden 插件 Content Script 注入与三方存储分区隔离
- **现象 / 症状**：在普通网页打开 `ktab` 点击 Passkey 登录能正常拉起 **Bitwarden 浏览器扩展**，但在 `ktab` 新标签页扩展模式（`chrome-extension://<id>/newtab.html` 内嵌 `<iframe>`）下点击 Passkey 登录/绑定时，始终只弹出 Chrome 浏览器原生的通行密钥窗口而拉不起 Bitwarden 插件。
- **根本原因**：① Bitwarden 浏览器插件依赖向网页注入 Content Script 劫持 `navigator.credentials.get/create`，而 Chromium 内核严禁任何扩展向另一个扩展的 `chrome-extension://` 顶层页面及其子 `<iframe>` 注入脚本；② 同时 Chrome 115+ 开启三方存储分区（Third-Party Storage Partitioning）后，`chrome-extension://` 内嵌 `iframe` 与顶层独立网页之间的 `localStorage` / `IndexedDB` / `BroadcastChannel` 相互隔离。
- **正确解法**：在 [passkeyClient.ts](../packages/web/src/auth/passkeyClient.ts) 中检测到 `isRunningInExtensionHost() === true` 时，自动调用 [passkeyPopupBridge.ts](../packages/web/src/auth/passkeyPopupBridge.ts) 打开居中独立顶层 `http(s)://` 同源小窗 [PasskeyPopupWindow.tsx](../packages/web/src/components/auth/PasskeyPopupWindow.tsx)（URL 仅带一次性 128-bit hex `nonce`，敏感参数经 `POPUP_READY` → `POPUP_INIT` 内存传递，预留 `220ms` 等待 Bitwarden Content Script 注入并兼容点击手势回退），验证通过后通过同源 `window.opener.postMessage`（严禁在 `window.open` features 中加 `noopener`）穿透存储分区回填结果并自动 `window.close()`。
- **绝对禁止**：严禁在 `passkeyPopupBridge.ts` 的 `window.open` 参数中添加 `noopener`（会导致 `window.opener` 为 `null` 阻断跨存储分区回填）；严禁将 JWT `token` 拼接进弹窗 URL 查询串。

#### PIT-36：自由桌面 CSS Grid 自身设置 `minHeight` 叠加 `minmax(84px, auto)` 行轨道会把少量空行拉长变形，导致拖拽坐标错位
- **现象 / 症状**：自由桌面分组仅有 1~2 行内容时，拖动图标落点金色预占框偏到鼠标下方 1~2 行位置，且上方空行高度远超 `84px`。
- **根本原因**：① 将 `minHeight` 直接写在 CSS Grid 容器自身上且行轨道为 `minmax(84px, auto)` 时，CSS Grid 会把剩余高度均匀拉伸分配给所有 `auto` 轨道，使单行从 `84px` 膨胀到 `200px+`；② 缺少显式 `gridTemplateRows: repeat(N, minmax(rowH, auto))` + `content-start` 时，上方未放置元素的隐式空行也会发生拉伸或塌缩。
- **正确解法**：在 [App.tsx](../packages/web/src/App.tsx) 中将撑开拖放/右键空间的 `minHeight` 放在外层包装容器 `WorkspaceRootDropZone` 上，内层自由桌面 Grid 严格使用**固定等高轨道** `gridTemplateRows: repeat(visibleGridRowCount, ${rowHeightPx}px)`（`92px` / 紧凑 `82px`）+ `gridAutoRows: ${rowHeightPx}px` + `content-start`，同时在 [SilkFolderFrame.tsx](../packages/web/src/components/SilkFolderFrame.tsx) 内严格锁定 `h-full` 并在内部卡片区启用 `flex-1 min-h-0 overflow-y-auto ktab-scroll` 独立滚动，彻底杜绝多行或超额 Link 文件夹撑高主网格轨道导致相邻列拖拽坐标错位；拖拽期仅在 `activeDragId !== null` 时渲染 1:1 对齐真实槽位的 `.free-grid-guide-slot` 虚化引导网格（空闲态 0 DOM 节点）。
- **绝对禁止**：严禁在带 `minmax(..., auto)` 行轨道的坐标型 CSS Grid 容器自身上直接设置大于内容高度的 `minHeight`；严禁在空闲态常驻渲染上百个空白网格引导 DOM 节点。

#### PIT-37：Portaled `<DragOverlay>` 缺失 `pointer-events: none` 吞掉拖拽期间的滚轮事件，导致拖着卡片或文件夹无法滚轮上下翻页
- **现象 / 症状**：按住 Link 或文件夹开始拖拽时，转动鼠标滚轮或滑动触控板页面纹丝不动；即便强行滚动后，未移动鼠标时金色落点预览框也不会跟随滚动重算。
- **根本原因**：① `@dnd-kit/core` 的 `<DragOverlay>` 默认只设置 `position: fixed; touchAction: none` 而**不含 `pointerEvents: 'none'`**，且挂载在 `document.body`（位于 `<main className="ktab-scroll">` 之外、根容器 `overflow-hidden` 之上），导致拖拽中位于指针正下方的浮层截获了全部 `wheel` 事件并直接冒泡到 `document.body`，`<main>` 与文件夹内部滚动区完全收不到滚轮；② 仅在 `onDragMove` 中计算自由桌面落点时，按住鼠标不动仅靠滚轮滚动不会同步刷新 `freeDropTarget` 与画布底部扩展行。
- **正确解法**：在 [App.tsx](../packages/web/src/App.tsx) 中为 `<DragOverlay>` 显式设置 `className="pointer-events-none"` + `style={{ pointerEvents: 'none' }}`（通过根容器 `[data-ktab-dragging="true"]` 统一保持 `grabbing` 光标），并在 `activeDragId !== null` 期间挂载 `window` 级 `wheel`（`passive: false`）与 `mainEl` `scroll` 监听：优先穿透滚动指针下方的内层 `.ktab-scroll`（如超容量文件夹），否则驱动主桌面 `<main>` 滚动并在向下触底时按需扩充 `dragExtraRows`，同时通过 `recomputeFreeDropTarget` + `latestFreeDropTargetRef` 同帧重算落点坐标；空闲态自动卸载，保持 0 常驻监听。
- **绝对禁止**：严禁对挂载在 `document.body` 的 `<DragOverlay>` 省略 `pointer-events: none`；严禁在无拖拽空闲态常驻挂载非 passive 的 `window` `wheel` 监听器。

#### PIT-38：Chrome Scroll Anchoring（`overflow-anchor: auto`）、拖拽画布高度动态回缩与 `@dnd-kit` `autoScroll` 导致中段向上拖 1 行时画布自动上翻
- **现象 / 症状**：滚动到自由桌面画布下方（`scrollTop > 0`）后，在画布中间区域把图标向上挪动 1 行或松手落位时（完全未靠近顶部边界），整个画布会自动向上翻滚 1 行甚至多行。
- **根本原因**：① Chrome 默认对所有 `overflow-y: auto` 容器开启 CSS Scroll Anchoring（`overflow-anchor: auto`）；当位于网格 DOM 前部的金色预占框 `FreeGridDropGhost`（或松手后的目标卡片）`gridRow` 向上移动 1 行（`-108px`）时，Chrome 会把该元素当作锚点自动执行 `scrollTop -= 108px` 以“保持锚点屏幕位置不动”；② 拖拽期与松手瞬间 `visibleGridRowCount` / `minHeightPx` 回缩会压低 `scrollHeight` 迫使浏览器强行夹紧上推 `scrollTop`；③ `@dnd-kit` 默认 `autoScroll`（上下 `20%` 热区 + `layoutShiftCompensation`）也会在鼠标未贴边时主动改写 `scrollTop`。
- **正确解法**：① 在 [index.css](../packages/web/src/index.css) 中为 `.ktab-scroll` 与 `.free-grid-canvas` 显式设置 `overflow-anchor: none`，彻底禁用浏览器 Scroll Anchoring 劫持；② 在 [App.tsx](../packages/web/src/App.tsx) 中对 `<DndContext>` 设置 `autoScroll={false}`（统一由拖拽期滚轮/触控板驱动滚动）；③ 引入单调不回缩的 `dragMinRows` 并在松手后按当前视口底部保底（`computePostDropFloorRows`），随用户主动向上滚回或切组时再平滑收回多余底行，实现 0px 跳屏。
- **绝对禁止**：严禁在自由坐标网格滚动容器上保留浏览器默认 `overflow-anchor: auto`；严禁在拖拽期或松手瞬间让容器 `minHeight` 瞬间收缩低于当前视口底边；严禁对已有拖拽滚轮驱动的自由画布开启默认 `@dnd-kit` `autoScroll`。

#### PIT-39：PocketBase Go `json.Marshal` 字典序重排 JSON 键导致 `JSON.stringify` 幂等比对假阳性，以及 `user_settings` 离线 Outbox 未校验 LWW 回盖服务端新 Dock 配置
- **现象 / 症状**：① 连续两次以相同载荷调用 `POST /api/ktab/agent/apply` 时，单测 Mock 返回 `changed: false`，但真实 PocketBase v0.25.9 容器上带 `environments`（含 `note`）的节点第二次仍被判定为 `updated: 1`；② 服务端通过 Agent API 将节点固定到底部 Dock（更新 `user_settings.appearance.dockBookmarkIds`）后，若浏览器本地 IndexedDB `outbox` 中残留有更早时间产生的离线 `user_settings` 变更，浏览器登录冲洗 Outbox 时会将服务端较新的 `dockBookmarkIds` 覆盖回旧的 `[]`。
- **根本原因**：① PocketBase Go 层将 `json` 列反序列化为 `map[string]any` 后再执行 `json.Marshal`，会按字母序重排对象键（`id, label, note, tone, url`），与 JS 对象字面量插入顺序（`id, label, tone, url, note`）不同，直接 `JSON.stringify(a) === JSON.stringify(b)` 必然失配；② [syncEngine.ts](../packages/web/src/sync/syncEngine.ts) 的 `pushSingleOutboxItem` 处理 `user_settings` 单例表时原先直接执行 `update()`，未比对远端 `remoteRec.updated_at_ms` 与离线队列项 `item.updatedAtMs`。
- **正确解法**：
  1. 在 [ktab_agent.js](../packages/server/pb_hooks/ktab_agent.js) 的 `areEnvironmentsEqual` 中逐字段显式比对（`id`/`label`/`tone`/`url`/`note`），并在 [pbHarness.mjs](../packages/server/tests/pbHarness.mjs) 的 `MockRecord.getString(jsonField)` 中模拟 Go `json.Marshal` 递归字典序排键，消除单测与真实 Goja 运行时差异；
  2. 在 [syncEngine.ts](../packages/web/src/sync/syncEngine.ts) 冲洗 `user_settings` Outbox 前读取远端 `updated_at_ms`，若 `remoteTs > item.updatedAtMs` 则放弃旧离线覆盖并交由紧随其后的 `pullIncremental()` 拉取服务端最新状态，同时在 [App.tsx](../packages/web/src/App.tsx) 建立新登录会话时重置本地 `settingsUpdatedAtMs(0)`。
- **绝对禁止**：严禁在 PocketBase Goja Hook 中用裸 `JSON.stringify` 比对经数据库存取后的 JSON 对象数组相等性；严禁在客户端冲洗单例配置表 Outbox 时跳过 `remote.updated_at_ms > item.updatedAtMs` 的 LWW 新旧裁决。

#### PIT-40：快捷收藏丢弃 Discourse `data:image` 图标、HTTP 内网混合内容阻断、Chrome `/_favicon/` 灰地球假阳性与 `32×32` 标签栏小图放大模糊、以及 SPA `200 OK` HTML 伪装图标
- **现象 / 症状**：① 在 `ktab 快捷收藏`（[QuickCaptureModal.tsx](../packages/web/src/components/QuickCaptureModal.tsx)）中，`linux.do`（Discourse 论坛）与 `http://dtf.js.cmcc:32101/...`（内网 HTTP SPA）虽在浏览器标签栏有图标，但在列表中均回退为默认地球 `<Globe />`；② 即便抓到标签页图标，添加到工作台磁贴（`34×34` CSS / Retina `68px`）或底部 Dock 放大（Retina `~144px`）后肉眼可见明显马赛克模糊；③ 对未放置 `/apple-touch-icon.png` 的 SPA 站点探测根目录高清图标时，Nginx `try_files $uri /index.html` 返回 `200 OK` HTML 页面可能被误判为 PNG 图标落库。
- **根本原因**：
  1. [background.ts](../packages/extension/src/background.ts) `handleListOpenTabs` 原先仅放行 `tab.favIconUrl.startsWith('http')`，直接丢弃了 Discourse 用 `<canvas>` 动态绘制的 `data:image/png;base64,...` 图标；且把裸 `http://` 内网图标 URL 或受 Cloudflare 防盗链保护的外链直接传给 `https://` 的 `ktab` 前端 `<img>` 会被浏览器 HTTPS Mixed Content / 403 拦截；
  2. Chrome 扩展 `/_favicon/?pageUrl=...` 在未命中子路由缓存时**从不返回 404**，而是返回 `200 OK` 的默认灰色线框地球 PNG，导致 L2 误判“已抓到图标”而短路后续回退；
  3. 此前 [manifest.json](../packages/extension/public/manifest.json) 将 `<all_urls>` 放在从未触发过 `chrome.permissions.request()` 的 `optional_host_permissions` 中，导致 L2 `<head>` 高清探测形同死代码，所有节点被迫采纳浏览器标签栏专用的 `16×16` / `32×32` 缩略图，且 [iconResolver.ts](../packages/web/src/icons/iconResolver.ts) 还将矢量 `data:image/svg+xml` 送入 `128px` `<canvas>` 栅格化。
- **正确解法**：
  1. 在扩展 [manifest.json](../packages/extension/public/manifest.json) 声明 `"host_permissions": ["http://*/*", "https://*/*"]`，在 [background.ts](../packages/extension/src/background.ts) `handleListOpenTabs` 中统一于扩展 SW 内将每个标签页图标（含 `data:image/...` 与 `http://` 内网图标）预转为安全的 `data:image/...` DataURL；
  2. 在 [image.ts](../packages/extension/src/image.ts) 中通过不存在域名哨兵 URL 比对字节签名 100% 剔除 `/_favicon/` 默认灰地球并自动回退 SPA 根域名 `${origin}/`；保存书签时（`allowHostFetch: true`）只要实测像素 `< 128px`，自动抓取站点 `<head>` 与 `manifest.webmanifest`（[@ktab/shared html-meta.ts](../packages/shared/src/html-meta.ts) / [ktab_lib.js](../packages/server/pb_hooks/ktab_lib.js)），优先选取无损彩色 `SVG`（原样保留不栅格化）、`512×512` / `192×192` PWA 大图或 `180×180` `apple-touch-icon`（降权纯黑剪影 `mask-icon` 与 `purpose="monochrome"`），位图输出提升至 `<= 256px` WebP（quality `0.92`）；
  3. 在 [image.ts](../packages/extension/src/image.ts)、[ktab_meta.js](../packages/server/pb_hooks/ktab_meta.js) 与 [cf-worker/src/index.ts](../packages/cf-worker/src/index.ts) 全链路校验图片字节头魔数并显式拒绝 `Content-Type: text/html` 或以 `<!doctype html` / `<html` 开头的伪图片响应。
- **绝对禁止**：严禁以 `.startsWith('http')` 过滤 `tab.favIconUrl` 或将裸 `http://` 内网图标 URL 直接交给 HTTPS 前端渲染；严禁不经灰地球哨兵比对就盲信 Chrome `/_favicon/` 的 `200 OK` 响应；严禁将矢量 `image/svg+xml` 图标送入 Canvas 栅格化或用 `16×16`/`32×32` 标签栏缩略图直接充当磁贴大图；严禁仅凭 URL `.png`/`.ico` 后缀而不校验 `text/html` / HTML 字节头就将响应编码为图片 DataURL。

#### PIT-41：局部材质滑块「恢复默认」直接覆盖整份 `DEFAULT_APPEARANCE` 误毁文件夹/坐标/Dock，以及跨组移动或删改实体残留扁平 `gridPositions` 孤儿
- **现象 / 症状**：① 在「设置 → 视觉外观」点击材质微调区的「恢复默认」后，全站所有文件夹、手摆自由网格坐标、底部 Dock 固定项及列数配置瞬间被清空；② 将 Link 移动到另一分组或通过服务端 Agent API 删改分组/Link 后，由于 `appearance.gridPositions` 是无 `groupId` 前缀的全局扁平字典，旧坐标带入新分组引发抢位重叠，且已删 ID 残留在 `folders[].bookmarkIds` 导致解散文件夹确认框虚报数量。
- **根本原因**：① `DEFAULT_APPEARANCE` 的 `folders` / `gridPositions` 为空，整对象替换会抹除寄存在 `AppearanceConfig` 内的工作台布局状态；② 客户端 CRUD、JSON 导入、云同步归并与服务端 `ktab_agent.js` 此前各自更新 `groups`/`bookmarks` 时未联动清洗 `appearance` 引用。
- **正确解法**：① [AppearanceTab.tsx](../packages/web/src/components/settings/AppearanceTab.tsx)「恢复默认」严格改为 `{ ...config, wallpaperBlur, wallpaperScrim, glassBlur, glassOpacity, haloIntensity }` 局部字段合并；② 在前端 Action Hooks（`useBookmarkActions` / `useGroupWallpaperActions` / `useFolderActions` / `useBackupActions`）、同步引擎（[@ktab/shared sync-merge.ts](../packages/shared/src/sync-merge.ts) `mergeAppearanceOnConflict` + `sanitizeAppearanceReferences`）与服务端 [ktab_agent.js](../packages/server/pb_hooks/ktab_agent.js) 全链路统一清洗失配/已删的 `folders`、`bookmarkIds`、`gridPositions` 与 `dockBookmarkIds`。
- **绝对禁止**：严禁在局部外观子面板直接调用 `onChangeConfig(DEFAULT_APPEARANCE)` 全量覆盖 `AppearanceConfig`；严禁在删除/跨组迁移 Link 或分组时遗漏清理扁平 `gridPositions` 与 `folders[].bookmarkIds`。

#### PIT-42：无损矢量 `data:image/svg+xml` 云同步硬编码上传为 `'icon.webp'` 叠加 `X-Content-Type-Options: nosniff` 导致跨端裂图
- **现象 / 症状**：高清图标管线无损保留站点矢量 `data:image/svg+xml` 后，本地单机显示清晰，但经 Web `syncEngine.ts` 上传至 PocketBase 并同步到另一台设备后，图标无法解码渲染出现裂图；此外非 `;base64` 的 UTF-8/百分号编码 SVG DataURL 若落入文本列还可能超过长度上限被 `clampText` 拦腰截断损坏。
- **根本原因**：`syncEngine.ts` 原先将所有 `uploaded` Blob 硬编码命名为 `'icon.webp'`，PocketBase 按上传文件名保留 `.webp` 后缀并以 `image/webp` + `X-Content-Type-Options: nosniff` 下发 SVG XML 字节，浏览器严格按 WebP 解码必然失败。
- **正确解法**：在 [@ktab/shared encoding.ts](../packages/shared/src/encoding.ts) 统一实现兼容 `;base64` 与非 `;base64` `data:image/svg+xml,...`（`<= 256KB` 且含 `<svg` 校验）的 `dataUrlToBlob` 及精确映射扩展名的 `mimeToIconFilename(blob.type)`，在 [syncEngine.ts](../packages/web/src/sync/syncEngine.ts) 与扩展 [pocketbase.ts](../packages/extension/src/pocketbase.ts) 统一复用；无法转文件的异常超长 `data:` URI 安全降级为 `letter` 首字徽章，并在 [BookmarkIcon.tsx](../packages/web/src/components/BookmarkIcon.tsx) 增加 `onError` 裂图自动回退。
- **绝对禁止**：严禁将非 WebP 二进制图标硬编码以 `.webp` 文件名上传至开启 `nosniff` 的文件服务；严禁对 `data:` URI 执行 `clampText` 截断。

#### PIT-43：WebAuthn `attestationObject` 尾部扩展段粘连 COSE 公钥切片与 `passkey/login` 漏做真实公钥密码学验签
- **现象 / 症状**：① 当认证器返回带扩展数据（`ED` 标志位 `0x80`）的 `authenticatorData` 时，若直接用 `slice(offset)` 截取末尾全部字节作为 `credentialPublicKey`，会把紧随其后的 CBOR 扩展字典一并混入公钥；② 若 `POST /api/ktab/auth/passkey/login` 仅检查签名 ASN.1 DER 头部结构而未用注册入库的 `public_key` 校验 `authenticatorData || SHA256(clientDataJSON)`，无法阻断构造合法 DER 外壳的伪造签名。
- **根本原因**：WebAuthn `attestedCredentialData` 中的 `credentialPublicKey` 是单个自定界 CBOR Map（COSE_Key），其后仍可能跟随 `extensions` CBOR Map；且 Goja 标准库未直接暴露 WebCrypto `subtle.verify`。
- **正确解法**：在 [ktab_lib.js](../packages/server/pb_hooks/ktab_lib.js) 与 [ktab_passkey.js](../packages/server/pb_hooks/ktab_passkey.js) 中按首个 CBOR 值精确结束偏移切取纯净 `COSE_Key`，并利用 Goja 原生 ES2020 `BigInt` 纯 JS 实现 **ES256（ECDSA P-256 SHA-256 `alg: -7`）** 与 **RS256（RSASSA-PKCS1-v1_5 SHA-256 `alg: -257`）** 真实公钥密码学验签，在更新 `counter` 与签发 JWT 前强制核验通过。
- **绝对禁止**：严禁在解析 `authenticatorData` 时用无边界 `slice(offset)` 吞入尾部 `extensions` 字节；严禁在任何 WebAuthn 登录接口中以格式/长度启发式检查替代真实公钥密码学验签。

#### PIT-44：在执行 3D 抬升倾斜的内层面板（`.env-hud-surface` / `.calendar-surface`）上直接绑定 `onMouseEnter/Leave` 或 `:hover` 引发边缘 `1~5px` 高频抽搐抖动
- **现象 / 症状**：鼠标悬停停留在 [EnvHudPopover.tsx](../packages/web/src/components/EnvHudPopover.tsx) 底部或侧边边缘 `1~5px` 处时，整个多环境弹出框产生 60Hz 高频上下抽搐闪烁与扫光重复触发。
- **根本原因**：内层 `.env-hud-surface` 悬停时执行 `perspective(720px) ... translateY(-5px) scale(1.024)` 位移变形；当 `onMouseEnter` / `onMouseLeave`、`getBoundingClientRect()` 采样与 CSS `.env-hud-surface:hover` 直接绑在该发生位移的内层元素上时，面板上抬 `-5px` 后底边脱离静止光标 → 触发 `mouseleave` 回落归零 → 落回光标再次触发 `mouseenter` 上抬，形成死循环振荡。
- **正确解法**：在 [EnvHudPopover.tsx](../packages/web/src/components/EnvHudPopover.tsx) 与 [CalendarWidget.tsx](../packages/web/src/components/CalendarWidget.tsx) 中严格采用与 `.tile-hit-zone` 一致的**双层静止命中区架构**：`onMouseEnter` / `onMouseMove` / `onMouseLeave` 与 `getBoundingClientRect()` 采样统一挂在 100% 物理静止（零 3D `transform`）的外层容器（`.env-hud-dock` / `.calendar-hit-zone`）上，[index.css](../packages/web/src/index.css) 中的背景聚光、菱格流动、对角扫光与微刻弧角亦全部由静止外层 `.env-hud-dock:hover .env-hud-surface` 与 `.calendar-hit-zone:hover .calendar-surface` 驱动。
- **绝对禁止**：严禁在任何执行 `translateY` / `rotateX` / `rotateY` 悬停变形的内层视觉面板上直接绑定 `onMouseEnter`、`onMouseLeave`、实时读取其变形后的 `getBoundingClientRect()` 或直接书写内层 `:hover` 触发规则。

#### PIT-45：带 `mask-image` 或 `opacity < 1` 入场动画的父容器形成 Blink Backdrop Root 导致子级 `backdrop-filter` 失效/慢半拍闪出，以及 3D 倾斜层斜边阶梯锯齿
- **现象 / 症状**：① 为 [EnvHudPopover.tsx](../packages/web/src/components/EnvHudPopover.tsx) 添加多级渐进背景虚化时，若把内层 `blur(28px)` 嵌套在带 `mask-image` 的父元素内则内层模糊完全失效；若外层 `.env-hud-dock` 挂载 `110ms` 的 `opacity: 0 -> 1` 入场动画，则背景模糊会在面板弹出 `110ms` 后才突然“慢半拍”闪现；② 面板执行 `perspective(720px) rotateX/Y` 3D 倾斜或 SVG 纹章加粗白 `stroke` 时，斜边与细刺处出现肉眼可见的像素阶梯锯齿。
- **根本原因**：① 在 Chromium/Blink 渲染管线中，任何带 `mask-image` 或 `opacity < 1` 的祖先节点都会创建隔离 Backdrop Root（`EffectNode`），阻断其内部后代 `backdrop-filter` 采样根页面背景，直至动画结束 `opacity` 达到 `1` 时才一次性释放；② GPU 将 3D 变换元素光栅化为贴边矩形纹理（`0px` 外边距）后做透视采样，矩形四条几何边界缺乏透明纹素过渡带，导致双线性插值失效产生阶梯锯齿。
- **正确解法**：① 在 [EnvHudPopover.tsx](../packages/web/src/components/EnvHudPopover.tsx) 与 [index.css](../packages/web/src/index.css) 中保持最外层 `.env-hud-dock` 从 `0ms` 起恒为 `opacity: 1` 且无 `mask-image`，将 `110ms` 滑入动画单独下放到面板包装层 `.env-hud-enter`，4 级渐进模糊层 `.env-hud-blur-s1..s4` 作为平级兄弟节点直接采样页面背景并在自身执行同步淡入；② 为 `.env-hud-surface` 与 `::after` 声明 `outline: 1px solid transparent; backface-visibility: hidden` 强制保留 `1px` 透明抗锯齿采样边，SVG 巴洛克花冠去除粗外描边改用纯矢量几何填充（`shapeRendering="geometricPrecision"`）。
- **绝对禁止**：严禁将 `backdrop-filter` 节点嵌套在带 `mask-image` 或执行 `opacity: 0 -> 1` 动画的祖先容器内部；严禁在 3D `perspective` 倾斜面板上省略透明抗锯齿边或给精密微雕 SVG 叠加粗实色外描边。

#### PIT-46：PocketBase `restoreBackup` 默认移走 `pb_data/ota` 导致热更实例 404、`execve` 沿用环境变量 `KTAB_BOOT_ID` 引发旧进程假阳性、以及前端重载前 `pagehide`/多标签页反写旧缓存
- **现象 / 症状**：① 经在线 OTA 热更新运行于 `/pb/pb_data/ota/releases/<ver>` 的实例执行 `$app.restoreBackup()` 后，虽然 `/api/health` 返回 `200`，但静态前端与全部 `/api/ktab/*` Hook 返回 `404` 白屏；② 若恢复后仅轮询裸 `/api/health` 或依赖环境变量 `KTAB_BOOT_ID`，会因 `execve` 原地替换进程保留原环境变量或在网络超时未重启时命中旧进程 `200`，提前误删本地 IndexedDB；③ 前端清空本地缓存后重载瞬间，`useWorkspacePersistence` 的 `pagehide` / `500ms` 防抖或同机其他已打开标签页会将内存中较新时间戳的旧数据重新写回本地库并通过 LWW 反向覆盖刚恢复的旧备份。
- **根本原因**：① PocketBase `RestoreBackup` 默认将 `pb_data` 下除 `backups` 与 `.pb_temp_to_delete` 外的全部目录（含 `ota/`）移入 `old_pb_data` 并在重启后删除；② `syscall.Exec` 不会重新走 `entrypoint.sh` 生成新 `KTAB_BOOT_ID`，仅重置 Go 进程内存 `$app.store()`；③ Local-First 架构下 `pagehide` 同步落盘与兄弟标签页内存态未冻结。
- **正确解法**：① 在 [main.pb.js](../packages/server/pb_hooks/main.pb.js) 注册 `onBackupCreate` 与 `onBackupRestore` 将 `"ota"` 加入 `e.exclude`，使数据库备份与恢复全程跳过 `pb_data/ota`；② 在 [ktab_lib.js](../packages/server/pb_hooks/ktab_lib.js) 生成仅存于 `$app.store()` 内存的 `instanceId` 并经 `/api/ktab/system/status` 暴露，[WebdavRemoteRestoreSection.tsx](../packages/web/src/components/settings/WebdavRemoteRestoreSection.tsx) 严格等待 `nextInstanceId !== baselineInstanceId` 后才清库；③ 在 [localDb.ts](../packages/web/src/db/localDb.ts) 与 [syncEngine.ts](../packages/web/src/sync/syncEngine.ts) 引入 `freezeLocalPersistence()` 写入熔断门闩并通过 `BroadcastChannel` 广播 `DB_RESTORED_RELOAD` 同步冻结重载所有同源标签页。
- **绝对禁止**：严禁在未将 `"ota"` 加入 `onBackupRestore` `e.exclude` 的情况下对容器化实例调用 `app.restoreBackup()`；严禁在 `restoreBackup` 流程中用裸 `/api/health` 或环境变量 `KTAB_BOOT_ID` 判定 `execve` 进程轮换完成；严禁在未冻结 `useWorkspacePersistence` 落盘与未通知兄弟标签页的情况下清空 IndexedDB 后重载。
