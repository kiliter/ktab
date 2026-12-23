# 02 · 前端视觉规范、交互约束与性能预算

> 本文档定义 `packages/web/` 的视觉设计语言、空间布局契约、Round 2 解耦后的模块化架构以及不可突破的 60/120fps 浏览器性能红线。任何涉及前端样式、动画或组件改动的任务必须先行阅读本文档及 [防踩坑红线库](./05-pitfalls-and-anti-patterns.md)。

---

## 一、核心视觉语言与晶透琉璃烫金融合体系（v1.1.2）

`ktab` 将**清透光学琉璃玻璃**（壁纸呼吸通透感，支持设置滑块实时微调）与**商务烫金名片工艺**（四角 `1px` 直折角细金线 `┌ ┐ └ ┘` + 边缘渐隐菱形细金线暗纹 + 渐隐金线分隔 + 哑光香槟古铜金描边胶囊）合二为一，并随壁纸亮度自动切换亮/暗双态：

- **亮壁纸主态（清透琉璃 + 蚀刻香槟金丝）**：
  - 晶透基底：`rgba(255, 255, 255, calc(--glass-opacity + 0.32))` 叠加对角玻璃高光与 `backdrop-filter: blur(calc(--glass-blur + 2px)) saturate(160%)`，壁纸云霞柔和透出且不发灰、不发黄；
  - 极细浅香槟金外框：`1px solid rgba(194, 168, 120, 0.52)` + 顶部晶莹内高光 `inset 0 1px 0 rgba(255, 255, 255, 0.72)`；
  - 四角直折角压印（`.hud-corners`）：零额外 DOM，纯 CSS 在磁贴、日历与多环境浮层四角绘制 `1px × 7px` 尖锐直角金线 `┌ ┐ └ ┘`（`#B3935C`）；
  - 菱形格纹暗纹（Guilloché Lattice）：磁贴右下角及多环境面板/日历/搜索框右侧绘制边缘渐隐的 `45° / -45°` 细金菱格暗纹；
  - 渐隐金线分隔（`.gold-hairline-divider`）与哑光香槟金描边胶囊（`border-[#DDD0B6] text-[#8E7347]`）；
  - 多环境面板（`.env-hud-surface`）采用 `rgba(255,255,255,0.88→0.78)` + `blur(20px)` 高清晰琉璃层，兼顾玻璃纵深感与底层高对比图标遮蔽清晰度。
- **暗壁纸自适应态（`[data-wp-tone="dark"]` · 熏黑琉璃 + 淡香槟金细线）**：
  - 半透熏黑琉璃 `rgba(26, 24, 21, 0.56→0.42)` + 细香槟金边 `rgba(212, 188, 138, 0.36)` + 四角 `1px` 淡金直折角（`#DFC695`）+ `13%` 蚀刻菱格暗纹 + 暖雪白墨色 `#FAF7F0`。

### 1.1 全局视觉 Token 与可调配置（`packages/web/src/index.css` & `src/data/seedData.ts`）

| CSS 变量 / 配置项 | 默认值 | 可调区间 | 设计意图 |
| :--- | :--- | :--- | :--- |
| `--foil-bronze` / `--foil-gold` | `#8E7347` / `#B89A62` | 固定 Token | 哑光香槟古铜铭文与细金线边框基准色 |
| `--foil-18k` / `--foil-champagne` | `#C7AC78` / `#DDCCB0` | 固定 Token | 四角压印、描边胶囊与悬停流光高光色阶 |
| `--glass-blur` / `--glass-opacity` | `5px` / `0.16` | `0~24px` / `0.04~0.70` | 控制琉璃玻璃透光模糊与通透浓度 |
| `--halo-intensity` | `0.34` | `0 ~ 0.55` | 卡片右下角菱格细金线暗纹浓度调节（零 `filter: blur()`） |
| `wallpaperBlur` | `0px` | `0px ~ 12px` | 默认壁纸原画锐利输出 |
| `wallpaperScrim` | `0.02` | `0 ~ 0.45` | 极微提亮柔光层，保证浅色壁纸顶部文字可读性 |

