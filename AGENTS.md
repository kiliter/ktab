# AGENTS.md — `ktab` AI Agent 协作总纲与 `.wiki` 强制维护契约

> 本文档是所有参与 `ktab` 仓库开发、评审、重构与测试的 AI Agent（及人类协作者）的**最高工程执行规范**。所有代码修改、产品方案讨论与文档产出均须严格遵循本文档及 [`.wiki/` 工程知识库](./.wiki/README.md)。

---

## 一、前置必读协议（Pre-Flight）

**任何 Agent 在修改代码、调整样式、新增接口或设计新功能之前，必须完成以下前置阅读，严禁凭直觉盲改：**

1. **必读总导航**：首先阅读 [`.wiki/README.md`](./.wiki/README.md)，确认当前仓库最新架构与真实文件位置。
2. **按改动领域必读对应章节**：
   - 修改共享契约、本地存储、离线同步、图标解析 → 必读 [`.wiki/01-architecture-and-sync.md`](./.wiki/01-architecture-and-sync.md)
   - 修改前端组件、CSS 样式、动效、拖拽或交互 → 必读 [`.wiki/02-ui-ux-and-performance.md`](./.wiki/02-ui-ux-and-performance.md)（**尤其关注量化性能预算**）
   - 修改 PocketBase 迁移/Hooks、Passkey/TOTP 鉴权、CF Worker 或部署 → 必读 [`.wiki/03-server-auth-and-deploy.md`](./.wiki/03-server-auth-and-deploy.md)
   - 修改 Chrome MV3 扩展、`newtab` 宿主、Popup 或 `postMessage` 桥接 → 必读 [`.wiki/04-extension-and-bridge.md`](./.wiki/04-extension-and-bridge.md)
3. **强制避坑扫描（所有改动通用）**：动手前必须扫一遍 [`.wiki/05-pitfalls-and-anti-patterns.md`](./.wiki/05-pitfalls-and-anti-patterns.md)，避免踩中已被用户否决的反模式或已修复的历史工程/性能回归。
4. **查阅架构背景**：若怀疑某个设计为何如此（例如为何不用 Caddy、为何不用卡片内斜切），先查 [`.wiki/06-adr-decisions.md`](./.wiki/06-adr-decisions.md)，切勿擅自推翻已锁定决策。

---

## 二、全局 10 条铁律速查

> 违反以下任意一条将直接导致代码评审打回或 QA 验收失败：

