# 02 · 前端视觉规范、交互约束与性能预算

> 本文档定义 `packages/web/` 的视觉设计语言、空间布局契约、Round 2 解耦后的模块化架构以及不可突破的 60/120fps 浏览器性能红线。任何涉及前端样式、动画或组件改动的任务必须先行阅读本文档及 [防踩坑红线库](./05-pitfalls-and-anti-patterns.md)。

---

## 一、核心视觉语言与零实时模糊高透晶面烫金体系（v1.2.5 / v1.2.6）

`ktab` 将**零 `backdrop-filter` 高透晶面琉璃**（光学多层渐变高光 + 壁纸呼吸通透感，彻底消除大面积实时模糊 GPU 合成瓶颈）与**商务烫金名片工艺**（四角 `1px` 直折角细金线 `┌ ┐ └ ┘` + 悬停流动菱形细金线暗纹 + 渐隐金线分隔 + 哑光香槟古铜金描边胶囊 + 2x Retina 鼠标粒子系统）合二为一，并随壁纸亮度自动切换亮/暗双态：

- **亮壁纸主态（高透晶面 + 蚀刻香槟金丝）**：
  - 晶透基底：`rgba(255, 255, 255, ...)` 多层对角镜面高光渐变（**全站 `0` 个 `backdrop-filter: blur(...)`**），壁纸柔和透出且大弹窗/网格 120fps 零合成卡顿；
  - 极细浅香槟金外框：`1px solid rgba(194, 168, 120, 0.52)` + 顶部晶莹内高光 `inset 0 1px 0 rgba(255, 255, 255, 0.72)`；
  - **四隅微刻纺锤星芒角（`.hud-corners`）**：零额外 DOM，纯 CSS Data-URI SVG 在磁贴、日历与浮层四角微刻贴合圆角曲率的香槟金同心弧丝与精微尖菱星芒（亮态 `#a58246`/`#c99a45`，暗态 `#dfc695`/`#fae4b2`），彻底替代与圆角割裂的生硬 `┌ ┐ └ ┘` 直角，悬停仅通过纯 GPU `opacity` + `transform: scale(...)` 扩张锁定；
  - **《丝之歌》哥特镂空骨雕动态缩放阵盘（[`SilkFolderFrame.tsx`](../packages/web/src/components/SilkFolderFrame.tsx)）**：桌面平铺式子分组阵盘，持久化在 `AppearanceConfig.folders` 随 `user_settings` 自动本地持久化与 PocketBase 多端同步；通过 `ResizeObserver` 在 1:1 真实像素坐标系下参数化绘制变粗细书法骨雕轮廓（左上外翘主骨棘 + 3 枚 `evenodd` 镂空骨眼 + 74% 渐尖顶梁、右下双蔓交缠荆棘花卷 + 波浪渐尖底梁、右上分叉双刺与左下开放呼吸断口、左右腰际悬停张翼镂空指针徽 `◄` `►`、顶部古典衬线标题与大黄蜂双角缠丝线轴分割纹章、内部卡片悬停斜对角骨爪锁定框及右下隐形融合双棘缩放手柄）；亮壁纸采用与全站 `.hud-corners` 同源的温润 18K 哑光香槟古铜金三色阶立体渐变（`#BE9B5E → #9A7840 → #7D5F2D`）镶 `0.75px` 珠光暖白浮雕微边 + 无界羽化高透晶纱，暗壁纸采用暖曜石烟熏羽化底纱（`rgba(20, 18, 15, ...)`）托起月光象牙香槟骨瓷立体渐变（`#FDF6E7 → #E5CFA3 → #C4A66E`）（空闲 0 动画，0 `backdrop-filter`，0 `drop-shadow`）；支持实时拖拉改变行列尺寸（`1×1`~`6×6`）、双击标题行内重命名、`ConfirmDialog` 安全解散及 `@dnd-kit` 双向拖入/拖出/阵盘内重排。
  - 悬停流动菱形暗纹（`diamond-lattice-flow`）：空闲态收缩至 `inset: 0` 且零运行动画，仅在 `:hover::before` 扩展至 `-20px` 并挂载 `will-change: transform` 驱动无缝对角流动；
  - 渐隐金线分隔（`.gold-hairline-divider`）与哑光香槟金描边胶囊（`border-[#DDD0B6] text-[#8E7347]`）。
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
- **采样算法**（`packages/web/src/utils/wallpaperTone.ts`）：复用全局单例 `32×18` 离屏 Canvas 对已解码壁纸 `HTMLImageElement` 执行加权感知亮度采样（上方权重 `1.5`、中部 `1.2`、底部 `0.8`），平均亮度 `< 0.54` 判定为 `'dark'`，否则为 `'light'`。
- **持久化预种与去重零闪烁**：启动时通过 `seedWallpaperTones()` 直接灌入壁纸记录已持久化的 `dominantTone`，并通过 `pendingToneMap` 合并并发采样请求；`preloadWallpapers()` 解码后直接传入同一 `Image` 实例采样（消除二次 `new Image()` 重复解码），切换分组时 `<div data-wp-tone={wallpaperTone}>` 瞬时切换墨色。

