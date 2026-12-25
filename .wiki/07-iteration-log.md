# 07 — 功能迭代与演进台账

> 本文档按时间倒序（最新迭代置顶）记录 `ktab` 的里程碑迭代、重构成果与关键验证指标。  
> **维护强制要求**：每次合并新功能、架构重构或显著优化后，必须按照 [`AGENTS.md`](../AGENTS.md) 第 4.1 节模板在本文件顶部追加新条目（位于「迭代记录规范」下方）。

---

## 新迭代记录规范

追加新版本条目时请包含：**版本号与日期**、**迭代目标**、**按包分类的核心变更（含真实文件路径）**、**构建/测试/浏览器实测结果**以及**同步更新的 `.wiki` 文档**。

---

## v1.3.2 — 数据与备份新增从 WebDAV 指定快照一键恢复及全链路恢复安全加固（2026-12-25）

- **迭代目标**：在「设置 → 数据与备份」中补齐从 WebDAV 远程目录浏览历史备份并选择任意快照一键恢复服务端全站 SQLite 数据库的能力，并完成 `pb_data/ota` 目录保护、进程内存代际 `instanceId` 轮换校验、前端 `pagehide` 防反写熔断及多标签页同步重载加固。
- **核心变更**：
  - `[server/webdav & hooks]` [`ktab_webdav.js`](../packages/server/pb_hooks/ktab_webdav.js)、[`ktab_lib.js`](../packages/server/pb_hooks/ktab_lib.js)、[`ktab_admin.js`](../packages/server/pb_hooks/ktab_admin.js) & [`main.pb.js`](../packages/server/pb_hooks/main.pb.js)：
    - 在 `main.pb.js` 注册 `onBackupCreate` / `onBackupRestore` 将 `"ota"` 加入 `e.exclude`，保护在线热更目录免受备份冗余打包与恢复抹除；在 `/api/ktab/system/status` 暴露内存级 `instanceId` 精确识别 `execve` 进程轮换；
    - 新增 `POST /api/ktab/admin/webdav/backups`（`PROPFIND Depth: 1` 多命名空间 XML 与 `<propstat>` 2xx 校验、400/415 无体回退、中文路径解码、按修改时间倒序返回，保留空 `remoteDir: ""` 根目录配置）；
    - 新增 `POST /api/ktab/admin/webdav/restore`（防路径遍历、互斥锁防并发、同分区临时下载 + `head -c 4` 魔数与 `unzip -l` 顶层 `data.db` 校验、自动留存并按 `keep_local_count` 轮转清理 `ktab-pre-restore-*.zip` 安全快照、调用 `$app.restoreBackup` 原地恢复重启）。
  - `[web/backup & sync]` [`webdavClient.ts`](../packages/web/src/auth/webdavClient.ts)、[`sessionClient.ts`](../packages/web/src/auth/sessionClient.ts)、[`localDb.ts`](../packages/web/src/db/localDb.ts)、[`syncEngine.ts`](../packages/web/src/sync/syncEngine.ts)、[`App.tsx`](../packages/web/src/App.tsx)、[`BackupTab.tsx`](../packages/web/src/components/settings/BackupTab.tsx) & [`WebdavRemoteRestoreSection.tsx`](../packages/web/src/components/settings/WebdavRemoteRestoreSection.tsx)：
    - 抽离 `WebdavRemoteRestoreSection` 独立恢复状态机组件，采用 `tone: 'danger'` 全站多用户覆盖高危二次确认框并标识非官方命名的「外部 ZIP」；
    - 严格比对服务端 `nextInstanceId !== baselineInstanceId` 确认真实进程重启后，通过 `freezeLocalPersistence()` 冻结 `pagehide`/防抖写入、清空本地 IndexedDB 业务表与 Outbox（保留会话）、经 `BroadcastChannel` 广播 `DB_RESTORED_RELOAD` 同步重载所有同源标签页，并在旧库凭据变更时给出重新登录引导。
  - `[test/release]` [`pbHarness.mjs`](../packages/server/tests/pbHarness.mjs)、[`ktab_webdav.test.mjs`](../packages/server/tests/ktab_webdav.test.mjs)、[`webdav-client.test.ts`](../packages/web/tests/webdav-client.test.ts)、[`package.json`](../package.json)、[`Dockerfile`](../Dockerfile) & [`manifest.json`](../packages/extension/public/manifest.json)：补齐 `ota` 排除、顶层 `data.db` 校验、空 `remoteDir`、快照轮转与 `instanceId` 探测单测，全链路版本号升级至 `1.3.2`。
- **验证与实测结果**：
  - 单测与构建：`pnpm test`（全仓 **103/103** 通过：`shared` 44 + `server` 34 + `web` 25）、`pnpm run build`（`shared` / `extension` / `web` 全包 0 错误 0 警告）、`pack-ota-release.mjs` SHA-256 归档预检与 `@ktab/cf-worker` `tsc --noEmit` 全部通过；
  - 浏览器/接口验证：Goja 沙箱实测 `PROPFIND 207` 多命名空间列表解析、嵌套 `pb_data/data.db` 拦截、`onBackupRestore` `ota` 排除与恢复快照轮转；本地 `http://localhost:5178/` 页面与设置「数据与备份」构建产物加载 0 控制台错误。
- **关联文档更新**：[`03-server-auth-and-deploy.md`](./03-server-auth-and-deploy.md)、[`05-pitfalls-and-anti-patterns.md`](./05-pitfalls-and-anti-patterns.md)（`PIT-46`）、[`07-iteration-log.md`](./07-iteration-log.md)。

---

## v1.3.1 — 《丝之歌》实机级哥特镂空骨雕文件夹重绘、多环境大黄蜂巴洛克顶冠与圣甲虫底托、零延迟四级渐进景深虚化及日历无抖动 3D 倾斜（2026-12-25）

- **迭代目标**：按《空洞骑士：丝之歌》实机原画 1:1 重塑平铺文件夹的变粗细镂空骨雕与亮/暗双色系立体香槟骨瓷材质；为多环境弹出框（`EnvHudPopover`）精雕大黄蜂面具巴洛克卷草顶冠与圣甲虫羽叶底托、配备零延迟无痕四级渐进景深虚化并根治边缘悬停抽搐抖动；同时为左上角日历（`CalendarWidget`）接入同款零抖动 120fps `rAF` 3D 倾斜与对角扫光。
- **核心变更**：
  - `[web/silksong-folder]` [`SilkFolderFrame.tsx`](../packages/web/src/components/SilkFolderFrame.tsx)、[`CreateFolderModal.tsx`](../packages/web/src/components/CreateFolderModal.tsx) & [`index.css`](../packages/web/src/index.css)：
    - 废弃旧版等宽细线闭合几何框，在 `viewBox="0 0 ${w} ${h}"` 1:1 真实像素坐标系下采用变粗细三次贝塞尔实体笔锋 + `fillRule="evenodd"` 高通透镂空骨眼重绘（左上 44px 哥特弯肩主骨棘、右下双波次交缠双纺锤荆棘蔓卷、左下 100% 悬空呼吸留白、左右腰际双翼镂空指针徽 `◄` `►`、多行大黄蜂新月双角丝环顶章与单行 `◄ TITLE ►` 对称侧针夹持、内部悬停同步抬升锁定的斜对角骨爪框及净空隐形缩放手柄）；
    - 亮壁纸升级为 18K 哑光香槟古铜金三色阶立体渐变（`#BE9B5E → #9A7840 → #7D5F2D`）+ 珠光暖白浮雕托底微边与无界径向羽化晶纱（彻底清除死黑墨块）；暗壁纸升级为月光象牙香槟骨瓷三色阶渐变（`#FDF6E7 → #E5CFA3 → #C4A66E`）+ 暖曜石无界羽化底纱。
  - `[web/env-hud & calendar-3d]` [`EnvHudPopover.tsx`](../packages/web/src/components/EnvHudPopover.tsx)、[`CalendarWidget.tsx`](../packages/web/src/components/CalendarWidget.tsx)、[`ShortcutCard.tsx`](../packages/web/src/components/ShortcutCard.tsx)、[`BottomDock.tsx`](../packages/web/src/components/BottomDock.tsx)、[`App.tsx`](../packages/web/src/App.tsx) & [`index.css`](../packages/web/src/index.css)：
    - 在 `.env-hud-surface` 上下边缘新增 1:1 矢量微雕 `EnvSilksongCrownSvg`（大黄蜂面具双角头雕 + 左右镜像巴洛克卷草涡卷）与 `EnvSilksongPedestalSvg`（纵向对半微刻圣甲虫圆印 + `S`/`Ƨ` 双旋涡卷与上翘莨菪羽叶翼），采用纯几何矢量抗锯齿填充（`shapeRendering="geometricPrecision"`）与 `outline: 1px solid transparent` 消除 3D 透视旋转锯齿，拉宽 `34px`/`30px` 系泊间距并将 `1px` 金丝下沉至 `z-10` 悬停于双角尖外侧渐隐，零遮挡面具；
    - 新增按需挂载的 4 层平级渐进镜头景深虚化 `.env-hud-blur-s1..s4`（`4px → 10px → 18px → 28px`，`background: transparent` + 正交二维遮罩覆盖花冠全宽，零边界痕迹；外层 `.env-hud-dock` 保持 `0ms` `opacity: 1`，消除父级透明度引发的 `110ms` 模糊延迟）；
    - 将 `EnvHudPopover` 与 `CalendarWidget` 统一升级为外层物理静止命中区（`.env-hud-dock` / `.calendar-hit-zone`）接管事件与 CSS `:hover`、内层 `rAF` 驱动 3D 倾斜与 24K 流光扫光的双层防抖架构，彻底根治边缘 `1~5px` 悬停振荡。
  - `[test/release]` [`ui-regression-guards.test.mjs`](../packages/web/tests/ui-regression-guards.test.mjs)、[`package.json`](../package.json)、[`Dockerfile`](../Dockerfile) & [`manifest.json`](../packages/extension/public/manifest.json)：新增香槟骨瓷防死黑回退、大黄蜂顶冠/圣甲虫底托、零延迟四级渐进模糊、双层静止防抖与日历 3D 倾斜回归守卫，全链路版本号升级至 `1.3.1`。