### 1.2 绝对视觉禁令
- **严禁发黄老旧米色卡底、厚重乳白雾面玻璃、土豪亮黄金（`#D4AF37`/`#E5C158` 滥用）、厚重纯黑激活块、赛博橙（`#F97316`）与 AI 紫粉渐变**：严格保持清透琉璃玻璃 + 极细低饱和哑光香槟古铜金线（`#8E7347 ~ #DDCCB0`）。
- **禁止篡改原版品牌图标**：`packages/web/src/components/BookmarkIcon.tsx` 必须 100% 原样渲染官方 SVG/PNG 或用户上传/粘贴的 WebP 原图，严禁给图标叠加人工圆角底色框、反色滤镜或常态 `drop-shadow`。
- **品牌标识纯净**：`packages/web/src/components/KtabLogo.tsx` 仅展示雪白香槟金几何 `K` 徽章 + `ktab` 字标，严禁添加 `FAST` 等多余后缀徽章。

### 1.3 壁纸明暗自适应墨色（`useWallpaperTone` + `data-wp-tone`）
- **采样算法**（`packages/web/src/utils/wallpaperTone.ts`）：通过 `32×18` 离屏 Canvas 对壁纸执行加权感知亮度采样（上方权重 `1.5`、中部 `1.2`、底部 `0.8`），平均亮度 `< 0.54` 判定为 `'dark'`，否则为 `'light'`。
- **同步命中零闪烁**：`preloadWallpapers()` 在后台完成全部分组与壁纸库图片的 `img.decode()` 及亮度预热并写入模块级 `toneCache`；`useWallpaperTone()` 在渲染期直接同步读取 `toneCache`，切换分组时根节点 `<div data-wp-tone={wallpaperTone}>` 瞬时切换墨色与玻璃透明度，零二次重渲染闪烁。

### 1.4 持久双缓冲 GPU 壁纸池（`packages/web/src/components/DaylightCanvas.tsx`）
- **架构原理**：`App.tsx` 计算所有分组与全局默认壁纸的去重集合 `wallpaperPool`（通常 2~5 张）传入 `DaylightCanvas`。所有壁纸以 `<img key={url} className="wp-pool-layer">` 常驻 DOM，**绝不在切分组时销毁重建 `<img>` 或等待 `decode()` 回调**。
- **纯 GPU 合成切换**：
  - 激活图层：`opacity: 1; transform: translate3d(0, 0, 0) scale(1.01); zIndex: 2`
  - 非激活图层：`opacity: 0; transform: translate3d(±1.6%, 0, 0) scale(1.035); zIndex: 1`
  - `.wp-pool-layer` 仅对 `opacity`（`280ms`）与 `transform`（`360ms`）做原生 CSS transition，高频连点多个分组时由浏览器合成器 0ms 原生打断重定向。
- **无读回琥珀光刃**：切换壁纸时触发 `280ms` 半透明琥珀金渐变光束（`.wp-laser-from-right` / `.wp-laser-from-left`），纯 `translate3d` 驱动，**严禁使用 `clip-path: polygon(...)` 与 `mix-blend-mode: screen`**。
- **程序化光影兜底**：无图片壁纸时回退 `packages/web/src/components/LiquidPrismCanvas.tsx`，并已接入 `visibilitychange` 事件在后台标签页自动暂停 `requestAnimationFrame`。

---

## 二、空间布局与核心组件交互契约