| # | 铁律主题 | 强制要求与绝对禁区 |
| :-: | :--- | :--- |
| **1** | **本地开发端口** | `packages/web` 开发与预览端口强制固定为 **`5178`**（见 [`packages/web/vite.config.ts`](./packages/web/vite.config.ts)），**严禁使用 `5173`**（已被宿主机其他服务占用）。 |
| **2** | **晶透琉璃与香槟烫金融合质感** | 坚守高透光学琉璃玻璃基底（随 `--glass-blur`/`--glass-opacity` 可调，壁纸柔和透出）+ 四角 `1px` 直折角细金线（`┌ ┐ └ ┘`）+ 边缘渐隐菱形暗纹 + 低饱和哑光香槟古铜金（`#8E7347 ~ #DDCCB0`）描边胶囊（暗壁纸自适应熏黑琉璃细金线）；**严禁发黄米色卡底、厚重乳白雾面、土豪亮黄/厚重黑金块/赛博橙/AI 紫粉渐变，严禁篡改原版官方图标色彩**。 |
| **3** | **单容器 PocketBase + Lucky** | 服务端采用单容器 PocketBase（监听 `127.0.0.1:8090`），TLS 与反代由宿主机既有 **Lucky** 承接；**严禁内置 Caddy 容器**。 |
| **4** | **Passkey + TOTP 认证体系** | 仅允许标准 WebAuthn Passkey + RFC 6238 6 位 TOTP；Passkey 注册必须**省略 `authenticatorAttachment`**、UI **零手动平台下拉框**，以原生兼容 Bitwarden 浏览器扩展与系统生物识别并通过 AAGUID 自动识别设备名；**严禁引入 Email OTP**。 |
| **5** | **多环境 HUD 垂直列表** | 多环境项目仅使用 Portaled 垂直列表 [`EnvHudPopover.tsx`](./packages/web/src/components/EnvHudPopover.tsx)（纯 CSS `group/row`、底行通过 `bottom` 定位向上翻转、点击启动后保持常驻以便连续点击）；**严禁卡片内斜切/坍缩分割，严禁在磁贴上叠加四角 `Layers` 徽章、灰点或底部指示圆点**。 |
| **6** | **Local-First 数据铁律** | 客户端统一使用 `generatePbId()` 生成 15 位 `[a-z0-9]{15}` ID、使用 `midpointOrder()` 做 Fractional Indexing 分数排序、以条目级 `updated_at_ms` LWW + `deleted_at_ms` Tombstone（未删传 `0` 禁传 `null`）解决并发冲突、持久化落盘前必须通过 `dbHydrated` 门控防止覆盖 IndexedDB。 |
| **7** | **渲染性能红线** | 工作台空闲态必须保持 **`0` 个运行中无限 CSS 动画**、卡片区 **`0` 个常态 `filter: blur()` / `drop-shadow()` / `preserve-3d`**；`<main class="ktab-scroll">` **严禁加 `contain: layout`**（会破坏 `position: fixed` 基准导致拖拽偏移 +245px）；`<DragOverlay>` **必须经 `createPortal(..., document.body)` 挂载**。 |
| **8** | **破坏性操作与弹窗头尾固定铁律** | 所有删除、清空、重置等破坏性操作统一走 [`ConfirmDialog.tsx`](./packages/web/src/components/ConfirmDialog.tsx)（层级 `z-[150]`，在 `capture` 捕获阶段拦截 `Escape` 避免误关下层弹窗），**严禁直接执行或使用原生 `window.confirm`**；所有可滚动弹窗必须使用 [`ModalShell.tsx`](./packages/web/src/components/ui/ModalShell.tsx) 的 `header`/`footer` 插槽或 `flex flex-col overflow-hidden` + `flex-1 min-h-0 overflow-y-auto` 布局，**严禁在外层面板直接写 `overflow-y-auto` 导致标题栏与保存/取消按钮滚出视口**。 |
| **9** | **历史快照只读保护** | 未经用户明确指令，**严禁修改** `demo/` 与 `demo-v1-snapshot/` 下的任何文件。 |
| **10** | **语言、类型与交付门禁** | 所有项目文档与注释默认使用**中文**（专业术语保留原语言）；全仓 TypeScript **严禁新增 `any`**；任何改动交付前必须通过 `pnpm test` 与 `pnpm build`（0 错误）。 |

---

## 三、`.wiki` 持续维护强制闭环（Post-Flight Wiki Maintenance）

> **核心原则：代码改动未同步更新 `.wiki/`，即视为任务未完成。** `.wiki/` 必须始终反映仓库当前真实代码状态与最新经验教训。

### 触发矩阵

| 改动场景 | 必须更新的文档 | 强制动作 |
| :--- | :--- | :--- |
| **新增/修改功能、重构模块、变更路径或接口** | 对应领域文档（`01` / `02` / `03` / `04`）+ [`07-iteration-log.md`](./.wiki/07-iteration-log.md) | 同步修正受影响架构图、文件树、接口签名与约束，并在 `07-iteration-log.md` 顶部追加本次迭代记录。 |
| **技术方案选型、架构调整或废弃旧方案** | [`06-adr-decisions.md`](./.wiki/06-adr-decisions.md) | 按递增编号追加新的 `ADR-0XX` 条目（含背景、最终决策、被否决方案与后果）。 |
| **修复 Bug、治理性能退化、或被用户纠正反模式** | [`05-pitfalls-and-anti-patterns.md`](./.wiki/05-pitfalls-and-anti-patterns.md) | **强制沉淀**：按「症状 → 根因 → 正确解法 → 禁止写法」追加至踩坑红线库；若属产品/UI 否决项则同步加入禁令清单。 |
| **新增/删除顶层目录、子包或 `.wiki` 章节** | [`.wiki/README.md`](./.wiki/README.md)（及必要时 [`README.md`](./README.md)） | 更新总导航、目录树与必读路由表，保证无断链、无幽灵文件路径。 |