- **验证与实测结果**：
  - 单测与构建：`pnpm test`（全仓 **99/99** 通过：`shared` 44 + `server` 31 + `web` 24）、`pnpm run build`（`shared` / `extension` / `web` 全包 0 错误 0 警告）、`pack-ota-release.mjs` SHA-256 归档预检通过。
- **关联文档更新**：[`02-ui-ux-and-performance.md`](./02-ui-ux-and-performance.md)、[`05-pitfalls-and-anti-patterns.md`](./05-pitfalls-and-anti-patterns.md)（`PIT-44`、`PIT-45`）、[`07-iteration-log.md`](./07-iteration-log.md)。

---

## v1.3.0（正式发版）— 丝之歌平铺文件夹与自由网格、Agent 编排接口、高清图标管线及跨分支深度融合加固（2026-12-24）

> 本次 `v1.3.0` 正式发版（自上一正式标签 `v1.2.11` 起）完整汇合以下三大阶段成果，版本号统一发布为 `1.3.0`（`tag: v1.3.0`）：

### v1.3.0 · 阶段三（终局集成加固）— 跨分支深度融合加固：自由网格/Agent API 全链路孤儿清洗、Passkey COSE 真实密码学验签、无损 SVG 跨端同步与拖拽零 Diff 性能优化（2026-12-24）

- **迭代目标**：对 `main`（《丝之歌》平铺文件夹与自由坐标网格）与 `feat/agent-api`（Agent 令牌编排接口与全链路高清图标管线）合并后的全仓代码开展跨模块深度体检与加固，彻底打通双边数据结构兼容性，补齐 Goja 纯 `BigInt` WebAuthn 公钥真实验签与防 DNS Rebinding 安全防线，根治无损 SVG 跨端同步裂图并进一步压降自由网格拖拽期的 React VDOM 开销。
- **核心变更**：
  - `[web/grid & perf]` 更新 [`App.tsx`](../packages/web/src/App.tsx)、[`freeGrid.ts`](../packages/web/src/utils/freeGrid.ts)、[`SilkFolderFrame.tsx`](../packages/web/src/components/SilkFolderFrame.tsx)、[`AppearanceTab.tsx`](../packages/web/src/components/settings/AppearanceTab.tsx)、[`useWorkspaceActions.ts`](../packages/web/src/hooks/useWorkspaceActions.ts)、[`useBookmarkActions.ts`](../packages/web/src/hooks/actions/useBookmarkActions.ts)、[`useFolderActions.ts`](../packages/web/src/hooks/actions/useFolderActions.ts)、[`useGroupWallpaperActions.ts`](../packages/web/src/hooks/actions/useGroupWallpaperActions.ts)、[`useBackupActions.ts`](../packages/web/src/hooks/actions/useBackupActions.ts)、[`passkeyPopupBridge.ts`](../packages/web/src/auth/passkeyPopupBridge.ts)、[`PasskeyPopupWindow.tsx`](../packages/web/src/components/auth/PasskeyPopupWindow.tsx) 与 [`index.css`](../packages/web/src/index.css)：
    - 修复 `AppearanceTab` 材质滑块「恢复默认」全量覆盖 `DEFAULT_APPEARANCE` 误清空文件夹/自由坐标/Dock 的问题；在删改 Link、跨组移动、删分组、解散文件夹与 JSON 备份导入全链路清洗并重映射 `appearance.folders`、`gridPositions` 与 `dockBookmarkIds`；支持点击文件夹空槽新建 Link 后自动归入该文件夹；
    - `freeGrid.ts` 新增 `priorityAnchorId` 锁定正在缩放的文件夹锚点并顺延冲突邻居、支持无桌面源坐标项从文件夹拖出顺延落位与动态安全行上限；抽离 `FreeGridGuideLayer` `React.memo` 零 `freeDropTarget` 依赖背景层、拆分 `baseFolderItemsMap` 与 `dragPreview` 双层 `useMemo`、4 个 Action 子 Hook 返回值全量 `useMemo` 化，`.silksong-surface` 改为按需挂载 `will-change: transform`，并统一全站残留 `Link / 分组 / 文件夹` 术语与多层 `Escape` 冒泡隔离。
  - `[shared/sync/icons/extension/cf-worker]` 更新 [`encoding.ts`](../packages/shared/src/encoding.ts)、[`sync-merge.ts`](../packages/shared/src/sync-merge.ts)、[`url.ts`](../packages/shared/src/url.ts)、[`bridge.ts`](../packages/shared/src/bridge.ts)、[`syncEngine.ts`](../packages/web/src/sync/syncEngine.ts)、[`iconResolver.ts`](../packages/web/src/icons/iconResolver.ts)、[`BookmarkIcon.tsx`](../packages/web/src/components/BookmarkIcon.tsx)、[`image.ts`](../packages/extension/src/image.ts)、[`pocketbase.ts`](../packages/extension/src/pocketbase.ts)、[`popup.ts`](../packages/extension/src/popup/popup.ts)、[`popup.html`](../packages/extension/public/popup.html)、[`messages.ts`](../packages/extension/src/messages.ts) 与 [`cf-worker/src/index.ts`](../packages/cf-worker/src/index.ts)：
    - 新增兼容非 `;base64` SVG（`<= 256KB`）的 `dataUrlToBlob` 与 `mimeToIconFilename`，根治无损 SVG 上传为 `.webp` 触发 `nosniff` 跨端裂图；`BookmarkIcon` 增加 `onError` 自动回退首字徽章，L3 无真实图标时直接回退 L4；
    - 新增 `mergeAppearanceOnConflict` 与 `sanitizeAppearanceReferences` 实现 `user_settings` 并发冲突下文件夹/自由坐标字段级 LWW 合并与孤儿清理；在 `@ktab/shared` 统一 `inferEnvTone`；扩展 `image.ts` 升级 `ReadableStream` 流式限流、`3400ms` 探测截止预算与 Popup `1500ms` `Promise.race` 防秒点丢图。
  - `[server/security & agent-compat]` 更新 [`ktab_agent.js`](../packages/server/pb_hooks/ktab_agent.js)、[`ktab_lib.js`](../packages/server/pb_hooks/ktab_lib.js)、[`ktab_passkey.js`](../packages/server/pb_hooks/ktab_passkey.js)、[`ktab_meta.js`](../packages/server/pb_hooks/ktab_meta.js)、[`ktab_webdav.js`](../packages/server/pb_hooks/ktab_webdav.js) 与 [`main.pb.js`](../packages/server/pb_hooks/main.pb.js)：
    - `ktab_agent.js` 落盘自动清洗 `appearance.folders` 与 `gridPositions`、校验底部 Dock `<= 16` 项上限、`GET /api/ktab/agent/workspace` 暴露只读 `folders` 与 `bookmark.folderId`，并优化 Lucky 回环反代下的限流分桶；
    - 基于 Goja 纯 `BigInt` 实现标准 COSE 公钥（ES256 P-256 `alg: -7` 与 RS256 `alg: -257`）真实密码学验签与首个 CBOR 值精确切片，移除公开登录 `options` 中的内部 `userId`；新增 `$apis.bodyLimit`（`64KB` / `2MB`）、`ktab_meta.js` `1024B` SVG 嗅探 + `curl --proto` + 容器 `getent ahosts` 防 DNS Rebinding 及 `ktab_webdav.js` 备份互斥锁。
  - `[test]` 更新 [`packages/shared/src/*.test.ts`](../packages/shared/src/)、[`packages/server/tests/*.test.mjs`](../packages/server/tests/)、[`web-optimizations.test.ts`](../packages/web/tests/web-optimizations.test.ts) 与 [`ui-regression-guards.test.mjs`](../packages/web/tests/ui-regression-guards.test.mjs)。