### 2.1 全宽顶栏 `TopDock`（`packages/web/src/components/TopDock.tsx`）
- `<header>` 采用全宽三列 Grid 布局：`w-full px-5 pt-4 flex flex-wrap items-center justify-between gap-3 md:grid md:grid-cols-[1fr_auto_1fr]`（严禁回加 `max-w-[1220px] mx-auto` 导致大屏向中间坍缩）：
  - **左列（`md:justify-self-start`）**：`K ktab` 胶囊，左边缘 `20px`（`px-5`）与左上角日历（`left-5`）严格对齐。
  - **中列（`md:justify-self-center`）**：空间分组胶囊导航，支持单击切换、双击行内重命名、激活态 `···` 与右键呼出分组管理菜单（重命名、8 色标、分组专属壁纸上传/重置、左右排序、二次确认安全删除）、末尾 `+` 内联新建分组。
  - **右列（`md:justify-self-end`）**：云同步状态弹出层（`已同步` / `同步中...` / `离线缓存` / `仅本地`）、`收藏` 快捷抓取、`设置` 系统设置中心、`Kevin`/用户下拉菜单（刷新同步、重置本地数据、切换账号/登录页、退出登录）。

### 2.2 左上角节假日日历 `CalendarWidget`（`packages/web/src/components/CalendarWidget.tsx`）
- 固定定位于 `fixed top-[68px] left-5 z-40`，**默认展开**（`expanded = true`，宽 `228px` 紧凑月历牌），仅通过顶部折叠/展开按钮手动切换（**严禁**点击空白处或按 `Esc` 自动收起）。
- 纯本地计算（`packages/web/src/data/calendarData.ts`），支持中国法定节假日 `休`/`班` 角标、农历、二十四节气、国际节日与未来 60 天倒计时。**严禁引入任何 iCloud/CalDAV 日历同步功能**。

### 2.3 独立时钟 `HeroClock`（`packages/web/src/components/HeroClock.tsx`）
- 拆分为 `React.memo` 独立子组件，内部独享 `1000ms` `setInterval`，避免每秒跳秒触发 `App` 及全部磁贴重渲染。
- 居中极简排版（无两侧翼块、无时钟下方冗余日期胶囊）：`hours` 与 `minutes` 单独应用 `tracking-[-0.045em]`，秒数使用正字距 `tracking-[0.06em]` 且绝不继承负字距；使用轻量 CSS `text-shadow` 替代 `filter: drop-shadow`，空闲无限动画数为 `0`。

### 2.4 命令搜索栏 `PrismSearchBar`（`packages/web/src/components/PrismSearchBar.tsx`）
- 支持快捷键 `⌘K` / `Ctrl+K` / `/` 聚焦、`Tab` 循环切换搜索引擎、`Esc` 清空并失焦。
- **52px 专属呼吸走廊**：聚焦后搜索引擎切换条绝对定位在 `top-[calc(100%+7px)]`（高约 `31px`），网格顶部 `pt-11` 预留足够呼吸间距，展开引擎切换条时**绝不遮挡或推挤第 1 行卡片**。
- 输入关键词时实时检索全部常规书签与多环境子项并支持一键新标签直达。
- 动效节制：`.prism-search-shell::before` 的 `prism-spin` 旋转光带**仅在 `[data-focused="true"]` 时运行**，失焦静默态 0 动画开销；外圈光晕使用零模糊径向渐变（禁止 `filter: blur(14px)`）。