### 1.4 持久双缓冲 GPU 壁纸池（`packages/web/src/components/DaylightCanvas.tsx`）与 2x Retina 粒子画布（`GoldParticleCanvas.tsx`）
- **壁纸池架构**：`DaylightCanvas` 采用自定义 `React.memo` 比较器（仅监听 4 个壁纸相关配置字段），所有壁纸以 `<img key={url} className="wp-pool-layer">` 常驻 DOM，**仅对当前激活及正在淡出的过渡图层动态设置 `willChange: 'opacity, transform'`**，释放静止隐藏壁纸的 GPU 显存锁。
- **无读回琥珀光刃**：切换壁纸时触发 `280ms` 半透明琥珀金渐变光束（`.wp-laser-from-right` / `.wp-laser-from-left`），纯 `translate3d` 驱动。
- **按需懒加载程序化光影**：`LiquidPrismCanvas.tsx` 通过 `React.lazy` 按需分包（默认图片壁纸下不加载），内部缓存背景/暗角渐变、预烘焙 210px 光标聚光精灵、复用 12 顶点投影数组并在 `reducedMotion` 静止后自动停帧。
- **零 GC 2x Retina 粒子系统（`GoldParticleCanvas.tsx`）**：严格锁定 `dpr = Math.min(window.devicePixelRatio || 1, 2)` 与逻辑 CSS 宽高，使用预分配定长对象池（`trailPool`/`sparkPool`/`ripplePool` Swap-and-Pop 回收，运行时 0 对象分配）、静态 `GOLD_SOLID` + `ctx.globalAlpha`（0 字符串拼接）、预烘焙 2x 光标星晕精灵（0 每帧 `createRadialGradient`）、内联无三角函数 `drawFourPointStarFast`/`drawDiamondFast`、包围盒脏矩形 `clearRect`，以及空闲态 30fps `dt` 归一化降频 + `pointermove`/`pointerdown`/切组 0ms 瞬时唤醒 120fps。

---

## 二、空间布局与核心组件交互契约

### 2.1 全宽顶栏 `TopDock`（`packages/web/src/components/TopDock.tsx`）
- `<header>` 采用全宽三列 Grid 布局：`w-full px-5 pt-4 flex flex-wrap items-center justify-between gap-3 md:grid md:grid-cols-[1fr_auto_1fr]`（严禁回加 `max-w-[1220px] mx-auto` 导致大屏向中间坍缩）：
  - **左列（`md:justify-self-start`）**：`K ktab` 胶囊，左边缘 `20px`（`px-5`）与左上角日历（`left-5`）严格对齐。
  - **中列（`md:justify-self-center`）**：空间分组胶囊导航，支持单击切换、双击行内重命名、激活态 `···` 与右键呼出分组管理菜单（重命名、8 色标、分组专属壁纸上传/重置、左右排序、二次确认安全删除）、末尾 `+` 内联新建分组。
  - **右列（`md:justify-self-end`）**：云同步状态弹出层（`已同步` / `同步中...` / `离线缓存` / `仅本地`）、`扩展` 本机直下与开发者安装引导按钮（仅普通网页访问 `!isRunningInExtensionHost()` 时展示，扩展新标签页宿主内自动收起，同时在 `GeneralTab.tsx` 保留常驻入口打开 `ExtensionGuideModal.tsx`）、`收藏` 快捷抓取、`设置` 系统设置中心、`Kevin`/用户下拉菜单（刷新同步、重置本地数据、切换账号/登录页、退出登录）。

