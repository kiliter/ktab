---
name: ktab-agent
description: 通过纯 curl 调用 ktab 服务端 Agent API（GET /api/ktab/agent/workspace 与 POST /api/ktab/agent/apply），为当前账号读取和声明式幂等管理空间分组、快捷节点、多环境入口（本地/开发/测试/灰度/生产/内外网）、底部悬浮 Dock 固定项及 116 款内置官方品牌图标匹配。当用户要求在 ktab 新标签页中添加、修改、重命名、移动、删除、整理分组或书签节点、配置项目多环境地址或管理底部 Dock 栏时使用。
---

# ktab 工作台纯 `curl` 声明式编排技能

本技能无需任何独立 CLI 或第三方依赖，仅使用系统内置 `curl` 调用 `ktab` 的两个专用接口，即可安全、幂等地读取与编排用户工作台；变更落库后会通过 PocketBase SSE 实时同步到所有已打开的 `ktab` 标签页与 Chrome 扩展。

---

## 一、连接配置与令牌获取（零硬编码）

1. **按以下优先级加载服务地址与访问令牌**：
   - 当前 Shell 环境变量：`KTAB_SERVER_URL`（如 `http://localhost:8090` 或线上 Lucky 反代 HTTPS 域名，末尾不带 `/`）与 `KTAB_AGENT_TOKEN`（以 `ktab_pat_` 开头）；
   - 本机用户私密配置文件：`~/.config/ktab/agent.env`（若存在则 `source ~/.config/ktab/agent.env` 加载）。
2. **首次未配置时的引导方式**：
   - 提示用户打开 `ktab` 网页端 **「设置 → 账号与安全 → AI Agent 访问令牌（API Token）」**，点击 **「生成新令牌」** → **「复制 Skill 环境变量」**；
   - 如用户希望持久化保存在本机，可写入 `~/.config/ktab/agent.env` 并锁定 `600` 权限：
     ```bash
     mkdir -p ~/.config/ktab
     cat > ~/.config/ktab/agent.env <<'EOF'
     export KTAB_SERVER_URL="https://你的ktab域名或http://localhost:8090"
     export KTAB_AGENT_TOKEN="ktab_pat_替换为一次性明文令牌"
     EOF
     chmod 600 ~/.config/ktab/agent.env
     ```
3. **凭据红线**：严禁在回复或日志中完整打印 `ktab_pat_...` 明文令牌；严禁将令牌写入任何受 Git 跟踪的项目文件。

---

## 二、铁律级防误删安全准则（必守）

1. **先读后写**：任何新增、修改、移动或删除前，**必须**先调用 `GET /api/ktab/agent/workspace` 查看当前真实分组、节点、多环境与可用品牌 `brandIcons` 列表，严禁凭猜测盲写。
2. **默认强制使用 `"mode": "merge"`（安全增量幂等）**：
   - 在 `"merge"` 模式下，请求中**未列出的分组、未列出的节点、用户已上传的自定义 WebP 图标/壁纸、既有 `environments` 与既有 Dock 固定项 100% 原样保留**，绝不会误清空已有数据；
   - 同一份 `"merge"` 请求重复执行多次完全幂等（无变更项保持 `unchanged`，不会重复建组或重复建卡）。
3. **先 `dryRun: true` 预演，再正式执行**：
   - 凡涉及多条变更、重命名、跨组移动或任何软删除操作，先在请求体中设置 `"dryRun": true` 查看 `stats` 与 `operations` 计划，确认无误后再改为 `"dryRun": false` 执行。
4. **破坏性操作门禁（绝不擅自绕过熔断器）**：
   - 严禁未经用户明确要求使用 `"mode": "sync"`（全量覆盖收敛）、`"pruneBookmarks": true`、`"cascadeDeleteBookmarks": true` 或 `"confirmMassDelete": true`；
   - 当接口返回 `HTTP 409`（`NON_EMPTY_GROUP_PROTECTED` 非空分组保护 或 `MASS_DELETE_CIRCUIT_BREAKER` 大规模删除熔断）时，**必须立即停止**，将返回的 `impactPreview`（即将受影响的分组和节点清单）完整告知用户并取得明确授权，**严禁未经用户同意自行补加 `confirmMassDelete: true` 强行提交**。

---