### 2.5 宽屏矩阵与 V1 纯净磁贴 `ShortcutCard`（`packages/web/src/components/ShortcutCard.tsx`）
- **网格规范**：`<main className="ktab-scroll ktab-scroll-mask">` 独立纵向滚动，内置 `max-w-[1280px] mx-auto px-6 pt-11 pb-24`，支持 `8 / 10 / 12` 列配置（默认 `10` 列，`gap-x-5 gap-y-4`），上下边缘采用 `.ktab-scroll-mask` 光学羽化渐隐。
- **切组 3D 波浪入场动画**：切换分组时递增 `gridSwitchSeq`，依据切换方向（`tabSwitchDir`）对每张卡片外层容器挂载 `.tile-wave-next` / `.tile-wave-prev` 纯 GPU `transform` + `opacity` 3D 斜向波浪级联入场（`--tile-delay` 上限 `200ms`，采用 `animation-fill-mode: backwards` 保证动画结束后 `transform` 归零不干扰 `@dnd-kit`）。
- **纯净磁贴外观**：标准高度 `96px`（紧凑模式 `88px`），卡片内仅呈现原版图标 + 单行标题 + 悬停右上角编辑铅笔按钮；**严禁出现左上角 `Layers` 角标、右上角灰点、底部多环境圆点或卡片内斜切/坍缩分割**。
- **防边缘悬停抖动**：外层 `.tile-hit-zone` 保持物理静止负责接管鼠标事件，内层 `.tech-tile` 独立执行 3D 抬升与倾斜，彻底消除光标停留在磁贴底边 `2px` 处反复触发进出抖动。
- **零回流双端 3D 倾斜（v1.1.0 根治多环境卡片不晃动）**：`onMouseEnter` 单次缓存 `outerRef.current.getBoundingClientRect()` 至 `rectRef`；`handleMouseMove` **不再因 `envDockOpen` 短路**，而是通过原生 DOM 归属校验 `outerRef.current?.contains(e.target as Node)` 天然排除已 Portal 到 `document.body` 的多环境浮层坐标，并在 `rectRef.current` 为空时惰性补读，确保单环境与多环境卡片（含从浮层滑回卡片）均通过 `requestAnimationFrame` 零 `setState` 丝滑驱动 3D 倾斜与 `--mx`/`--my` 24K 烫金流光。
- **拖拽排序零偏移**：`@dnd-kit` `<DragOverlay>` 必须通过 `createPortal(..., document.body)` 挂载到 `document.body`，且 `.ktab-scroll` **严禁设置 `contain: layout`**，确保拖拽浮层与碰撞矩形 100% 与视口对齐。

### 2.6 Portaled 18K 烫金多环境 HUD 列表 `EnvHudPopover`（`packages/web/src/components/EnvHudPopover.tsx`）
- **双层防抖结构与浮层自身 3D 晃动（v1.1.0）**：
  - **外层静止容器（`.env-hud-dock`）**：经 `createPortal(..., document.body)` 挂载，承担 `position: fixed` 坐标（`left`/`top`/`bottom`/`width`）、隐形悬停桥接带（`-top-5`/`-bottom-5`）、18K 金针系泊线（`.env-tether-beam`）以及 `onMouseEnter={onKeepOpen}` / `onMouseLeave={onScheduleClose}` 与 `onMouseMove={(e) => e.stopPropagation()}`，**外层绝不施加 3D 倾斜**，从根源杜绝边缘抖动及与 `bottom` 向上翻转定位冲突。
  - **内层 3D 烫金面板（`.env-hud-surface`）**：独立持有 `surfaceRef` 与 `rectRef`，`onMouseEnter` 单次缓存尺寸，`onMouseMove` 经 `requestAnimationFrame`（零 React `setState`）更新 `--mx`/`--my` 24K 流光与克制微倾 `perspective(760px) rotateX(±4.5deg) rotateY(±4.5deg) translateY(-1.5px)`，`onMouseLeave` 与组件卸载时严格取消 `rAF` 并复位 `transform`。
- **行悬停零重渲染**：行悬停 **100% 使用纯 CSS Tailwind `group/row` 工具类**，常态为温润珠光白瓷/哑光曜石内嵌卡，悬停瞬切曜石黑底 `#161411`（暗壁纸 `#0D0C0A`）+ 18K 金边与香槟金箭头，严禁引入 `hoveredEnvId` 等 React state，维持 0 重渲染、120fps 跟手滑动。
- **智能上下翻转与防裁切**（`ShortcutCard.tsx` `computePopoverCoords`）：
  - 翻转判定：`openAbove = spaceBelow < estH + 20 && rect.top > spaceBelow`（`estH = Math.min(392, 52 + envs.length * 54)`）。
  - 向上弹出（`placement === 'top'`）使用 `bottom: window.innerHeight - rect.top + gap`、`top: undefined` 定位（严禁依赖行内 `transform: translateY(-100%)`，避免被 `.env-hud-dock` 入场动画终态覆盖），同时 18K 金针系泊线反转为 `flex-col-reverse` + `bg-gradient-to-t` 贴合卡片上边缘。
  - 列表滚动高度动态计算：`maxListHeight = Math.min(340, Math.max(140, Math.floor(availableSpace - 64)))`，保证 1440×900 下 6 环境完整展示零半行裁切。