### 2.2 左上角节假日日历 `CalendarWidget`（`packages/web/src/components/CalendarWidget.tsx`）
- 固定定位于 `fixed top-[60px] left-5 z-40`，**默认展开**（`expanded = true`，宽 `224px` 恒定宽度紧凑月历牌），仅通过顶部折叠/展开按钮平滑手风琴切换（**严禁**点击空白处或按 `Esc` 自动收起）。
- **双层静止命中防抖 120fps 3D 倾斜与扫光**：外层 `<aside className="calendar-hit-zone">` 保持 100% 物理静止并统一接管 `onMouseEnter/Move/Leave`（缓存静止外框 `hitZoneRef.current.getBoundingClientRect()`，折叠切换或拖拽期自动失效/复位）；内层 `.calendar-surface.glass-crystal` 通过 `requestAnimationFrame`（0 React `setState`）驱动 `perspective(780px)` 丝滑 3D 倾斜、`--mx`/`--my` 24K 游标聚光、`.tile-hover-sheen` 对角香槟金扫光与 `.hud-corners` 扩张（CSS 均由 `.calendar-hit-zone:hover` 触发，四边边缘 0 抽搐抖动）。
- 纯本地计算（`packages/web/src/data/calendarData.ts`），支持中国法定节假日 `休`/`班` 角标、农历、二十四节气、国际节日与未来 60 天倒计时。**严禁引入任何 iCloud/CalDAV 日历同步功能**。

### 2.3 独立时钟 `HeroClock`（`packages/web/src/components/HeroClock.tsx`）
- 拆分为 `React.memo` 独立子组件，内部独享 `1000ms` `setInterval` 并在 `visibilitychange` 后台标签页隐藏时自动暂停定时器、切回前台立即同步唤醒。
- **纯 GPU 合成器秒数进度条**：底部秒数进度条采用 `transform: scaleX(...)` + `origin-left` + `transition-transform` 驱动（严禁对 `width` 做每秒过渡动画触发主线程 Layout + Paint），空闲无限动画数为 `0`。

### 2.4 命令搜索栏 `PrismSearchBar`（`packages/web/src/components/PrismSearchBar.tsx`）
- 支持快捷键 `⌘K` / `Ctrl+K` / `/` 聚焦、`Tab` 循环切换搜索引擎、`Esc` 清空并失焦。
- **52px 专属呼吸走廊**：聚焦后搜索引擎切换条绝对定位在 `top-[calc(100%+7px)]`（高约 `31px`），网格顶部 `pt-11` 预留足够呼吸间距，展开引擎切换条时**绝不遮挡或推挤第 1 行卡片**。
- 输入关键词时实时检索全部常规书签与多环境子项并支持一键新标签直达。
- 动效节制：`.prism-search-shell::before` 的 `prism-spin` 旋转光带**仅在 `[data-focused="true"]` 时运行**，失焦静默态 0 动画开销；外圈光晕使用零模糊径向渐变（禁止 `filter: blur(14px)`）。

