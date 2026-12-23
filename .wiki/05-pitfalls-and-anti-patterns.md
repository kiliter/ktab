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