- **交互细节**：右侧 `<kbd>`（`opacity-100 group-hover/row:opacity-0`）与 `<ArrowUpRight>`（`opacity-0 group-hover/row:opacity-100`）常驻固定槽位严格互斥，绝不重叠；支持 `1`~`9` 键盘直达、一键复制 URL、点击后行闪现翡翠绿 `!bg-emerald-600` + `✓` 且**浮层保持打开**支持连续打开多个环境。

### 2.7 全局 Z-Index 层级表与嵌套 `Escape` 隔离

| Z-Index | 组件 / 层级 | 说明 |
| :--- | :--- | :--- |
| `z-0`（内含 `z-[1..5]`） | `DaylightCanvas` | 持久壁纸图层池、琥珀光刃、柔光遮罩、点阵层 |
| `z-10` | `<main>` 磁贴网格 | 独立滚动书签矩阵 |
| `z-20` | `AuthPage` / 拖拽占位槽 | 全屏登录视图 / 拖拽中槽位 |
| `z-30` | `TopDock` + 时钟 + 搜索栏外层 | 固定顶部导航与命令区 |
| `z-40` | `CalendarWidget` / `PrismSearchBar` / 激活磁贴 | 左上角日历、搜索框与当前展开 HUD 的磁贴 |
| `z-50` | Toast 通知 / 搜索下拉 / 顶栏用户菜单 | 轻反馈提示与顶栏下拉浮层 |
| `z-[70]` | `ModalShell` | `SettingsModal`、`ShortcutModal`、`QuickCaptureModal` 统一弹窗层 |
| `z-[105]` | `EnvHudPopover` | Portaled 多环境 HUD 浮层 |
| `z-[110]` | `@dnd-kit` `<DragOverlay>` | Portaled 拖拽跟随磁贴 |
| `z-[120]` | `ContextMenu` | 右键菜单（`useLayoutEffect` 实测高宽动态夹紧 + `max-h-[calc(100vh-24px)]`） |
| `z-[150]` | `ConfirmDialog` | 全局最高层级二次确认弹窗 |

- **嵌套 `Escape` 键隔离**：`ConfirmDialog.tsx` 在捕获阶段（`capture: true`）拦截 `Escape` 并执行 `e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();`；`ModalShell.tsx` 监听顶部检查 `if (e.defaultPrevented) return;`，确保顶层确认弹窗存在时按 `Esc` 仅关闭确认框，绝不误关底层设置/编辑弹窗。

---

## 三、前端模块化代码组织（Round 2 解耦终态）

为彻底消除巨石组件（God Components），`packages/web/src/` 按职责划分为 4 个领域层：

```mermaid
flowchart TB
  App["App.tsx (639行 · 编排与视图)"]
  subgraph Hooks["src/hooks/ (4个高内聚 Hooks)"]
    H1["useWorkspacePersistence.ts<br/>0ms fastSnap + IDB水合 + 500ms防抖落盘"]
    H2["useWorkspaceSync.ts<br/>PocketBase SyncEngine + SSE + BroadcastChannel"]
    H3["useExtensionBridgeSync.ts<br/>KTAB_READY / AUTH_SYNC / 700ms延迟THEME_SYNC"]
    H4["useWorkspaceActions.ts<br/>书签/分组/壁纸CRUD + 分数排序 + Tombstone + 导入导出"]
  end
  subgraph UI["src/components/ui/ (3个复用原语)"]
    U1["ModalShell.tsx (遮罩/Esc隔离)"]
    U2["OtpCodeInput.tsx (6位TOTP输入)"]
    U3["SegmentedControl.tsx (通用分段器)"]
  end
  subgraph Settings["src/components/settings/ (5个独立Tab)"]
    S1["GeneralTab.tsx"]
    S2["AppearanceTab.tsx"]
    S3["SearchTab.tsx"]
    S4["AccountTab.tsx (含TOTP scrollIntoView)"]
    S5["BackupTab.tsx"]
  end
  subgraph CoreUI["核心工作台组件"]
    C1["DaylightCanvas.tsx (GPU壁纸池)"]
    C2["TopDock.tsx (全宽三列)"]
    C3["HeroClock.tsx (独立跳秒)"]
    C4["PrismSearchBar.tsx"]
    C5["ShortcutCard.tsx + EnvHudPopover.tsx"]
    C6["CalendarWidget.tsx / ContextMenu.tsx / ConfirmDialog.tsx"]
  end

  App --> Hooks
  App --> CoreUI
  Settings --> UI
  CoreUI --> UI
```