- **验证与实测结果**：
  - 单测与构建：`pnpm test`（全仓 **99/99** 通过：`shared` 44 + `server` 31 + `web` 24）、`pnpm run build`（`shared` / `extension` / `web` 全包 0 错误 0 警告）、`@ktab/cf-worker` `tsc --noEmit` 0 错误、全部服务端 Hooks/迁移/脚本通过 `node --check`。
- **关联文档更新**：[`01-architecture-and-sync.md`](./01-architecture-and-sync.md)、[`02-ui-ux-and-performance.md`](./02-ui-ux-and-performance.md)、[`03-server-auth-and-deploy.md`](./03-server-auth-and-deploy.md)、[`04-extension-and-bridge.md`](./04-extension-and-bridge.md)、[`05-pitfalls-and-anti-patterns.md`](./05-pitfalls-and-anti-patterns.md)（`PIT-41`、`PIT-42`、`PIT-43`）、[`07-iteration-log.md`](./07-iteration-log.md)。

---

### v1.3.0 · 阶段二（Agent 编排与高清图标）— 本地 AI Agent 访问令牌与声明式编排接口、`ktab-agent` Skill 及全链路高清图标抓取修复（2026-12-24）

- **迭代目标**：① 在不引入独立 CLI 的前提下，为 `ktab` 新增面向本地 AI Agent 的一次性访问令牌管理（设置 → 账号与安全，顶部账号信息卡固定不随列表滚动）、纯 Token 鉴权的 `GET /api/ktab/agent/workspace` 与多层防数据损毁 `POST /api/ktab/agent/apply` 声明式幂等接口，以及配套纯 `curl` 调用的 `ktab-agent` `SKILL.md`；② 根治「快捷收藏」已开标签页列表漏抓 `linux.do`（Discourse `data:image`）与 HTTP 内网 SPA 图标的问题，并将全链路图标抓取升级为 `SVG` / `180×180` `apple-touch-icon` / `512×512` `manifest.webmanifest` 高清原图择优 + `<= 256px` Retina WebP 输出，彻底消除磁贴与底部 Dock 图标模糊。
- **核心变更**：
  - `[server/agent-api]` 新建 [`1700000004_agent_tokens.js`](../packages/server/pb_migrations/1700000004_agent_tokens.js)、[`ktab_agent.js`](../packages/server/pb_hooks/ktab_agent.js) 与 [`ktab_brand_catalog.js`](../packages/server/pb_hooks/ktab_brand_catalog.js)，更新 [`ktab_lib.js`](../packages/server/pb_hooks/ktab_lib.js) 与 [`main.pb.js`](../packages/server/pb_hooks/main.pb.js)：
    - 新增 `agent_tokens` 表（全规则 `null` 封闭通用 Collection API，仅落盘 `hidden: true` 的 SHA-256 哈希），提供登录态下的 `GET/POST/DELETE /api/ktab/auth/agent-tokens`（签发一次性 `ktab_pat_<40位随机串>`、支持有效期与跨用户隔离吊销）及 IP 失败限流；
    - 新增 `GET /api/ktab/agent/workspace`（返回当前账号分组、节点、多环境、底部 Dock 固定列表及 116 款 `brandIcons`，支持 `?icons=none`）与 `POST /api/ktab/agent/apply`（默认 `mode: "merge"` 增量幂等合并、服务端 116 款内置品牌图标自动词边界匹配与 L4 首字徽章兜底、`renameTo` 幂等改名、Tombstone 软删除同步、`dryRun: true` 零写入预演、跨用户 ID `403` 拦截、非空分组 `409` 保护、最后活跃分组保护及 `mode: "sync"` 大规模隐式删除 `409 MASS_DELETE_CIRCUIT_BREAKER` 熔断器）。
  - `[web/account-ui & sync]` 新建 [`agentTokenClient.ts`](../packages/web/src/auth/agentTokenClient.ts) 与 [`AgentTokenSection.tsx`](../packages/web/src/components/settings/account/AgentTokenSection.tsx)，更新 [`webauthnClient.ts`](../packages/web/src/auth/webauthnClient.ts)、[`AccountTab.tsx`](../packages/web/src/components/settings/AccountTab.tsx)、[`SettingsModal.tsx`](../packages/web/src/components/SettingsModal.tsx)、[`syncEngine.ts`](../packages/web/src/sync/syncEngine.ts) 与 [`App.tsx`](../packages/web/src/App.tsx)：
    - 在「设置 → 账号与安全」新增 AI Agent 访问令牌面板（支持备注名、有效期、一次性明文展示、一键复制明文与一键复制 Skill 环境变量、`ConfirmDialog` 二次确认吊销），并将顶部当前账号概览卡片升级为 `shrink-0` 固定头栏（下方安全面板独立滚动不遮挡不滚出）；
    - 为 `syncEngine.ts` 冲洗 `user_settings` Outbox 增加 `remoteTs > item.updatedAtMs` LWW 新旧守卫，防止旧离线缓存回盖服务端由 Agent API 新写入的 `dockBookmarkIds`。
  - `[shared/extension/web/server/cf-worker · 高清图标管线]` 更新 [`html-meta.ts`](../packages/shared/src/html-meta.ts)、[`bridge.ts`](../packages/shared/src/bridge.ts)、[`manifest.json`](../packages/extension/public/manifest.json)、[`image.ts`](../packages/extension/src/image.ts)、[`background.ts`](../packages/extension/src/background.ts)、[`popup.ts`](../packages/extension/src/popup/popup.ts)、[`messages.ts`](../packages/extension/src/messages.ts)、[`newtab.ts`](../packages/extension/src/newtab/newtab.ts)、[`extensionBridge.ts`](../packages/web/src/bridge/extensionBridge.ts)、[`iconResolver.ts`](../packages/web/src/icons/iconResolver.ts)、[`QuickCaptureModal.tsx`](../packages/web/src/components/QuickCaptureModal.tsx)、[`ktab_lib.js`](../packages/server/pb_hooks/ktab_lib.js)、[`ktab_meta.js`](../packages/server/pb_hooks/ktab_meta.js) 与 [`cf-worker/src/index.ts`](../packages/cf-worker/src/index.ts)：
    - 兼容 Discourse `data:image/png;base64,...` 与内联 SVG `data:image/svg+xml,...`，在扩展 SW 内将已开标签页图标统一预转为 `data:image/...` DataURL（消除 HTTPS Mixed Content 与 Cloudflare 403 外链拦截），并通过哨兵域名剔除 Chrome `/_favicon/` 未命中时的默认灰地球 PNG + 自动回退 SPA 根路径 `${origin}/`；
    - 激活扩展 `host_permissions` 实现双速高清升级：保存节点时只要标签栏图标实测 `< 128px`，自动探测 `<head>` 与 `manifest.webmanifest` 中的彩色 `SVG`（无损保留不栅格化）、`512×512` / `192×192` PWA 图标与 `180×180` `apple-touch-icon`（降权纯黑单色 `mask-icon` 与 `monochrome`，拦截 SPA `200 OK` HTML 伪装页），将位图 WebP 压缩上限由 `128px @ 0.85` 提升至 `256px @ 0.92`，并同步移除扩展 [`popup.html`](../packages/extension/public/popup.html) 中冗余的手动环境色系下拉框（改为按环境名自动推断）。
  - `[skill]` 新建 [`skills/ktab-agent/SKILL.md`](../skills/ktab-agent/SKILL.md)（同步更新 [`.dockerignore`](../.dockerignore)）并安装至本机 `~/.gemini/config/skills/ktab-agent/SKILL.md`：固化纯 `curl` 的 `读取 → dryRun 预演 → merge 提交 → 回读校验` 标准流程与防误删红线。
  - `[test]` 新建 [`ktab_agent.test.mjs`](../packages/server/tests/ktab_agent.test.mjs)、[`ktab_meta.test.mjs`](../packages/server/tests/ktab_meta.test.mjs) 与 [`agent-token-client.test.ts`](../packages/web/tests/agent-token-client.test.ts)，增强 [`net-and-meta.test.ts`](../packages/shared/src/net-and-meta.test.ts)、[`web-optimizations.test.ts`](../packages/web/tests/web-optimizations.test.ts)、[`pbHarness.mjs`](../packages/server/tests/pbHarness.mjs) 及 [`ui-regression-guards.test.mjs`](../packages/web/tests/ui-regression-guards.test.mjs)。