### 2.5 宽屏矩阵与 V1 纯净磁贴 `ShortcutCard`（`packages/web/src/components/ShortcutCard.tsx`）
- **网格规范**：`<main className="ktab-scroll">` 独立纵向滚动，内置 `max-w-[1260px] mx-auto px-6 pt-[68px]`，支持 `10 / 12 / 14 / 16` 列配置（默认 `14` 列，`gap-x-2.5 gap-y-5`）。
- **切组 3D 波浪入场动画**：切换分组时递增 `gridSwitchSeq`，依据切换方向（`tabSwitchDir`）对每张卡片外层容器挂载 `.tile-wave-next` / `.tile-wave-prev` 纯 GPU `transform` + `opacity` 3D 斜向波浪级联入场（`--tile-delay` 上限 `200ms`，采用 `animation-fill-mode: backwards` 保证动画结束后 `transform` 归零不干扰 `@dnd-kit`）。
- **紧致图标对齐方砖外观**：将 `.tech-tile` 收紧为与图标等比对齐的 `58×58px`（紧凑模式 `50×50px`）圆角方形晶透烫金方砖（内置 `34×34px` 原版图标，四边等距 `12px` 留白，彻底消除宽矩形两侧大面积空底），节点标题以纯白字体（`#FFFFFF` + 细腻深色 `text-shadow` 描边衬影）居中置于方砖正下方，悬停右上角浮现圆形编辑铅笔按钮；**严禁出现左上角 `Layers` 角标、右上角灰点、底部多环境圆点或卡片内斜切/坍缩分割**。
- **防边缘悬停抖动**：外层 `.tile-hit-zone` 保持物理静止负责接管鼠标事件，内层 `.tech-tile` 独立执行 3D 抬升与倾斜，彻底消除光标停留在磁贴底边 `2px` 处反复触发进出抖动。
- **零回流双端 3D 倾斜（v1.1.0 根治多环境卡片不晃动）**：`onMouseEnter` 单次缓存 `outerRef.current.getBoundingClientRect()` 至 `rectRef`；`handleMouseMove` **不再因 `envDockOpen` 短路**，而是通过原生 DOM 归属校验 `outerRef.current?.contains(e.target as Node)` 天然排除已 Portal 到 `document.body` 的多环境浮层坐标，并在 `rectRef.current` 为空时惰性补读，确保单环境与多环境卡片（含从浮层滑回卡片）均通过 `requestAnimationFrame` 零 `setState` 丝滑驱动 3D 倾斜与 `--mx`/`--my` 24K 烫金流光。
- **拖拽排序零偏移**：`@dnd-kit` `<DragOverlay>` 必须通过 `createPortal(..., document.body)` 挂载到 `document.body`，且 `.ktab-scroll` **严禁设置 `contain: layout`**，确保拖拽浮层与碰撞矩形 100% 与视口对齐。

### 2.6 Portaled 18K 烫金多环境 HUD 列表 `EnvHudPopover`（`packages/web/src/components/EnvHudPopover.tsx`）与悬浮快捷栏 `BottomDock`（`packages/web/src/components/BottomDock.tsx`）
- **双层静止命中防抖结构、《丝之歌》顶冠/底托微雕与 120fps 3D 晃动 + 扫光**：
  - **外层静止容器（`.env-hud-dock`）**：经 `createPortal(..., document.body)` 挂载，承担 `position: fixed` 坐标（`left`/`top`/`bottom`/`width`）、覆盖 `tetherLen + 14` 全间距的隐形悬停桥接带、精准咬合顶冠/底托的 18K 金针系泊线（`.env-tether-beam`）以及**统一接管 `onMouseEnter` / `onMouseMove` / `onMouseLeave` 与 `.env-hud-dock:hover` CSS 选择器**（严格缓存静止 `dockRef.current.getBoundingClientRect()`，**外层绝不施加 3D 倾斜，内层 `.env-hud-surface` 绝不直绑 `:hover` 或鼠标进出事件**），从根源彻底消除底边/侧边 `1~5px` 抬升脱离光标导致的 60Hz 边缘抽搐抖动及 `bottom` 向上翻转冲突。
  - **内层 3D 烫金面板（`.env-hud-surface`）与《丝之歌》巴洛克顶冠/底托**：在全站 0 `backdrop-filter` / 0 `drop-shadow` 基线下，通过 `requestAnimationFrame` 实时驱动 `perspective(720px) rotateX(...) rotateY(...) translateY(-5px) scale(1.024)`（跟手期 `data-tracking="true"` 暂停 CSS `transform` transition，移出恢复 `260ms` 弹性回正）、`--mx`/`--my` 24K 径向聚光、`.tile-hover-sheen` 对角扫光与 `.hud-corners` 微刻弧角；同时在 `.env-hud-surface` 内（`.env-hud-clip` 之外，不被 `overflow: hidden` 裁切且随面板 1:1 同步 3D 倾斜）上下居中挂载 **《丝之歌》顶部大黄蜂面具巴洛克卷草冠（`EnvSilksongCrownSvg`，`top: -18px`，`236×26px`）** 与 **底部圣甲虫圆印直立 S/Ƨ 涡卷莨菪羽叶托（`EnvSilksongPedestalSvg`，`bottom: -14px`，`220×20px`）**——全部采用闭合变粗细三次贝塞尔实体轮廓 + `fillRule="evenodd"` 镂空眼孔/甲壳缝 + 左右 `<g transform="translate(W, 0) scale(-1, 1)">` 镜像对称，配合暗壁纸三色阶月光暖象牙香槟金（`#FFFDF5 → #EAD3A2 → #C8A86C` + `0.65px` 暖曜石浮雕托底微边）与亮壁纸 18K 香槟古铜金（`#CCA764 → #9E7B42 → #7E5F2D` + `0.65px` 珠光暖白浮雕托底微边）。