### 复用规则（新增代码必须遵守）
1. **新增弹窗**：统一包裹 `src/components/ui/ModalShell.tsx`，禁止手写重复的固定遮罩与 `Escape` 监听。
2. **新增 6 位数字验证码输入**：复用 `src/components/ui/OtpCodeInput.tsx`（支持粘贴填充、自动进格、退格回跳、满位触发回调）。
3. **新增互斥开关/列数切换器**：复用 `src/components/ui/SegmentedControl.tsx`。
4. **URL 格式化、首字徽章、强调色板**：统一从 `@ktab/shared` 导入 `formatShortHost`、`normalizeHttpUrl`、`deriveFallbackLetters`、`ACCENT_COLOR_PALETTE`、`GROUP_ACCENT_PALETTE`、`PROJECT_ENV_TONES`，禁止在 `packages/web` 内重复定义。
5. **所有异步定时器**：任何 `window.setTimeout` 必须存入 `useRef` 并在组件卸载或重触发前显式 `clearTimeout`（参考 Round 3 闭环 19/19 零泄漏基线）。

---

## 四、量化性能预算（不可突破红线）

基于 `http://localhost:5178/`（1440×900 真实 Chrome）Round 1 基线与 Round 3 / Phase B 实测终态对比，后续所有迭代严禁突破以下预算上限：

| 性能指标 | Round 1 改造前基线 | 终态实测值（v1.0.2 / v1.1.0） | 强制性能预算上限 |
| :--- | :--- | :--- | :--- |
| 空闲常驻无限 CSS 动画数 | `5` 个 | **`0` 个** | **`<= 0`（绝对零容忍）** |
| 工作台前景 `backdrop-filter: blur()` 图层数 | `40+` 层 | **`0` 层（v1.1.0 全面清零）** | **`<= 0`（前景实体材质零毛玻璃）** |
| 卡片区常态 `filter: blur()` 图层数 | `35` 层 | **`0` 层** | **`<= 0`** |
| 全局常态 `filter: drop-shadow()` 图层数 | `74` 层 | **`0` 层** | **`<= 0`** |
| 卡片常态 `transform-style: preserve-3d` | `35` 层 | **`0` 层** | **`<= 0`** |
| 工作台空闲 DOM 节点总数 | `740` 节点 | **`565` 节点** | **`<= 620` 节点** |
| 空装饰 `<div>` 数量 | `213` 个 | **`38` 个（-82.2%）** | **`<= 60` 个（每卡 `<= 1`）** |
| 高频 12 次切分组（含壁纸）P95 帧耗时 | `183.3ms`（4 次 Long Task） | **`16.8ms`（0 次 Long Task）** | **`<= 20ms`（0 次 >33ms 掉帧）** |
| 6 行多环境 HUD 快速扫滑最大帧耗时 | `549.9ms` | **`16.8ms`（-96.9%）** | **`<= 20ms`（0 React 重渲染）** |
| 控制台错误 / 页面未捕获异常 | `0` | **`0`** | **`=== 0`** |

> 延伸阅读：查看触发上述预算的历史故障根因，请查阅 [05 · 防踩坑与反模式红线库](./05-pitfalls-and-anti-patterns.md)；查看选型背景，请查阅 [06 · 架构与交互决策记录 (ADR)](./06-adr-decisions.md)。