- **验证与实测结果**：
  - 单测与构建：`pnpm test`（全仓 **86/86** 通过：`shared` 39 + `server` 26 + `web` 21）、`pnpm run build`（`shared` / `web` / `extension` + `ktab-extension.zip` 0 错误）、`@ktab/cf-worker` `tsc --noEmit` 0 错误、全部服务端迁移与 Hooks 通过 `node --check`。
  - 真实 PocketBase v0.25.9 容器 `curl` + 浏览器 `5178` 端到端实测：验证原始 `agent_tokens` 集合 `403` 封闭、一次性 `ktab_pat_` 令牌签发与吊销后即时 `401`、`GET/POST /api/ktab/agent/{workspace,apply}` 双用户隔离（跨用户 ID `403`）、二次提交 `changed: false` 严格幂等、大规模同步熔断 `409`、浏览器「账号与安全」顶部账号卡片滚动位移 `0px`、「快捷收藏」弹窗列表图标渲染与高清抓取管线（`0` ConsoleError）。
- **关联文档更新**：[`.wiki/README.md`](./README.md)、[`01-architecture-and-sync.md`](./01-architecture-and-sync.md)、[`02-ui-ux-and-performance.md`](./02-ui-ux-and-performance.md)、[`03-server-auth-and-deploy.md`](./03-server-auth-and-deploy.md)、[`04-extension-and-bridge.md`](./04-extension-and-bridge.md)、[`05-pitfalls-and-anti-patterns.md`](./05-pitfalls-and-anti-patterns.md)（`PIT-39`、`PIT-40`）、[`06-adr-decisions.md`](./06-adr-decisions.md)（`ADR-013`）、[`07-iteration-log.md`](./07-iteration-log.md)。

---

### v1.3.0 · 阶段一（丝之歌文件夹与自由网格）—《丝之歌》虹彩流体动态缩放平铺文件夹（支持双向拖入拖出与跨容器实时预占）、磁贴微刻纺锤星芒角升级及全站术语统一（2026-12-24）

- **迭代目标**：引入非传统矩形的桌面平铺式文件夹，融合《空洞骑士：丝之歌》织者骨针花冠与高对比度棱镜虹彩流体特效（默认 `4×4`，支持右下角拖拉动态改变行列尺寸、`@dnd-kit` 桌面混排拖动与双向拖入/拖出实时预占槽），升级全站 `.hud-corners` 为贴合圆角的「微刻纺锤星芒角」，统一单张 Link 与文件夹的半透虚化拖拽视觉，并将全项目 UI 术语统一为 **Link / 分组 / 文件夹**。
- **核心变更**：
  - `[shared]` [`packages/shared/src/schema.ts`](../packages/shared/src/schema.ts)：新增 `FolderAccentStyle`、`WorkspaceFolder`、`GridPosition` 类型并在 `AppearanceConfig` 扩展 `folders?: WorkspaceFolder[]` 与 `gridPositions?: Record<string, GridPosition>`（随 `user_settings` 自动本地持久化、BroadcastChannel 与 PocketBase 多端云同步，零数据库迁移）。
  - `[web/extension]` 新建 [`freeGrid.ts`](../packages/web/src/utils/freeGrid.ts)、[`useFolderActions.ts`](../packages/web/src/hooks/actions/useFolderActions.ts)、[`SilkFolderFrame.tsx`](../packages/web/src/components/SilkFolderFrame.tsx) 与按需懒加载弹窗 [`CreateFolderModal.tsx`](../packages/web/src/components/CreateFolderModal.tsx)，更新 [`types.ts`](../packages/web/src/types.ts)、[`useWorkspaceActions.ts`](../packages/web/src/hooks/useWorkspaceActions.ts)、[`ShortcutCard.tsx`](../packages/web/src/components/ShortcutCard.tsx)、[`App.tsx`](../packages/web/src/App.tsx)、[`ContextMenu.tsx`](../packages/web/src/components/ContextMenu.tsx)、[`ShortcutModal.tsx`](../packages/web/src/components/ShortcutModal.tsx)、[`TopDock.tsx`](../packages/web/src/components/TopDock.tsx)、[`BottomDock.tsx`](../packages/web/src/components/BottomDock.tsx) 与 [`index.css`](../packages/web/src/index.css)：
    - 全站 `.hud-corners` 升级为纯 GPU Data-URI SVG 微刻同心弧丝 + 尖菱星芒，`.tech-tile::after` 悬停流光同步融入棱镜香槟虹彩；
    - 桌面主网格升级为**真·自由摆放坐标网格**（`resolveFreeGridLayout` + `computeFreeGridDropUpdate`）：每个 Link 与文件夹严格锚定在独立 `(col, row)` 坐标，固定等高轨道（`92px`/紧凑 `82px`）杜绝高容器撑歪相邻列，支持留白摆爱心等任意图案且永不自动吸紧重排；空闲态 0 额外空槽 DOM，拖拽期通过 `onDragMove` O(1) 计算目标坐标并呈现 1:1 虚化落点引导槽与金色虚线预占框，支持空位直落、单格互换、多格智能避让、右键「整理对齐当前桌面」，以及**拖拽期鼠标滚轮/触控板滚动**（`<DragOverlay>` `pointer-events: none` 穿透 + `window` `wheel` 优先滚动指针下可滚动文件夹或主工作台并在触底时按需扩充画布行 + 同帧重算落点）；
    - `SilkFolderFrame` 使用 `ResizeObserver` 1:1 动态重绘异形织者轮廓、顶冠骨针与四角尖翼，严格锁定 `h-full` + 内部独立 `.ktab-scroll` 滚动并去除标题栏冗余 `rows×cols` 尺寸徽章，配备与 Link / Env 同源的 120fps `rAF` 3D 物理倾斜晃动、对角香槟金扫光、流动菱格暗纹与游标 24K 镜面聚光；支持 1:1 半透虚化 `DragOverlayFolder` / `DragOverlayTile`、右下角手柄拖拉调整 `1×1`~`6×6` 尺寸、标题双击及铅笔按钮自定义重命名、切核色、`ConfirmDialog` 安全解散；空闲态 0 无限动画、0 `backdrop-filter`；
    - `CreateFolderModal` 提供自定义文件夹名称输入、6×6 网格拖拽框选尺寸（含单击速选）与 `1×4` / `2×4` / `3×4` / `4×4` / `2×2` / `2×6` 快捷预设按钮；
    - 全站前端可见术语统一为「Link（原节点/快捷方式）」「分组（原空间分组）」「文件夹（原阵盘）」。
  - `[test]` [`ui-regression-guards.test.mjs`](../packages/web/tests/ui-regression-guards.test.mjs) & [`web-optimizations.test.ts`](../packages/web/tests/web-optimizations.test.ts)：新增 `.hud-corners` SVG 弧丝、`.silksong-frame` 虹彩流体与 0 `backdrop-filter`、自由网格坐标引擎、拖拽期 `DragOverlay` `pointer-events: none` 与滚轮滚动守卫单测。
- **验证与实测结果**：
  - 单测与构建：`pnpm test`（全仓 **78/78** 通过：`shared` 38 + `server` 20 + `web` 20）、`pnpm run build`（`shared` / `extension` / `web` 全包 0 错误 0 警告）。
- **关联文档更新**：[`02-ui-ux-and-performance.md`](./02-ui-ux-and-performance.md)、[`05-pitfalls-and-anti-patterns.md`](./05-pitfalls-and-anti-patterns.md)（`PIT-36`、`PIT-37`、`PIT-38`）、[`07-iteration-log.md`](./07-iteration-log.md)。