- **悬浮晶透香槟金 `BottomDock`（`packages/web/src/components/BottomDock.tsx`）**：
  - **跨分组全局固定与零迁移多端云同步**：固定列表有序保存在 `AppearanceConfig.dockBookmarkIds`，随 `user_settings` 自动同步至 IndexedDB、`localStorage` 快映、`BroadcastChannel`、JSON 备份与 PocketBase 云端；支持网格节点右键「固定到底部 Dock 栏 / 从底部 Dock 栏移除」、直接拖拽网格卡片入栏（`useDroppable` 磁吸高亮），以及 Dock 内右键左移/右移排序、定位所属空间分组与移除。
  - **120fps 纯 GPU 高斯鱼眼波浪放大与特效联动**：鼠标横滑时通过 `rAF` 计算高斯距离权重驱动 `translate3d(pushX, liftY, 0) scale(...) rotateX/Y(...)` 抛物线抬升与邻位自然推开（0 Flexbox 宽高重排、0 React `setState`），叠加 `--dock-mx`/`--dock-my` 24K 游标流光边框、悬停流动菱格暗纹、新入栏 3D 弹簧跃入 + 金色冲击波光环 + 2x Retina 粒子星爆（`emitGoldStarburst`）、点击双跳弹性启动与向上弹出的多环境 `EnvHudPopover`。
- **行悬停零重渲染**：行悬停 **100% 使用纯 CSS Tailwind `group/row` 工具类**，常态为温润珠光白瓷/哑光曜石内嵌卡，悬停瞬切曜石黑底 `#161411`（暗壁纸 `#0D0C0A`）+ 18K 金边与香槟金箭头，严禁引入 `hoveredEnvId` 等 React state，维持 0 重渲染、120fps 跟手滑动。
- **智能上下翻转、顶冠/底托视口净空防裁切与零延迟四级渐进景深虚化**（`ShortcutCard.tsx` `computePopoverCoords`、`BottomDock.tsx` & `EnvHudPopover.tsx`）：
  - 系泊间距与净空预留：卡片与 Dock 打开 `EnvHudPopover` 的 `gap` 分别设为 `34px` 与 `30px`（`1px` 香槟丝线以 `z-10` 悬停在大黄蜂双角尖外侧渐隐，绝不遮挡 `z-30` 面具或圣甲虫圆印），翻转判定 `openAbove = spaceBelow < estH + 38 && anchorRect.top > spaceBelow` 与列表高度 `maxListHeight` 均额外预留 `18px` 纹章净空，杜绝贴近视口顶/底边缘时大黄蜂双角或底托被裁切。
  - 零延迟四级无痕渐进景深虚化：仅在浮层弹出时于静止 `opacity: 1` 外层 `.env-hud-dock` 下挂载 4 层平级兄弟节点 `.env-hud-blur-s1..s4`（`4px → 10px → 18px → 28px` 透明镜头渐进模糊，入场滑入动画下放至 `.env-hud-enter` 避免父级 `opacity < 1` 触发 Blink Backdrop Root 延迟，空闲态严格 `0` 个 `backdrop-filter` 图层），同时 `.env-hud-surface` 与 `::after` 声明 `outline: 1px solid transparent; backface-visibility: hidden` 消除 3D 旋转斜边采样锯齿。
  - 向上弹出（`placement === 'top'`）使用 `bottom: window.innerHeight - anchorRect.top + gap`、`top: undefined` 定位（严禁依赖行内 `transform: translateY(-100%)`），同时 18K 金针系泊线反转为 `flex-col-reverse` 并自动在圣甲虫底托外侧优雅渐隐。