## 三、标准四步执行流程

### 第 1 步：读取当前工作台与内置品牌图标目录

```bash
[ -f ~/.config/ktab/agent.env ] && source ~/.config/ktab/agent.env

# 首次读取（含 groups / bookmarks / dock / palettes 及全部 116 款 brandIcons）
curl -fsS "${KTAB_SERVER_URL%/}/api/ktab/agent/workspace" \
  -H "Authorization: Bearer ${KTAB_AGENT_TOKEN}"
```

- 如只需快速查看工作台结构而无需重复拉取 116 款品牌图标目录，可附加 `?icons=none`：
  ```bash
  curl -fsS "${KTAB_SERVER_URL%/}/api/ktab/agent/workspace?icons=none" \
    -H "Authorization: Bearer ${KTAB_AGENT_TOKEN}"
  ```

### 第 2 步：构造声明式 JSON 并执行 `dryRun: true` 预演

使用 `<<'EOF'` 单引号 Heredoc 通过 `--data-binary @-` 传参，彻底避免中文、引号或 `$` 被 Shell 意外展开：

```bash
[ -f ~/.config/ktab/agent.env ] && source ~/.config/ktab/agent.env

curl -sS -X POST "${KTAB_SERVER_URL%/}/api/ktab/agent/apply" \
  -H "Authorization: Bearer ${KTAB_AGENT_TOKEN}" \
  -H "Content-Type: application/json" \
  --data-binary @- <<'EOF'
{
  "mode": "merge",
  "dryRun": true,
  "groups": [
    {
      "name": "研发与运维",
      "accent": "#2563EB",
      "bookmarks": [
        {
          "title": "GitHub",
          "url": "https://github.com",
          "dockPinned": true
        },
        {
          "title": "无纸化业务平台",
          "url": "https://npl.example.com",
          "subtitle": "核心业务四环境入口",
          "brandSlug": "kubernetes",
          "dockPinned": true,
          "environments": [
            { "label": "本地", "tone": "cyan", "url": "http://localhost:5178", "note": "本机联调" },
            { "label": "测试", "tone": "violet", "url": "http://192.168.1.20:8080", "note": "SIT 内网" },
            { "label": "灰度", "tone": "amber", "url": "https://gray-npl.example.com", "note": "预发验证" },
            { "label": "生产", "tone": "emerald", "url": "https://npl.example.com", "note": "Lucky 反代" }
          ]
        }
      ]
    }
  ]
}
EOF
```

检查返回 JSON 中的 `ok: true`、`stats`（`groups` / `bookmarks` 的 `created`、`updated`、`deleted`、`unchanged`）及 `operations` 明细。

### 第 3 步：正式应用变更（`dryRun: false`）

预演结果符合用户意图后，将 `"dryRun": true` 改为 `"dryRun": false`（或省略 `dryRun`）再次执行上述 `curl` 命令；响应体中的 `workspace` 字段会直接返回更新后的最新工作台快照。

### 第 4 步：回读校验与中文汇报

必要时调用 `GET /api/ktab/agent/workspace?icons=none` 二次确认，并用中文向用户简明汇报：新增/更新/软删除的分组与节点名称、匹配到的品牌图标（或首字徽章）、多环境条目数及底部 Dock 固定状态。

---

## 四、高频场景纯 `curl` 载荷模板

### 4.1 往已有分组增量添加节点（不影响组内其余节点）

既可使用嵌套 `groups[].bookmarks`，也可直接使用顶层 `bookmarks`（指定 `group` 分组名；若分组不存在会自动创建）：

```json
{
  "mode": "merge",
  "bookmarks": [
    {
      "group": "NAS 自托管",
      "title": "Home Assistant",
      "url": "http://192.168.1.10:8123",
      "environments": [
        { "label": "内网", "tone": "cyan", "url": "http://192.168.1.10:8123", "note": "局域网直连" },
        { "label": "公网", "tone": "emerald", "url": "https://ha.example.com", "note": "Lucky HTTPS" }
      ]
    },
    {
      "group": "AI 大模型",
      "brandSlug": "deepseek"
    }
  ]
}
```