---

## v1.2.11 — 扩展新标签页自动弹出独立顶层同源小窗唤起 Bitwarden Passkey、验完穿透存储分区秒关回填（2026-12-24）

- **迭代目标**：解决 Chrome 禁止第三方扩展（Bitwarden / 1Password 插件）向 `chrome-extension://` 新标签页内嵌 `<iframe>` 注入 Content Script 导致无法拉起 Bitwarden Passkey 的问题，实现扩展内点击 Passkey 登录/绑定自动弹出轻量独立顶层同源小窗拉起 Bitwarden、验证成功瞬间穿透三方存储分区回传会话并自动关闭小窗。
- **核心变更**：
  - `[web/auth]` 新建 [`passkeyPopupBridge.ts`](../packages/web/src/auth/passkeyPopupBridge.ts) 与按需懒加载极轻视图 [`PasskeyPopupWindow.tsx`](../packages/web/src/components/auth/PasskeyPopupWindow.tsx)，更新 [`passkeyClient.ts`](../packages/web/src/auth/passkeyClient.ts)、[`main.tsx`](../packages/web/src/main.tsx)、[`AuthPage.tsx`](../packages/web/src/components/AuthPage.tsx) & [`PasskeySection.tsx`](../packages/web/src/components/settings/account/PasskeySection.tsx)：
    - 在 `isRunningInExtensionHost() === true` 时，`loginWithPasskey` 与 `registerPasskey` 自动打开居中顶层 `http(s)://` 小窗（`main.tsx` 识别 `?ktab_pk_popup=login|register&nonce=...` 直接渲染极轻卡片，跳过重型工作台初始化实现 10ms 秒开）；
    - URL 仅携带一次性随机 hex `nonce`（零 Token/邮箱外泄），通过同源 `POPUP_READY` → `POPUP_INIT` 内存握手，预留 `220ms` 供 Bitwarden Content Script 完成注入并支持浏览器手势激活一键点击回退，验证通过后经 `window.opener.postMessage` 穿透 Chrome 三方存储分区回传结果并在 `260ms` 后自动 `window.close()`。
  - `[test]` [`web-optimizations.test.ts`](../packages/web/tests/web-optimizations.test.ts) & [`ui-regression-guards.test.mjs`](../packages/web/tests/ui-regression-guards.test.mjs)：新增 `passkeyPopupBridge` 随机 `nonce` 校验、URL 零凭据泄漏、消息信封防伪造及无 `noopener`/零 `backdrop-filter` 守卫单测。
- **验证与实测结果**：
  - 单测与构建：`pnpm test`（全仓 **76/76** 通过：`shared` 38 + `server` 20 + `web` 18）、`pnpm run build`（全包 0 错误，独立 `PasskeyPopupWindow` 懒加载分包仅 ~4 kB）。
- **关联文档更新**：[`.wiki/README.md`](./README.md)、[`04-extension-and-bridge.md`](./04-extension-and-bridge.md)、[`05-pitfalls-and-anti-patterns.md`](./05-pitfalls-and-anti-patterns.md)（`PIT-35`）、[`07-iteration-log.md`](./07-iteration-log.md)。

---

## v1.2.10 — 浏览器扩展 ZIP 内置入镜像/OTA 同源直下（零 GitHub 依赖）、右上角安装引导手册弹窗与发版流精简（2026-12-24）

- **迭代目标**：将 Chrome / Edge 扩展包直接内置打包进服务端静态目录（`/ktab-extension.zip`），在普通网页右上角新增「扩展」按钮与开发者模式 4 步图文安装手册（100% 走自有服务器同源直下、零 GitHub 依赖），同时移除冗余的独立扩展发版流水线。
- **核心变更**：
  - `[scripts/docker/ci]` 新建 [`scripts/pack-extension-zip.mjs`](../scripts/pack-extension-zip.mjs)（纯 Node `deflateRawSync` + IEEE 802.3 CRC-32 标准 PKZIP 归档器，零外部 `zip` 二进制依赖），更新根 [`package.json`](../package.json)、[`Dockerfile`](../Dockerfile)、[`.gitignore`](../.gitignore)、[`main.pb.js`](../packages/server/pb_hooks/main.pb.js)、[`sw.js`](../packages/web/public/sw.js) 与 [`release.yml`](../.github/workflows/release.yml)，删除 `.github/workflows/release-ext.yml`：构建镜像与 OTA 包时自动将 `/ktab-extension.zip`（约 38.5 KB）内置入 `pb_public/`，下发 `Content-Disposition: attachment` 且在 `sw.js` 中跳过缓存拦截。
  - `[web]` 新建 [`ExtensionGuideModal.tsx`](../packages/web/src/components/ExtensionGuideModal.tsx)（按需 `React.lazy` 分包 + 悬停预热，严格固定 `ModalShell` `header`/`footer` 插槽，0 `backdrop-filter`），更新 [`TopDock.tsx`](../packages/web/src/components/TopDock.tsx)、[`GeneralTab.tsx`](../packages/web/src/components/settings/GeneralTab.tsx)、[`SettingsModal.tsx`](../packages/web/src/components/SettingsModal.tsx) & [`App.tsx`](../packages/web/src/App.tsx)：普通网页（`!isRunningInExtensionHost()`）右上角展示「扩展」胶囊按钮（已运行在扩展新标签页宿主内时自动收起，同时在设置「常规与交互」底部保留常驻入口），提供本服一键直下 ZIP、`chrome://extensions/` 与 `edge://extensions/` 一键复制、微缩界面示意图及当前服务地址一键复制。
  - `[test]` [`ui-regression-guards.test.mjs`](../packages/web/tests/ui-regression-guards.test.mjs)：新增 `ExtensionGuideModal` 结构/零 GitHub 外链守卫、`sw.js` `/ktab-extension.zip` 绕过守卫及纯 Node PKZIP CRC-32 标准向量与归档结构单测。
- **验证与实测结果**：
  - 单测与构建：`pnpm test`（全仓 **75/75** 通过：`shared` 38 + `server` 20 + `web` 17）、`pnpm run build`（0 错误）、系统 `unzip -t packages/web/dist/ktab-extension.zip` 全部 10 个文件校验 `OK`。
  - 服务端直下实测：本地 `ktab-pocketbase` 容器 `GET http://localhost:8090/ktab-extension.zip` 返回 `HTTP 200`（`application/zip` + `attachment; filename="ktab-extension.zip"`）。
- **关联文档更新**：[`README.md`](../README.md)、[`.wiki/README.md`](./README.md)、[`02-ui-ux-and-performance.md`](./02-ui-ux-and-performance.md)、[`03-server-auth-and-deploy.md`](./03-server-auth-and-deploy.md)、[`04-extension-and-bridge.md`](./04-extension-and-bridge.md)、[`07-iteration-log.md`](./07-iteration-log.md)。

---

## v1.2.9 — 默认开启 WebAuthn Passkey 留空零配置自动适配模式与纯 IP 中文排障提示（2026-12-24）