- **交互细节**：右侧 `<kbd>`（`opacity-100 group-hover/row:opacity-0`）与 `<ArrowUpRight>`（`opacity-0 group-hover/row:opacity-100`）常驻固定槽位严格互斥，绝不重叠；支持 `1`~`9` 键盘直达、一键复制 URL、点击后行闪现翡翠绿 `!bg-emerald-600` + `✓` 且**浮层保持打开**支持连续打开多个环境。

### 2.7 全局 Z-Index 层级表与嵌套 `Escape` 隔离

| Z-Index | 组件 / 层级 | 说明 |
| :--- | :--- | :--- |
| `z-0`（内含 `z-[1..5]`） | `DaylightCanvas` | 持久壁纸图层池、琥珀光刃、柔光遮罩、点阵层 |
| `z-10` | `<main>` 磁贴网格 | 独立滚动书签矩阵 |
| `z-20` | `AuthPage` / 拖拽占位槽 | 全屏登录视图 / 拖拽中槽位 |
| `z-30` | `TopDock` + 时钟 + 搜索栏外层 | 固定顶部导航与命令区 |
| `z-40` | `CalendarWidget` / `BottomDock` / `PrismSearchBar` / 激活磁贴 | 左上角日历、底部悬浮 Dock 栏、搜索框与当前展开 HUD 的磁贴 |
| `z-50` | Toast 通知 / 搜索下拉 / 顶栏用户菜单 | 轻反馈提示与顶栏下拉浮层 |
| `z-[70]` | `ModalShell` | `SettingsModal`、`ShortcutModal`、`QuickCaptureModal` 统一弹窗层 |
| `z-[105]` | `EnvHudPopover` | Portaled 多环境 HUD 浮层 |
| `z-[110]` | `@dnd-kit` `<DragOverlay>` | Portaled 拖拽跟随磁贴 |
| `z-[120]` | `ContextMenu` | 右键菜单（`useLayoutEffect` 实测高宽动态夹紧 + `max-h-[calc(100vh-24px)]`） |
| `z-[140]` | `AssetUpdateBanner` | 前端静态资源缓存滞后悬浮一键刷新胶囊（0 `backdrop-filter`、0 空闲无限动画） |
| `z-[150]` | `ConfirmDialog` | 全局最高层级二次确认弹窗 |

- **嵌套 `Escape` 键隔离**：`ConfirmDialog.tsx` 在捕获阶段（`capture: true`）拦截 `Escape` 并执行 `e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();`；`ModalShell.tsx` 监听顶部检查 `if (e.defaultPrevented) return;`，确保顶层确认弹窗存在时按 `Esc` 仅关闭确认框，绝不误关底层设置/编辑弹窗。

---

## 三、前端模块化代码组织（v1.2.6 解耦与按需分包终态）