> 说明：
> - **自动图标匹配**：不传 `brandSlug` 时，服务端按域名、专属端口（如 `8123` → `home-assistant`、`8006` → `proxmox`、`5000` → `synology`）与标题词边界自动匹配 116 款内置官方彩色图标；未命中内置品牌的站点自动生成确定性 `L4 首字徽章`。
> - **预设快速创建**：若显式传入合法 `brandSlug`（如 `"deepseek"`），省略 `title` 与 `url` 时会自动补全该品牌的官方名称与默认 URL；若传入了未知的 `brandSlug`，接口会返回 `HTTP 400` 并提示相近可用 `slug`，绝不写入损坏图标。

### 4.2 无损重命名分组或节点、跨分组移动节点

```json
{
  "mode": "merge",
  "groups": [
    {
      "name": "旧分组名",
      "renameTo": "云原生运维",
      "accent": "#0EA5E9"
    }
  ],
  "bookmarks": [
    {
      "group": "云原生运维",
      "title": "旧节点标题",
      "renameTo": "Grafana 监控大盘"
    },
    {
      "id": "ktabbm000000001",
      "group": "云原生运维"
    }
  ]
}
```

> 说明：通过节点 15 位 `id` 搭配新的 `group` 名称即可将节点无损移动到新分组（自动保留原节点自定义图标、多环境与 Dock 固定状态）。`renameTo` 支持幂等重试。

### 4.3 管理底部悬浮 Dock 栏固定项

- **增量固定 / 取消固定（推荐，不影响既有 Dock 其它图标）**：
  ```json
  {
    "mode": "merge",
    "dockPin": ["GitHub", { "group": "研发与运维", "title": "无纸化业务平台" }],
    "dockUnpin": ["旧项目"]
  }
  ```
  （也可直接在单个节点对象上设置 `"dockPinned": true` 或 `"dockPinned": false`。）
- **全量指定 Dock 图标顺序**：仅当用户要求重排或重设整个 Dock 栏时传入顶层 `"dock": ["节点A", "节点B", "节点C"]`。

### 4.4 显式软删除指定节点或分组（Tombstone 同步）

```json
{
  "mode": "merge",
  "deleteBookmarks": [
    "ktabbm000000009",
    { "group": "研发与运维", "title": "已下线服务" }
  ],
  "deleteGroups": ["空临时分组"]
}
```

> 说明：所有删除均遵循 `ktab` Tombstone 软删除协议（写入 `deleted_at_ms` 与 `updated_at_ms` 并自动从 Dock 移除），多端离线/在线合并不会复活已删节点。工作台始终要求至少保留 1 个活跃分组；删除仍含活跃节点的分组默认会被 `HTTP 409` 拦截保护。

---

## 五、字段枚举与错误码处理参考

- **分组色标 `accent` 推荐值**：`#2563EB`（皇家蓝）、`#6366F1`（靛紫）、`#0EA5E9`（天青）、`#10B981`（翡翠绿）、`#F59E0B`（琥珀金）、`#F97316`（暖橙）、`#EC4899`（玫红）、`#0F172A`（曜石黑）。
- **多环境色系 `environments[].tone` 可选值**：
  - `emerald`（生产 / 正式 / 公网）
  - `amber`（灰度 / 预发）
  - `violet`（测试 / UAT / SIT）
  - `indigo`（开发 / Dev）
  - `cyan`（本地 / 内网 / 局域网）
  - `slate`（通用 / 灾备 / 文档）
  *（省略 `tone` 时服务端会根据 `label` 自动推断最匹配色系。）*
- **常见 HTTP 状态码处理**：
  - `400`：参数格式错误、非法伪协议 URL 或未知 `brandSlug` → 根据返回的中文 `message` 修正字段后重试；
  - `401`：令牌缺失、已吊销或已过期 → 提示用户在 `ktab`「设置 → 账号与安全」重新生成 Agent 访问令牌；
  - `403`：传入了不属于当前令牌账号的记录 `id`（跨用户隔离拦截） → 移除错误 `id` 或先调用 `GET /api/ktab/agent/workspace` 核对当前账号真实 ID；
  - `409`：触发非空分组删除保护（`NON_EMPTY_GROUP_PROTECTED`）、大规模删除熔断（`MASS_DELETE_CIRCUIT_BREAKER`）或同名歧义 → **严禁自动强推**，按提示补充精确 `group`/`id` 或将影响范围呈报用户确认。