- **迭代目标**：将 WebAuthn `KTAB_RP_ID` / `KTAB_RP_ORIGINS` 默认升级为**留空零配置自动适配模式**（免改 `.env` 同时兼容本机 `localhost:5178` / `localhost:8090` 与任意 Lucky 反代 HTTPS 多域名），根治 `127.0.0.1` 纯 IP 报英文 `This is an invalid domain.` 及 `http://localhost:8090` 报 `未授权的 WebAuthn Origin` 的问题。
- **核心变更**：
  - `[server]` [`ktab_passkey.js`](../packages/server/pb_hooks/ktab_passkey.js)、[`.env`](../packages/server/.env)、[`.env.example`](../packages/server/.env.example) & [`README.md`](../README.md)：`KTAB_RP_ID` 与 `KTAB_RP_ORIGINS` 默认留空，按请求 `Origin` / `X-Forwarded-Host` 动态签发 `rpId` 并将精确发起 `Origin` 锁入 HMAC `challengeToken.o`（防跨端口混用）；显式配置白名单时亦支持多源动态 `rpId` 与本机 `5178/8090` 回环兼容。
  - `[web/extension]` 新建 [`passkeyDomain.ts`](../packages/web/src/auth/passkeyDomain.ts)，更新 [`passkeyClient.ts`](../packages/web/src/auth/passkeyClient.ts)、[`UpdateTab.tsx`](../packages/web/src/components/settings/UpdateTab.tsx) 与 [`newtab.html`](../packages/extension/public/newtab.html)：在纯 IP 访问或 `rpId` 不匹配时直接给出可操作的中文排障指引（如自动提示改用 `http://localhost:8090`），将扩展本地 PocketBase 快捷预设由 `http://127.0.0.1:8090` 改为 `http://localhost:8090`；同时增强 [`Dockerfile`](../Dockerfile)、[`.dockerignore`](../.dockerignore) 与 [`write-version-json.mjs`](../scripts/write-version-json.mjs) 通过 BuildKit 只读挂载 `.git/HEAD` 零 `git` 二进制解析真实 8 位 Commit 哈希（消除本地 `docker compose up -d --build` 显示 `commit unknown` 的问题）。
  - `[test]` [`pbHarness.mjs`](../packages/server/tests/pbHarness.mjs)、[`ktab_admin_and_auth.test.mjs`](../packages/server/tests/ktab_admin_and_auth.test.mjs) & [`web-optimizations.test.ts`](../packages/web/tests/web-optimizations.test.ts)：补齐 Goja `$security.equal` 真实 HMAC 校验，新增 `5178 + 8090` 双端口共享 `localhost` RP ID、混合多源动态 `rpId`、纯生产环境严格阻断回环以及前端纯 IP/`SecurityError` 中文转换单测。
- **验证与实测结果**：
  - 单测与构建：`pnpm test`（全仓 **74/74** 通过：`shared` 38 + `server` 20 + `web` 16）、`pnpm run build`（`shared` / `web` / `extension` 0 错误）、`@ktab/cf-worker` `tsc --noEmit` 0 错误。
  - 容器与接口实测：热重建本机 `ktab-pocketbase`（`127.0.0.1:8090`），实测携带 `Origin: http://localhost:8090` 调用 `/api/ktab/auth/passkey/options` 与 `/api/ktab/auth/passkey/login`，成功签发 `rpId: "localhost"` 并通过 Origin 白名单校验。
- **关联文档更新**：[`.wiki/README.md`](./README.md)、[`03-server-auth-and-deploy.md`](./03-server-auth-and-deploy.md)、[`04-extension-and-bridge.md`](./04-extension-and-bridge.md)、[`05-pitfalls-and-anti-patterns.md`](./05-pitfalls-and-anti-patterns.md)（`PIT-34`）、[`07-iteration-log.md`](./07-iteration-log.md)。

---

## v1.2.8 — 一体化生产 Docker 镜像、免 `docker.sock` 容器内守护在线热更新（含 `GITHUB_PROXY` 与自动回滚）及前端静态缓存更新提示（2026-12-24）

- **迭代目标**：构建前后端一体化多阶段单容器生产 Docker 镜像（`ghcr.io/kiliter/ktab`），借鉴 MoviePilot V3 落地免挂载 `/var/run/docker.sock` 的设置中心在线 OTA 热更新与一键回滚体系（内置 `GITHUB_PROXY` 国内加速、SHA-256 强校验、SQLite 自动备份与 8 秒健康自检失败自动回滚），并新增零轮询压力的前端静态资源缓存滞后四重检测与悬浮「立即刷新」胶囊。
- **核心变更**：
  - `[docker/supervisor/ci]` 新建根 [`Dockerfile`](../Dockerfile)、[`docker-compose.yml`](../docker-compose.yml)、[`.dockerignore`](../.dockerignore)、[`packages/server/entrypoint.sh`](../packages/server/entrypoint.sh)、[`scripts/write-version-json.mjs`](../scripts/write-version-json.mjs)、[`scripts/pack-ota-release.mjs`](../scripts/pack-ota-release.mjs) 与 [`.github/workflows/release.yml`](../.github/workflows/release.yml)，更新 [`packages/server/Dockerfile`](../packages/server/Dockerfile)、[`packages/server/docker-compose.yml`](../packages/server/docker-compose.yml) 与 [`.env.example`](../packages/server/.env.example)：
    - 三阶段构建固化 `/pb/defaults/{pb_public,pb_hooks,pb_migrations,version.json}`，仅需挂载 `./pb_data:/pb/pb_data` 单目录即可完整持久化业务数据与 OTA 热更新包；
    - `entrypoint.sh` 作为 PID 1 轻量守护器支持信号优雅转发、`镜像版本 vs OTA 版本` 防降级比对、`pending.json` 原地热切换与 8 秒 `/api/health` 失败自动回滚；`release.yml` 在推送 `v*` 标签时自动发布 `linux/amd64` + `linux/arm64` GHCR 镜像及纯 POSIX USTAR `ktab-ota-v*.tar.gz` + `.sha256` Release 资产。
  - `[server/ota]` 新建 [`1700000003_system_update.js`](../packages/server/pb_migrations/1700000003_system_update.js) 与 [`ktab_update.js`](../packages/server/pb_hooks/ktab_update.js)，更新 [`main.pb.js`](../packages/server/pb_hooks/main.pb.js)：
    - 提供管理员专属 `/api/ktab/admin/update/{status,config,check,apply,rollback}` 与 6 小时静默定时检测 `ktab_update_auto_check`（默认仓库 `kiliter/ktab`）；
    - 实现 `GITHUB_PROXY` 加速与 `api.github.com` 403 限流时的 `/releases/latest` 重定向兜底、逐跳防 SSRF 下载（302 跳转 CDN 自动剥离 `Authorization` 头）、强制 SHA-256 校验、Tar-Slip/符号链接安全拦截、切换前 `$app.createBackup()` 自动备份及 `/version.json` 严格 `no-store` 响应头。
  - `[web/update-ui & cache-refresh]` 新建 [`updateClient.ts`](../packages/web/src/auth/updateClient.ts)、[`UpdateTab.tsx`](../packages/web/src/components/settings/UpdateTab.tsx)、[`staticCacheRefresh.ts`](../packages/web/src/utils/staticCacheRefresh.ts)、[`useStaticAssetUpdatePrompt.ts`](../packages/web/src/hooks/useStaticAssetUpdatePrompt.ts) 与 [`AssetUpdateBanner.tsx`](../packages/web/src/components/AssetUpdateBanner.tsx)，更新 [`SettingsModal.tsx`](../packages/web/src/components/SettingsModal.tsx)、[`TopDock.tsx`](../packages/web/src/components/TopDock.tsx)、[`App.tsx`](../packages/web/src/App.tsx)、[`vite.config.ts`](../packages/web/vite.config.ts) 与 [`sw.js`](../packages/web/public/sw.js)：
    - 设置中心新增「系统更新」Tab，支持在线检测、查看 Changelog、配置 `GITHUB_PROXY`/`GITHUB_TOKEN`/发布通道、二次确认一键热升级/回滚、`bootId` 进程轮换探测与升级历史；顶栏与侧栏提供零无限动画的静态香槟金新版本提示；
    - 新增四重静态资源缓存更新检测（编译版本与 `/version.json` 指纹对账、`visibilitychange` 60s 节流复核、`vite:preloadError` 懒加载分包失效拦截、SW 更新与跨标签 `BroadcastChannel` 广播），检测到缓存滞后立即弹出悬浮「立即刷新」胶囊一键清空 `CacheStorage` 并重载最新界面。
  - `[test]` 新建 [`ktab_update.test.mjs`](../packages/server/tests/ktab_update.test.mjs)，增强 [`pbHarness.mjs`](../packages/server/tests/pbHarness.mjs)、[`web-optimizations.test.ts`](../packages/web/tests/web-optimizations.test.ts) 与 [`ui-regression-guards.test.mjs`](../packages/web/tests/ui-regression-guards.test.mjs)：覆盖 Goja 权限位强校验、SSRF 拦截、CDN 鉴权头剥离、SHA-256/Tar-Slip 防护、`entrypoint.sh` 真实进程热升级与崩溃自动回滚集成测试，以及 `detectStaticAssetSkew` 零误报测试。
- **验证与实测结果**：
  - 单测与构建：`pnpm test`（全仓 **72/72** 通过：`shared` 38 + `server` 19 + `web` 15）、`pnpm run build`（`shared` / `web` / `extension` 0 错误）、`pnpm run pack:ota` 归档与解压校验通过、`@ktab/cf-worker` `tsc --noEmit` 0 错误。