为彻底消除巨石文件并最大化首屏加载与渲染性能，`packages/web/src/` 划分为清晰的职责模块，并对低频重组件（`SettingsModal`、`ShortcutModal`、`QuickCaptureModal`、`AuthPage`、`SetupWizardPage`、`LiquidPrismCanvas`）实施 `React.lazy` 按需分包 + 按钮悬停预取（0ms 打开延迟）：

- **网络与鉴权领域层**：
  - [`src/api/ktabHttpClient.ts`](../packages/web/src/api/ktabHttpClient.ts)：统一 `ktabFetchJson`、`ktabRequestJson`、`createAuthedPbClient`、`extractApiError` 与 `normalizeServerUrl`。
  - [`src/auth/`](../packages/web/src/auth/)：`sessionClient.ts`（首启探测/登录/会话刷新）、`passkeyClient.ts`（WebAuthn 注册与登录）、`totpClient.ts`（RFC 6238 TOTP 绑定/验证/关闭）、`adminUsersClient.ts`（管理员成员管理）、`agentTokenClient.ts`（本地 AI Agent 访问令牌签发与吊销）、`webdavClient.ts`（SQLite WebDAV 备份）、`updateClient.ts`（容器内免 `docker.sock` 在线热更新与回滚），由 `webauthnClient.ts` 提供向后兼容聚合出口。
- **Hooks 与动作拆分及自由网格渲染隔离**：
  - [`src/hooks/actions/`](../packages/web/src/hooks/actions/)：拆分为 `useBookmarkActions.ts`、`useFolderActions.ts`、`useGroupWallpaperActions.ts`、`useBackupActions.ts`，所有回调通过 `latestSnapshotRef` + `useCallback` 保持引用恒定且 4 个子 Hook 返回对象全部包裹 `useMemo`，在删改分组/Link/解散文件夹与 JSON 导入时同步清洗/重映射 `appearance.folders`、`appearance.gridPositions` 与 `appearance.dockBookmarkIds`（[`AppearanceTab.tsx`](../packages/web/src/components/settings/AppearanceTab.tsx) 材质滑块「恢复默认」亦仅局部重置 5 个滑块字段）。
  - [`src/App.tsx`](../packages/web/src/App.tsx) & [`src/utils/freeGrid.ts`](../packages/web/src/utils/freeGrid.ts) & [`src/components/SilkFolderFrame.tsx`](../packages/web/src/components/SilkFolderFrame.tsx)：拖拽期虚化引导网格抽离为独立 `React.memo` 背景层 `FreeGridGuideLayer`（不依赖 `freeDropTarget`，消除跨格移动每帧数百槽位 VDOM diff），文件夹成员列表拆分为 `baseFolderItemsMap` 与 `dragPreview` 双层 `useMemo` 隔离未受影响文件夹重渲染，`.silksong-surface` 仅在 `:hover` / `[data-tracking="true"]` 按需提升 `will-change: transform`。
  - [`src/hooks/useStaticAssetUpdatePrompt.ts`](../packages/web/src/hooks/useStaticAssetUpdatePrompt.ts) & [`src/utils/staticCacheRefresh.ts`](../packages/web/src/utils/staticCacheRefresh.ts)：零定时轮询开销的四重前端静态资源缓存滞后检测（首屏空闲 `/version.json` 编译版本对账、`visibilitychange` 60s 节流构建指纹复核、Vite `vite:preloadError` 懒加载分包失效防白屏拦截、Service Worker `waiting` 与跨标签页 `BroadcastChannel('ktab-asset-watch')` 热更通知），触发右上角 [`AssetUpdateBanner.tsx`](../packages/web/src/components/AssetUpdateBanner.tsx) 一键清空 `CacheStorage` + 更新 SW + 刷新 HTML 缓存。
  - [`src/hooks/useTimeoutRef.ts`](../packages/web/src/hooks/useTimeoutRef.ts) & [`useDismissibleLayer.ts`](../packages/web/src/hooks/useDismissibleLayer.ts)：统一管理带自动清理的定时器与仅在浮层打开时挂载的点击外部/`Escape` 关闭监听。