---

## 四、标准记录模板（可直接复制）

### 4.1 迭代记录模板（追加至 `.wiki/07-iteration-log.md`）

```markdown
## vX.Y.Z — <简洁里程碑标题>（YYYY-MM-DD）

- **迭代目标**：<一句话概述本次背景与目标>
- **核心变更**：
  - `[shared/web/extension/server]` <变更点与涉及文件路径>
- **验证与实测结果**：
  - 单测与构建：`pnpm test`（X/X 通过）、`pnpm build`（0 错误）
  - 浏览器/接口验证：<关键指标或实测结论>
- **关联文档更新**：<同步更新的 `.wiki/0X-*.md` 或 ADR 编号>
```

### 4.2 踩坑红线模板（追加至 `.wiki/05-pitfalls-and-anti-patterns.md`）

```markdown
### N. <简明坑点标题>

- **现象 / 症状**：<真实复现现象与量化影响>
- **根本原因**：<底层机制、浏览器规范或框架行为剖析>
- **正确解法**：<最终验证通过的实现方案与文件路径>
- **绝对禁止**：<严禁再写出的反模式代码或配置>
```

### 4.3 架构决策模板（追加至 `.wiki/06-adr-decisions.md`）

```markdown
## ADR-0XX：<决策标题>

- **状态**：已采纳（YYYY-MM-DD）
- **背景与问题**：<触发该决策的真实约束或痛点>
- **最终决策**：<明确的架构/交互选择>
- **被否决的备选方案**：<曾考虑但放弃的方案及否决理由>
- **影响与约束**：<对后续开发、性能或运维带来的长期约束>
```

---

## 五、交付前 DoD（Definition of Done）自检清单

在宣布任务完成前，必须逐项勾选确认：

- [ ] 已对照 [`.wiki/05-pitfalls-and-anti-patterns.md`](./.wiki/05-pitfalls-and-anti-patterns.md) 确认未引入任何历史反模式或已修复 Bug 的回归；
- [ ] 全仓无新增 `any` 断言、无遗留调试日志或未清理的事件监听/定时器；
- [ ] 已为新增或改动的服务端 Hook、核心客户端逻辑及已修复坑点补齐对应单元测试（`packages/shared` / `packages/server/tests` / `packages/web/tests`），并执行 `pnpm --dir /Volumes/Extend/ktab test`（全仓 3 套单测全部通过）；
- [ ] 已执行 `pnpm --dir /Volumes/Extend/ktab run build`（`shared` / `web` / `extension` 全包 0 错误 0 警告）；
- [ ] 若改动服务端或脚本，已对 `packages/server/pb_hooks/*.js`、`pb_migrations/*.js`、`scripts/*.mjs` 执行 `node --check`，对 `packages/cf-worker` 执行 `tsc --noEmit`；
- [ ] **改接口必实测该接口、改 UI 必实点该交互**：交付前须真实跑通本次改动的功能本身（看实际响应与日志，不以 `build` 或 `/api/health` 替代），修报错时须顺手审完同一函数的完整调用链；
- [ ] 若涉及前端视觉、布局或交互，已在 `http://localhost:5178/` 实测确认 0 控制台错误且未突破 [`.wiki/02-ui-ux-and-performance.md`](./.wiki/02-ui-ux-and-performance.md) 性能预算；
- [ ] 已按「第三节触发矩阵」完成对应 `.wiki/` 文档更新，并确认所有相对链接与代码路径真实有效。