- **关联文档更新**：[`README.md`](../README.md)、[`.wiki/README.md`](./README.md)、[`02-ui-ux-and-performance.md`](./02-ui-ux-and-performance.md)、[`03-server-auth-and-deploy.md`](./03-server-auth-and-deploy.md)、[`05-pitfalls-and-anti-patterns.md`](./05-pitfalls-and-anti-patterns.md)（`PIT-33`）、[`06-adr-decisions.md`](./06-adr-decisions.md)（`ADR-012`）、[`07-iteration-log.md`](./07-iteration-log.md)。

---

## v1.2.7 — 新增悬浮晶透香槟金底部 Dock 栏（右键固定/拖拽入栏/高斯波浪动效）并恢复多环境浮层节点同款 3D 悬停流光（2026-12-24）

- **迭代目标**：新增跨空间分组常驻的底部悬浮晶透香槟金 `BottomDock`（支持节点右键菜单固定/移除、直接拖拽卡片入栏、纯 GPU 高斯鱼眼放大波浪与 2x Retina 粒子星爆动效），并完整恢复 `EnvHudPopover` 鼠标悬停时与快捷节点一致的 3D 物理倾斜、游标径向聚光、对角香槟金扫光与防圆角裁切的四角金线扩张特效。
- **核心变更**：
  - `[shared/web]` [`schema.ts`](../packages/shared/src/schema.ts)、[`seedData.ts`](../packages/web/src/data/seedData.ts)、[`useGroupWallpaperActions.ts`](../packages/web/src/hooks/actions/useGroupWallpaperActions.ts)、[`useBackupActions.ts`](../packages/web/src/hooks/actions/useBackupActions.ts) & [`GeneralTab.tsx`](../packages/web/src/components/settings/GeneralTab.tsx)：在 `AppearanceConfig` 中扩展 `dockBookmarkIds?: string[]`（零数据库迁移随 `user_settings` 自动多端云同步与 JSON 备份重映射），提供 `handlePinToDock`、`handleUnpinFromDock`、`handleMoveDockItem` 及设置中心显隐开关。
  - `[web/dock-fx]` 新建 [`BottomDock.tsx`](../packages/web/src/components/BottomDock.tsx)，更新 [`GoldParticleCanvas.tsx`](../packages/web/src/components/GoldParticleCanvas.tsx)、[`ContextMenu.tsx`](../packages/web/src/components/ContextMenu.tsx)、[`App.tsx`](../packages/web/src/App.tsx) & [`index.css`](../packages/web/src/index.css)：
    - 实现纯 GPU `translate3d + scale + rotateX/Y` 高斯鱼眼放大波浪与邻位自然推开（0 Flexbox 宽高重排、0 React `setState`）、`--dock-mx`/`--dock-my` 24K 游标流光边框、悬停流动菱格暗纹、入栏 3D 弹簧跃入 + 金色冲击波环 + `emitGoldStarburst` 2x Retina 粒子爆发、点击双跳弹性启动以及向上弹出的多环境 `EnvHudPopover`；
    - 网格卡片右键菜单新增「固定到底部 Dock 栏 / 从底部 Dock 栏移除」，Dock 图标右键菜单支持打开主地址、直达多环境、切换到所属空间分组、左移/右移排序与从 Dock 移除，同时支持从网格直接拖拽卡片投放到 Dock（`pointerWithin` 精确磁吸投放区）。
  - `[web/env-hud]` [`EnvHudPopover.tsx`](../packages/web/src/components/EnvHudPopover.tsx)、[`ShortcutCard.tsx`](../packages/web/src/components/ShortcutCard.tsx)、[`BottomDock.tsx`](../packages/web/src/components/BottomDock.tsx) & [`index.css`](../packages/web/src/index.css)：恢复 `.env-hud-surface` 120fps `rAF` 3D 悬停倾斜与抬升（`data-tracking="true"` 消除跟手过渡粘滞）、游标径向聚光高光、`.tile-hover-sheen` 对角香槟金扫光光刃；将裁剪层下沉至 `.env-hud-clip`，为 `EnvHudPopover` 四周外框（及悬停/展开态 `BottomDock`）升级无裁切双束追光 18K/24K 烫金流光边框（`conic-gradient(from var(--prism-angle))` + `prism-spin`）；重做动态精确长度 `tetherLength` 双端锚点烫金脉冲连接线（`.env-tether-pulse-up/down`），并在展开多环境浮层期间保持对应 Dock 图标高亮微抬，实现零断层衔接。
  - `[web/tile-layout]` [`ShortcutCard.tsx`](../packages/web/src/components/ShortcutCard.tsx)、[`BookmarkIcon.tsx`](../packages/web/src/components/BookmarkIcon.tsx)、[`App.tsx`](../packages/web/src/App.tsx) & [`index.css`](../packages/web/src/index.css)：将工作台宽大留白卡片收紧为与 Dock 同系紧致图标方砖（`58×58px` / 紧凑 `50×50px` 圆角晶透烫金底座包裹 `34px` 图标，四边均匀 `12px` 窄边框，标题独立居中置于方砖下方），保留四角 `┌ ┐ └ ┘` 直折角金线、流动菱格、3D 悬停倾斜与对角扫光。
  - `[test]` [`ui-regression-guards.test.mjs`](../packages/web/tests/ui-regression-guards.test.mjs)：新增 `BottomDock` 高斯动效/粒子联动、右键菜单固定/移除文案以及 `EnvHudPopover` 3D 倾斜、四边流光与脉冲连接线防回归单测。
- **验证与实测结果**：
  - 单测与构建：`pnpm test`（全仓 **64/64** 通过：`shared` 38 + `server` 13 + `web` 13）、`pnpm run build`（`shared` / `web` / `extension` 0 错误），并同步更新 `pb_public/`。
- **关联文档更新**：[`README.md`](./README.md)、[`02-ui-ux-and-performance.md`](./02-ui-ux-and-performance.md)、[`05-pitfalls-and-anti-patterns.md`](./05-pitfalls-and-anti-patterns.md)（`PIT-30`）、[`07-iteration-log.md`](./07-iteration-log.md)。

---

## v1.2.6 — 全仓多智能体深度性能压降（零特效损失）、巨石模块解耦、跨包代码复用与安全加固（2026-12-24）