- **弹窗与表单子模块**：
  - [`src/components/auth/AuthCardLayout.tsx`](../packages/web/src/components/auth/AuthCardLayout.tsx)：`AuthPage` 与 `SetupWizardPage` 共享的光学卡片、服务端节点折叠面板与顶置状态横幅。
  - [`src/components/shortcut/`](../packages/web/src/components/shortcut/)：`ShortcutCatalogGrid.tsx`（116 款应用库网格）与 `ShortcutCustomForm.tsx`（自定义/多环境编辑表单）。
  - [`src/components/settings/UpdateTab.tsx`](../packages/web/src/components/settings/UpdateTab.tsx)：MoviePilot V3 风格在线热更新与回滚设置面板（支持 `GITHUB_PROXY` 加速、`GITHUB_TOKEN`、发布通道切换、`bootId` 进程轮换等待与自动清缓存刷新，所有升级/回滚均经 `ConfirmDialog.tsx` 二次确认）。
  - [`src/components/settings/AccountTab.tsx`](../packages/web/src/components/settings/AccountTab.tsx) & [`src/components/settings/account/`](../packages/web/src/components/settings/account/)：`AccountTab` 采用 `shrink-0` 顶部固定当前账号信息栏（含「立即同步」与「退出登录」，不随下方长列表滚出视口）+ `flex-1 min-h-0 overflow-y-auto` 独立滚动体布局，承载 `PasskeySection.tsx`、`TotpSection.tsx`（配合 [`src/utils/qrCodeSvg.ts`](../packages/web/src/utils/qrCodeSvg.ts) 零依赖生成真实 ISO/IEC 18004 标准矢量二维码）、`AgentTokenSection.tsx`（一次性明文 `ktab_pat_...` 生成、一键复制 Skill 环境变量与 `ConfirmDialog` 二次确认吊销）与 `AdminUsersSection.tsx`。

### 复用规则（新增代码必须遵守）
1. **新增弹窗**：统一包裹 `src/components/ui/ModalShell.tsx` 的 `header`/`footer` 固定插槽，禁止手写重复遮罩或在外层直接写 `overflow-y-auto`。
2. **新增下拉/气泡关闭逻辑**：复用 `src/hooks/useDismissibleLayer.ts`（`open === false` 时 0 全局监听）。
3. **新增 6 位数字验证码或互斥分段器**：分别复用 `src/components/ui/OtpCodeInput.tsx` 与 `SegmentedControl.tsx`。
4. **URL 格式化、Base64 编解码、私网判断、HTML 解析、首字徽章**：统一从 `@ktab/shared` 导入，服务端请求统一走 `src/api/ktabHttpClient.ts`，禁止重复造轮子。
5. **所有异步定时器**：统一使用 `src/hooks/useTimeoutRef.ts`（或在 `useEffect` cleanup 中显式 `clearTimeout`），严禁裸 `setTimeout`。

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
| 工作台空闲 DOM 节点总数 | `740` 节点 | **`260 ~ 565` 节点（v1.2.6 实测初始工作台 260 节点）** | **`<= 620` 节点** |
| 空装饰 `<div>` 数量 | `213` 个 | **`38` 个（-82.2%）** | **`<= 60` 个（每卡 `<= 1`）** |
| 高频 12 次切分组（含壁纸）P95 帧耗时 | `183.3ms`（4 次 Long Task） | **`16.8ms`（0 次 Long Task）** | **`<= 20ms`（0 次 >33ms 掉帧）** |
| 6 行多环境 HUD 快速扫滑最大帧耗时 | `549.9ms` | **`16.8ms`（-96.9%）** | **`<= 20ms`（0 React 重渲染）** |
| 控制台错误 / 页面未捕获异常 | `0` | **`0`** | **`=== 0`** |

> 延伸阅读：查看触发上述预算的历史故障根因，请查阅 [05 · 防踩坑与反模式红线库](./05-pitfalls-and-anti-patterns.md)；查看选型背景，请查阅 [06 · 架构与交互决策记录 (ADR)](./06-adr-decisions.md)。