- **迭代目标**：通过 3 路专项审查智能体（渲染与动效管线、前端架构与组件复用、跨包契约/扩展/服务端安全）并行全面体检，在 **100% 保留全部炫酷特效与动画品质**（2x Retina 香槟金丝带/光标尖端星晕/磁吸金尘/双环点击星爆/切组流星、卡片 120fps 3D 倾斜与 24K 金箔高光、悬停无缝流动菱格与对角扫光、3D 方向波浪入场、壁纸琥珀光刃、搜索框聚焦旋转棱镜、日历平滑折叠）的前提下大幅压降 CPU/GPU/GC/I/O 压力，拆解巨石代码、抽离跨包通用模块并消除安全与同步隐患。
- **核心变更**：
  - `[web/fx-perf]` 零特效损失渲染管线减压：
    - [`GoldParticleCanvas.tsx`](../packages/web/src/components/GoldParticleCanvas.tsx)：坚守 2x Retina DPR 与逻辑像素 1:1 锁定；预烘焙 2x 光标星晕离屏精灵（消除每帧 `createRadialGradient`）、改用静态 RGB + `ctx.globalAlpha`（消除每帧 200+ 次临时 RGBA 字符串分配）、引入定长预分配对象池 `trailPool`/`sparkPool`/`ripplePool`（Swap-and-Pop 零运行时 GC）、无三角函数内联星芒/菱形绘制、脏包围盒 `clearRect`，以及空闲态 30fps `dt` 归一化降频 + 鼠标交互/切组 0ms 瞬时唤醒 120fps。
    - [`HeroClock.tsx`](../packages/web/src/components/HeroClock.tsx)、[`DaylightCanvas.tsx`](../packages/web/src/components/DaylightCanvas.tsx)、[`LiquidPrismCanvas.tsx`](../packages/web/src/components/LiquidPrismCanvas.tsx)、[`wallpaperTone.ts`](../packages/web/src/utils/wallpaperTone.ts)、[`calendarData.ts`](../packages/web/src/data/calendarData.ts) & [`index.css`](../packages/web/src/index.css)：秒数进度条由主线程 Layout+Paint `width` 过渡升级为纯 GPU `transform: scaleX(...)` + 后台暂停；壁纸池自定义 `React.memo` 比较器并仅对激活/过渡图层动态挂 `willChange`，`LiquidPrismCanvas` 改为 `React.lazy` 按需加载并缓存渐变与聚光精灵；壁纸色调支持持久化预种、请求去重与单 `32×18` 画布复用（消除二次 `Image` 解码）；农历 `Intl.DateTimeFormat` 增加有界 `lunarCache`（消除首屏 ~142 次重复调用）；`.hud-corners` 悬停改为纯 GPU `opacity` + `scale`，`.tech-tile[data-tracking="true"]` 消除 3D 跟手倾斜时的 CSS transition 拖拽滞后。
  - `[shared/reuse]` 跨包纯 ES2022 通用底座扩充（[`packages/shared/src/`](../packages/shared/src/)）：
    - 新增 [`encoding.ts`](../packages/shared/src/encoding.ts)（查表法 Base64/Base64URL 与 DataURL 解析）、[`net.ts`](../packages/shared/src/net.ts)（纯正则 HTTP URL 解析、混淆 IPv4 + Tailscale `100.64.0.0/10` 识别、RFC 4291 `2000::/3` Global Unicast 8×16-bit IPv6 SSRF 校验、`resolveRelativeHttpUrl` 伪协议拦截）、[`html-meta.ts`](../packages/shared/src/html-meta.ts)（`</head>` 提前截断、属性顺序无关 Title/OG Title 与 Favicon 评分器），并加固 [`url.ts`](../packages/shared/src/url.ts)（`normalizeHttpUrl` 阻断 `javascript:`/`data:`/`file:`，`PB_FIELD_LIMITS` 与 `deriveDeterministicBadge`）。
  - `[web/architecture]` 巨石拆解、按需分包、存储 I/O 与业务缺陷修复：
    - 抽出 [`ktabHttpClient.ts`](../packages/web/src/api/ktabHttpClient.ts)、[`browserIo.ts`](../packages/web/src/utils/browserIo.ts)、[`qrCodeSvg.ts`](../packages/web/src/utils/qrCodeSvg.ts)（零依赖 ISO/IEC 18004 真实可扫 TOTP 二维码矢量编码器，修复原设置页假装饰格问题）、[`useTimeoutRef.ts`](../packages/web/src/hooks/useTimeoutRef.ts)、[`useDismissibleLayer.ts`](../packages/web/src/hooks/useDismissibleLayer.ts)；
    - 将 824 行鉴权客户端拆分为 [`src/auth/{sessionClient,passkeyClient,totpClient,adminUsersClient}.ts`](../packages/web/src/auth/)；将 770 行工作台动作拆分为 [`src/hooks/actions/{useBookmarkActions,useGroupWallpaperActions,useBackupActions}.ts`](../packages/web/src/hooks/actions/)（全量 `useCallback` 稳定引用、批量收藏 `O(N+M)` 合并、JSON 导入 15 位 PB ID 归一化与 Outbox 入队）；拆出 [`AuthCardLayout.tsx`](../packages/web/src/components/auth/AuthCardLayout.tsx)、[`src/components/shortcut/{ShortcutCatalogGrid,ShortcutCustomForm}.tsx`](../packages/web/src/components/shortcut/) 与 [`src/components/settings/account/{PasskeySection,TotpSection,AdminUsersSection}.tsx`](../packages/web/src/components/settings/account/)；
    - [`App.tsx`](../packages/web/src/App.tsx) 对 `SettingsModal`、`ShortcutModal`、`QuickCaptureModal`、`AuthPage`、`SetupWizardPage` 实施 `React.lazy` 分包 + 按钮悬停预取（主包 `index-*.js` 缩减 **~100 kB**），并 `useMemo` 化 `visibleBookmarkIds` 根治全网格卡片无效重渲染；
    - [`localDb.ts`](../packages/web/src/db/localDb.ts) & [`useWorkspacePersistence.ts`](../packages/web/src/hooks/useWorkspacePersistence.ts) 实现 `DirtyStoreFlags` 按脏表增量写 IndexedDB；[`types.ts`](../packages/web/src/types.ts) `OutboxPayloadMap` 彻底清零 19 处 `as unknown as` 断言；[`brandIcons.ts`](../packages/web/src/data/brandIcons.ts) 建立 O(1) 索引与词边界相关性打分（根治 `chatgpt.com`/`baidu.com`/`npmjs.com`/`:8080`/`Claude AI` 误匹配）；[`QuickCaptureModal.tsx`](../packages/web/src/components/QuickCaptureModal.tsx) 统一走单次 4 级瀑布流（保留 L1 品牌图标且并发上限提至 4）。
  - `[extension/server/cf-worker]` 扩展、服务端 Goja Hooks 与 CF Worker 协同优化与安全加固：
    - [`packages/extension/src/`](../packages/extension/src/)：全面复用 `@ktab/shared`，书签排序改用 `midpointOrder()`、无分组时自动建合法 15 位默认组、已上传 `icon_file` 时不再双写 Base64 `icon_value`、Popup 图标预览与分组拉取解耦非阻塞、内网 HTML 抓取在 `</head>` 提前中止流、`newtab.ts` 增加会话指纹去重写盘。
    - [`packages/server/pb_hooks/`](../packages/server/pb_hooks/) & [`packages/cf-worker/`](../packages/cf-worker/)：`ktab_lib.js` 升级 O(1) Base64 查表与分块拼接、新增纯 JS `sha256Bytes` 强校验 Passkey `rpIdHash` 与 Origin 回退、为 CBOR 数组/字典长度增加剩余字节上限防 DoS、升级 RFC 4291 `2000::/3` IPv6 SSRF 校验；`ktab_totp.js` 阻断未认证免密 6 位码暴破并增加防重放/失败限流；`ktab_meta.js` 改为逐跳手动重定向 SSRF 校验；`ktab_webdav.js` 移除 `os.readFile(data.db)` 内存炸弹回退；`main.pb.js` 为 `/api/files/*` 增加 SVG 沙箱 CSP；`cf-worker` 直接复用 `@ktab/shared` 并拦截非 `2xx` 错误页标题污染。
- **验证与实测结果**：
  - 单测、构建与静态检查：`pnpm test`（全仓 **63/63** 通过：`shared` 38 + `server` 13 + `web` 12）、`pnpm run build`（`shared` / `web` / `extension` 0 错误，主包缩减 ~100 kB）、全部服务端迁移/Hooks/脚本通过 `node --check`、`@ktab/cf-worker` 通过 `tsc --noEmit`、全仓 TypeScript `0` 处 `any`。
  - 浏览器端到端实测（0 Console/Page Error）：验证首屏与工作台空闲 DOM 仅 `260` 节点（预算 `<= 620`）、`0` 个 `backdrop-filter`、`GoldParticleCanvas` 2x Retina DPR（`1528×1546` 物理像素贴合 `764×773` 逻辑视口）双环点击星爆丝滑、`HeroClock` `transform: scaleX(...)`、磁贴 `data-tracking="true"` 3D 悬停倾斜、新建分组方向波浪切换、`ShortcutModal` 应用库秒开添加、`SettingsModal` 真实 `<svg>` TOTP 二维码渲染与 `LiquidPrismCanvas` 按需挂载全部正常。
- **关联文档更新**：[`README.md`](./README.md)、[`01-architecture-and-sync.md`](./01-architecture-and-sync.md)、[`02-ui-ux-and-performance.md`](./02-ui-ux-and-performance.md)、[`03-server-auth-and-deploy.md`](./03-server-auth-and-deploy.md)、[`04-extension-and-bridge.md`](./04-extension-and-bridge.md)、[`05-pitfalls-and-anti-patterns.md`](./05-pitfalls-and-anti-patterns.md)（`PIT-27`~`PIT-29`）、[`07-iteration-log.md`](./07-iteration-log.md)。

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
  - `[scripts/web]` 新增 `scripts/animate-brand-svgs.mjs`（幂等无损脚本，后于 `v1.2.5` 移除）：为 `packages/web/public/brand-icons/` 全部 **101 枚官方彩色 SVG** 注入原生矢量 `<style data-ktab-anim="1">` 动图动画（如 Kubernetes 蓝盾内白舵轮自转、ChatGPT 绿底内白结旋转、Chrome 外环绕中心蓝核旋转、Figma 5 色块级联弹跳、Tailscale 7 节点网络波纹、Emby/Jellyfin 播放三角心跳、B 站小电视眨眼、Proxmox 橙翼律动等），零 React 额外节点、100% 保留原版色彩、支持 `prefers-reduced-motion`。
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
