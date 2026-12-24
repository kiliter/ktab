// ktab 本地 AI Agent 访问令牌（API Token）管理与声明式工作台编排接口
// 注意：文件名不以 .pb.js 结尾，仅供 main.pb.js 在路由回调内动态 require 加载（满足 Goja VM 池隔离规范）。
"use strict";

const TOKEN_PREFIX_TAG = "ktab_pat_";
const MAX_TOKENS_PER_USER = 20;
const MAX_GROUPS_PER_APPLY = 50;
const MAX_BOOKMARKS_PER_APPLY = 500;
const MAX_DOCK_ITEMS = 16;
const FOLDER_GRID_KEY_PREFIX = "folder-item:";
const SORT_ORDER_STEP = 1000;

const AGENT_FAIL_PREFIX = "ktab_agent_fail:";
const AGENT_FAIL_INDEX_KEY = "ktab_agent_fail_idx";
const AGENT_FAIL_TTL_MS = 5 * 60 * 1000;
const MAX_AGENT_FAILURES = 20;

const GROUP_ACCENT_PALETTE = [
  "#2563EB",
  "#6366F1",
  "#0EA5E9",
  "#10B981",
  "#F59E0B",
  "#F97316",
  "#EC4899",
  "#0F172A",
];

const ACCENT_COLOR_PALETTE = [
  "#2563EB",
  "#0EA5E9",
  "#0D9488",
  "#10B981",
  "#6366F1",
  "#8B5CF6",
  "#EC4899",
  "#F59E0B",
  "#EF4444",
  "#0F172A",
];

const PROJECT_ENV_TONES = ["cyan", "indigo", "amber", "violet", "emerald", "slate"];
const VALID_ENV_TONE_MAP = {
  cyan: true,
  indigo: true,
  amber: true,
  violet: true,
  emerald: true,
  slate: true,
};

const PB_LIMITS = {
  tokenName: 80,
  groupName: 120,
  title: 200,
  subtitle: 240,
  url: 2048,
  envLabel: 32,
  envNote: 80,
};

// 与 packages/web/src/data/seedData.ts 严格对齐的完整默认配置，防止新建 user_settings 时丢失外观或搜索引擎字段
const DEFAULT_APPEARANCE = {
  wallpaperPreset: "custom",
  customWallpaperUrl: "/wallpapers/sunset-clouds.jpg",
  wallpaperBlur: 0,
  wallpaperScrim: 0.02,
  glassBlur: 5,
  glassOpacity: 0.16,
  haloIntensity: 0.34,
  gridColumns: 14,
  showClock: true,
  showSeconds: true,
  showCalendar: true,
  showGridOverlay: false,
  showBottomDock: true,
  dockBookmarkIds: [],
  compactCard: false,
  openInNewTab: true,
  autoFocusSearch: false,
  hoverIntensity: "vivid",
  defaultEngineId: "google",
};

const INITIAL_SEARCH_ENGINES = [
  {
    id: "google",
    name: "Google",
    iconSrc: "/brand-icons/google.svg",
    placeholder: "搜索 Google，或直接键入项目 / 环境名直达...",
    urlTemplate: "https://www.google.com/search?q=%s",
  },
  {
    id: "baidu",
    name: "百度",
    iconSrc: "/brand-icons/baidu.svg",
    placeholder: "百度一下，或实时检索工作台所有 Link...",
    urlTemplate: "https://www.baidu.com/s?wd=%s",
  },
  {
    id: "github",
    name: "GitHub",
    iconSrc: "/brand-icons/github.svg",
    placeholder: "在 GitHub 检索开源仓库、Issue 或代码...",
    urlTemplate: "https://github.com/search?q=%s",
  },
  {
    id: "bilibili",
    name: "B站",
    iconSrc: "/brand-icons/bilibili.svg",
    placeholder: "搜索 Bilibili 视频教程与技术分享...",
    urlTemplate: "https://search.bilibili.com/all?keyword=%s",
  },
];

function resolveLib(ctx) {
  return (ctx && ctx.lib) || require(__hooks + "/ktab_lib.js");
}

function resolveCatalog(ctx) {
  return (ctx && ctx.catalog) || require(__hooks + "/ktab_brand_catalog.js");
}

function clampText(val, maxLen) {
  const s = String(val == null ? "" : val).trim();
  return s.length <= maxLen ? s : s.slice(0, maxLen);
}

function normKey(val) {
  return String(val == null ? "" : val)
    .trim()
    .toLowerCase();
}

const DANGEROUS_SCHEME_RE =
  /^(?:javascript|vbscript|data|blob|file|about|chrome|chrome-extension|moz-extension|edge|mailto|tel|ftp|ws|wss):/i;
const NON_PORT_SCHEME_RE = /^(?!https?:\/\/)[a-z][a-z0-9+.-]*:(?!\d{1,5}(?:[/?#]|$))/i;
const PRIVATE_HOST_DEFAULT_HTTP_RE =
  /^(?:localhost|(?:127|10|192\.168)\.\d[\d.]*|172\.(?:1[6-9]|2\d|3[01])\.\d[\d.]*|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d[\d.]*|[a-z0-9-]+(?:\.local|\.lan|\.internal)?:\d{1,5})(?:[/?#]|$)/i;

/**
 * 归一化节点或环境 HTTP(S) URL：
 *  - 严格拦截 javascript: / data: / file: 等危险伪协议；
 *  - 支持公网域名与局域网 IP/单标签主机（未带协议时，内网 IP:端口 默认补 http://，公网域名默认补 https://）。
 */
function normalizeAgentHttpUrl(raw) {
  const trimmed = String(raw == null ? "" : raw).trim();
  if (!trimmed) return "";
  if (DANGEROUS_SCHEME_RE.test(trimmed) || NON_PORT_SCHEME_RE.test(trimmed)) {
    return "";
  }
  const schemeMatch = /^(https?):\/\//i.exec(trimmed);
  if (schemeMatch) {
    const rest = trimmed.slice(schemeMatch[0].length);
    if (!rest || /^[\s/?#]/.test(rest)) return "";
    return clampText(schemeMatch[1].toLowerCase() + "://" + rest, PB_LIMITS.url);
  }
  if (trimmed.startsWith("//")) {
    const rest = trimmed.slice(2);
    if (!rest || /^[\s/?#]/.test(rest)) return "";
    return clampText("https://" + rest, PB_LIMITS.url);
  }
  if (/^[\s/?#]/.test(trimmed)) return "";
  const defaultScheme = PRIVATE_HOST_DEFAULT_HTTP_RE.test(trimmed) ? "http://" : "https://";
  return clampText(defaultScheme + trimmed, PB_LIMITS.url);
}

function canonicalUrlForMatch(url) {
  const n = normalizeAgentHttpUrl(url);
  if (!n) return "";
  return n.replace(/\/+$/, "").toLowerCase();
}

function hashString32(input) {
  const s = String(input || "");
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function extractSimpleHostname(url) {
  const m = /^https?:\/\/([^/?#\s]+)/i.exec(String(url || "").trim());
  if (!m) return "";
  let host = m[1].toLowerCase();
  const atIdx = host.lastIndexOf("@");
  if (atIdx !== -1) host = host.slice(atIdx + 1);
  if (host.startsWith("[")) {
    const end = host.indexOf("]");
    return end !== -1 ? host.slice(1, end) : host;
  }
  const colon = host.indexOf(":");
  return colon !== -1 ? host.slice(0, colon) : host;
}

function deriveTitleFromUrl(url) {
  const host = extractSimpleHostname(url).replace(/^www\./, "");
  if (!host) return clampText(url, 24) || "Site";
  const first = host.split(".")[0] || host;
  return first.charAt(0).toUpperCase() + first.slice(1);
}

function deriveDeterministicBadge(title, url) {
  const cleanTitle = String(title || "")
    .trim()
    .replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "");
  let letters = "";
  if (cleanTitle) {
    letters = Array.from(cleanTitle).slice(0, 2).join("").toUpperCase();
  } else {
    const cleanHost = extractSimpleHostname(url)
      .replace(/^www\./, "")
      .replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "");
    letters = cleanHost ? Array.from(cleanHost).slice(0, 2).join("").toUpperCase() : "KT";
  }
  const seed = String(title || "").trim() || deriveTitleFromUrl(url) || "ktab";
  const accentColor =
    ACCENT_COLOR_PALETTE[hashString32(seed) % ACCENT_COLOR_PALETTE.length];
  return { letters, accentColor };
}

function inferEnvTone(label) {
  const l = normKey(label);
  if (/生产|正式|线上|公网|主站|prod|live/.test(l)) return "emerald";
  if (/灰度|预发|准生产|staging|stage|pre/.test(l)) return "amber";
  if (/测试|联调|sit|uat|qa|test/.test(l)) return "violet";
  if (/开发|dev/.test(l)) return "indigo";
  if (/本地|内网|局域网|local|lan/.test(l)) return "cyan";
  return "slate";
}

function parseJsonColumn(rec, fieldName, fallback) {
  try {
    // PocketBase Goja 红线（PIT-24）：严禁直接 rec.get(jsonField)，必须通过 rec.getString() 再 JSON.parse！
    const raw = String(rec.getString(fieldName) || "").trim();
    if (!raw || raw === "null") return fallback;
    const parsed = JSON.parse(raw);
    return parsed == null ? fallback : parsed;
  } catch (_) {
    return fallback;
  }
}

function extractHeader(e, name) {
  if (!e || !e.request || !e.request.header || typeof e.request.header.get !== "function") {
    return "";
  }
  return String(e.request.header.get(name) || "").trim();
}

function isLoopbackIp(ip) {
  const s = String(ip || "")
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
  if (!s || s === "local" || s === "localhost" || s === "::1") {
    return true;
  }
  return /^127\./.test(s) || /^::ffff:127\./.test(s);
}

function extractTrustedForwardedFirstIp(e) {
  const xff = extractHeader(e, "X-Forwarded-For");
  if (xff) {
    const first = clampText(xff.split(",")[0].trim(), 64);
    if (first && !isLoopbackIp(first)) return first;
  }
  const xri = clampText(extractHeader(e, "X-Real-IP"), 64);
  if (xri && !isLoopbackIp(xri)) return xri;
  return "";
}

function extractDirectIp(e) {
  try {
    if (e && typeof e.realIP === "function") {
      return clampText(String(e.realIP() || "").trim(), 64);
    }
  } catch (_) {}
  return "";
}

function extractClientIp(e) {
  const directIp = extractDirectIp(e);
  if (directIp && !isLoopbackIp(directIp)) {
    return directIp;
  }
  const forwardedIp = extractTrustedForwardedFirstIp(e);
  if (forwardedIp) return forwardedIp;
  return directIp || "local";
}

/**
 * 构建防爆破失败限流分桶键：
 * 当 e.realIP() 为本机回环（127.0.0.1 / ::1，典型宿主机 Lucky 反代至 127.0.0.1:8090 场景）时，
 * 优先使用反代透传的转发头首跳 IP；若无转发头或纯本机多 Agent 调用，则结合脱敏 Token SHA-256 前缀分桶，
 * 彻底避免单次错误令牌把同机反代的全部正常调用连坐封禁 5 分钟。
 */
function resolveAgentFailureBucket(e, rawToken, lib) {
  const directIp = extractDirectIp(e);
  if (directIp && !isLoopbackIp(directIp)) {
    return "ip:" + directIp;
  }
  const forwardedIp = extractTrustedForwardedFirstIp(e);
  if (forwardedIp) {
    return "xff:" + forwardedIp;
  }
  const loTag = directIp || "local";
  if (rawToken) {
    return "lo:" + loTag + ":" + lib.sha256Hex(rawToken).slice(0, 16);
  }
  return "lo:" + loTag + ":anon";
}

function extractQueryParam(e, key) {
  try {
    const info = e && e.requestInfo && e.requestInfo();
    if (info && info.query && info.query[key] !== undefined) {
      return String(info.query[key] || "");
    }
  } catch (_) {}
  try {
    const rawQuery = String((e && e.request && e.request.url && e.request.url.rawQuery) || "");
    if (rawQuery) {
      const pairs = rawQuery.split("&");
      for (let i = 0; i < pairs.length; i++) {
        const eq = pairs[i].indexOf("=");
        const k = eq >= 0 ? pairs[i].slice(0, eq) : pairs[i];
        if (decodeURIComponent(k) === key) {
          return eq >= 0 ? decodeURIComponent(pairs[i].slice(eq + 1)) : "";
        }
      }
    }
  } catch (_) {}
  return "";
}

function serializeAgentToken(rec, nowMs) {
  const expMs = Number(rec.getFloat("expires_at_ms") || 0);
  const now = nowMs || Date.now();
  return {
    id: rec.id,
    name: rec.getString("name") || "本地 AI Agent",
    tokenPrefix: rec.getString("token_prefix") || "",
    created: rec.getString("created") || "",
    lastUsedAt: rec.getString("last_used_at") || "",
    lastUsedIp: rec.getString("last_used_ip") || "",
    expiresAtMs: expMs > 0 ? expMs : 0,
    expired: expMs > 0 && now > expMs,
  };
}

function findUserRecords(app, collection, userId, sortExpr, maxLimit) {
  let list = [];
  try {
    list =
      app.findRecordsByFilter(
        collection,
        "user = {:uid}",
        sortExpr || "-created",
        maxLimit || 2000,
        0,
        { uid: userId }
      ) || [];
  } catch (_) {
    list = [];
  }
  // 二次显式校验 user === userId，构筑双层纵深用户隔离防线
  const owned = [];
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (r && r.getString("user") === userId) {
      owned.push(r);
    }
  }
  return owned;
}

function recordExistsGlobally(app, collection, id) {
  try {
    return Boolean(app.findRecordById(collection, id));
  } catch (_) {
    return false;
  }
}

// ============================================================================
// 一、设置页「账号与安全」Agent 访问令牌管理接口（基于当前登录用户 e.auth）
// ============================================================================

/**
 * GET /api/ktab/auth/agent-tokens（需用户登录）
 */
function handleListAgentTokens(e, ctx) {
  const lib = resolveLib(ctx);
  if (!e || !e.auth) {
    return lib.jsonError(e, 401, "请先登录账号");
  }
  const nowMs = Date.now();
  const list = findUserRecords(ctx.app, "agent_tokens", e.auth.id, "-created", 100);
  const tokens = list.map((rec) => serializeAgentToken(rec, nowMs));
  return e.json(200, { tokens });
}

/**
 * POST /api/ktab/auth/agent-tokens（需用户登录，仅在创建时一次性返回明文 token）
 */
function handleCreateAgentToken(e, ctx) {
  const lib = resolveLib(ctx);
  const { app, security, RecordCtor } = ctx;
  if (!e || !e.auth) {
    return lib.jsonError(e, 401, "请先登录账号");
  }

  const userId = e.auth.id;
  const existing = findUserRecords(app, "agent_tokens", userId, "-created", 100);
  if (existing.length >= MAX_TOKENS_PER_USER) {
    return lib.jsonError(
      e,
      400,
      "当前账号已创建 " +
        existing.length +
        " 个 Agent 访问令牌（上限 " +
        MAX_TOKENS_PER_USER +
        " 个），请先吊销不再使用的旧令牌"
    );
  }

  const body = lib.readBody(e);
  const rawName = String(body.name == null ? "" : body.name)
    .replace(/[\r\n\t]+/g, " ")
    .trim();
  const name = clampText(rawName || "本地 AI Agent", PB_LIMITS.tokenName);

  const nowMs = Date.now();
  let expiresAtMs = 0;
  if (
    body.expiresInDays !== undefined &&
    body.expiresInDays !== null &&
    body.expiresInDays !== "" &&
    Number(body.expiresInDays) !== 0
  ) {
    const days = Number(body.expiresInDays);
    if (!Number.isFinite(days) || days < 1 || days > 3650) {
      return lib.jsonError(e, 400, "令牌有效期天数需在 1 ~ 3650 天之间，或设为 0 表示永久有效");
    }
    expiresAtMs = nowMs + Math.round(days * 86400 * 1000);
  }

  const secretPart = security.randomString(40);
  const rawToken = TOKEN_PREFIX_TAG + secretPart;
  const tokenPrefix =
    TOKEN_PREFIX_TAG + secretPart.slice(0, 6) + "..." + secretPart.slice(-4);
  const tokenHash = lib.sha256Hex(rawToken);

  const col = app.findCollectionByNameOrId("agent_tokens");
  const rec = new RecordCtor(col);
  rec.set("user", userId);
  rec.set("name", name);
  rec.set("token_prefix", tokenPrefix);
  rec.set("token_hash", tokenHash);
  rec.set("last_used_at", "");
  rec.set("last_used_ip", "");
  rec.set("expires_at_ms", expiresAtMs);
  app.save(rec);

  return e.json(201, {
    token: rawToken,
    item: serializeAgentToken(rec, nowMs),
  });
}

/**
 * DELETE /api/ktab/auth/agent-tokens/{id}（需用户登录，严格仅允许吊销本人名下令牌）
 */
function handleRevokeAgentToken(e, ctx) {
  const lib = resolveLib(ctx);
  const { app } = ctx;
  if (!e || !e.auth) {
    return lib.jsonError(e, 401, "请先登录账号");
  }

  const targetId = String((e.request && e.request.pathValue("id")) || "").trim();
  if (!targetId) {
    return lib.jsonError(e, 400, "缺少要吊销的令牌 ID");
  }

  let rec = null;
  try {
    rec = app.findRecordById("agent_tokens", targetId);
  } catch (_) {
    rec = null;
  }

  // 跨用户隔离：若不存在或不属于当前用户，统一返回 404 不泄露他人记录存在性
  if (!rec || rec.getString("user") !== e.auth.id) {
    return lib.jsonError(e, 404, "目标访问令牌不存在或已吊销");
  }

  app.delete(rec);
  return e.json(200, { revoked: true, id: targetId });
}

// ============================================================================
// 二、Agent Bearer Token 独立鉴权器（最小权限 + 防爆破限流 + 用户绑定）
// ============================================================================

function checkAgentIpFailureLimit(store, ip, nowMs) {
  if (!store) return { blocked: false, count: 0 };
  try {
    const raw = store.get(AGENT_FAIL_PREFIX + ip);
    if (!raw) return { blocked: false, count: 0 };
    const parsed = JSON.parse(String(raw));
    if (!parsed || typeof parsed.exp !== "number" || parsed.exp <= nowMs) {
      store.remove(AGENT_FAIL_PREFIX + ip);
      return { blocked: false, count: 0 };
    }
    const count = Number(parsed.count || 0);
    return { blocked: count >= MAX_AGENT_FAILURES, count };
  } catch (_) {
    return { blocked: false, count: 0 };
  }
}

function recordAgentIpFailure(store, lib, ip, prevCount, nowMs) {
  if (!store) return;
  try {
    const exp = nowMs + AGENT_FAIL_TTL_MS;
    lib.trackBoundedStoreEntry(
      store,
      AGENT_FAIL_INDEX_KEY,
      AGENT_FAIL_PREFIX,
      ip,
      JSON.stringify({ count: prevCount + 1, exp }),
      exp,
      nowMs,
      256
    );
  } catch (_) {}
}

function clearAgentIpFailures(store, ip) {
  if (!store) return;
  try {
    store.remove(AGENT_FAIL_PREFIX + ip);
  } catch (_) {}
}

function extractRawAgentToken(e) {
  const authHeader = extractHeader(e, "Authorization");
  if (authHeader) {
    if (/^bearer\s+/i.test(authHeader)) {
      return authHeader.replace(/^bearer\s+/i, "").trim();
    }
    return authHeader.trim();
  }
  const altHeader = extractHeader(e, "X-Ktab-Agent-Token");
  if (altHeader) {
    return altHeader.replace(/^bearer\s+/i, "").trim();
  }
  return "";
}

function authenticateAgentRequest(e, ctx, forceTouch) {
  const lib = resolveLib(ctx);
  const { app } = ctx;
  const nowMs = Date.now();
  const clientIp = extractClientIp(e);
  const store = typeof app.store === "function" ? app.store() : null;

  const rawToken = extractRawAgentToken(e);
  if (!rawToken) {
    lib.jsonError(
      e,
      401,
      "缺少 Agent 访问令牌，请在请求头携带 Authorization: Bearer ktab_pat_..."
    );
    return null;
  }

  const failBucket = resolveAgentFailureBucket(e, rawToken, lib);
  const rl = checkAgentIpFailureLimit(store, failBucket, nowMs);
  if (rl.blocked) {
    lib.jsonError(e, 429, "无效访问令牌尝试次数过多，请 5 分钟后再试");
    return null;
  }

  if (
    !rawToken.startsWith(TOKEN_PREFIX_TAG) ||
    rawToken.length < 32 ||
    rawToken.length > 128 ||
    !/^ktab_pat_[A-Za-z0-9]+$/.test(rawToken)
  ) {
    recordAgentIpFailure(store, lib, failBucket, rl.count, nowMs);
    lib.jsonError(
      e,
      401,
      "无效的 Agent 访问令牌格式（仅接受以 ktab_pat_ 开头的专用访问令牌）"
    );
    return null;
  }

  const expectedHash = lib.sha256Hex(rawToken);
  const tokenRec = lib.findFirstOrNull(app, "agent_tokens", "token_hash", expectedHash);
  if (!tokenRec || !lib.constantTimeEqual(tokenRec.getString("token_hash"), expectedHash)) {
    recordAgentIpFailure(store, lib, failBucket, rl.count, nowMs);
    lib.jsonError(e, 401, "Agent 访问令牌无效或已被吊销");
    return null;
  }

  const expMs = Number(tokenRec.getFloat("expires_at_ms") || 0);
  if (expMs > 0 && nowMs > expMs) {
    lib.jsonError(
      e,
      401,
      "该 Agent 访问令牌已过期，请在 ktab「设置 → 账号与安全」重新生成"
    );
    return null;
  }

  const userId = tokenRec.getString("user");
  let userRec = null;
  try {
    userRec = userId ? app.findRecordById("users", userId) : null;
  } catch (_) {
    userRec = null;
  }
  if (!userRec) {
    lib.jsonError(e, 401, "令牌关联的用户账号不存在或已被移除");
    return null;
  }

  clearAgentIpFailures(store, failBucket);

  // 更新最近使用时间（GET 读取做 60 秒写入节流，降低高频读取对 SQLite WAL 的写放大）
  const prevUsedIso = tokenRec.getString("last_used_at") || "";
  const prevUsedMs = prevUsedIso ? Date.parse(prevUsedIso) : 0;
  if (forceTouch || !prevUsedMs || !Number.isFinite(prevUsedMs) || nowMs - prevUsedMs >= 60000) {
    try {
      tokenRec.set("last_used_at", new Date(nowMs).toISOString());
      tokenRec.set("last_used_ip", clampText(clientIp, 120));
      app.save(tokenRec);
    } catch (_) {
      // 审计字段更新异常不阻断主请求
    }
  }

  return {
    userRec,
    userId: userRec.id,
    tokenRec,
  };
}

// ============================================================================
// 三、工作台快照加载器与 GET /api/ktab/agent/workspace
// ============================================================================

function loadUserWorkspaceState(app, userId) {
  const allGroupRecs = findUserRecords(app, "groups", userId, "sort_order,created", 500);
  const allBookmarkRecs = findUserRecords(app, "bookmarks", userId, "sort_order,created", 5000);
  const settingsRecs = findUserRecords(app, "user_settings", userId, "-updated_at_ms", 5);
  const settingsRec = settingsRecs.length > 0 ? settingsRecs[0] : null;

  const userGroupsById = Object.create(null);
  const activeGroupRecs = [];
  for (let i = 0; i < allGroupRecs.length; i++) {
    const g = allGroupRecs[i];
    userGroupsById[g.id] = g;
    if (Number(g.getFloat("deleted_at_ms") || 0) <= 0) {
      activeGroupRecs.push(g);
    }
  }
  activeGroupRecs.sort((a, b) => {
    const diff = Number(a.getFloat("sort_order") || 0) - Number(b.getFloat("sort_order") || 0);
    if (diff !== 0) return diff;
    return String(a.getString("created") || "").localeCompare(
      String(b.getString("created") || "")
    );
  });

  const userBookmarksById = Object.create(null);
  const activeBookmarkRecs = [];
  for (let i = 0; i < allBookmarkRecs.length; i++) {
    const b = allBookmarkRecs[i];
    userBookmarksById[b.id] = b;
    if (Number(b.getFloat("deleted_at_ms") || 0) <= 0) {
      activeBookmarkRecs.push(b);
    }
  }
  activeBookmarkRecs.sort((a, b) => {
    const diff = Number(a.getFloat("sort_order") || 0) - Number(b.getFloat("sort_order") || 0);
    if (diff !== 0) return diff;
    return String(a.getString("created") || "").localeCompare(
      String(b.getString("created") || "")
    );
  });

  const rawAppearance = settingsRec
    ? parseJsonColumn(settingsRec, "appearance", {})
    : {};
  const appearance = Object.assign(
    {},
    DEFAULT_APPEARANCE,
    rawAppearance && typeof rawAppearance === "object" && !Array.isArray(rawAppearance)
      ? rawAppearance
      : {}
  );
  const rawEngines = settingsRec ? parseJsonColumn(settingsRec, "engines", null) : null;
  const engines = Array.isArray(rawEngines) ? rawEngines : INITIAL_SEARCH_ENGINES;

  const activeBmMap = Object.create(null);
  for (let i = 0; i < activeBookmarkRecs.length; i++) {
    activeBmMap[activeBookmarkRecs[i].id] = activeBookmarkRecs[i];
  }

  const rawDockIds = Array.isArray(appearance.dockBookmarkIds)
    ? appearance.dockBookmarkIds
    : [];
  const activeDockIds = [];
  const seenDock = Object.create(null);
  for (let i = 0; i < rawDockIds.length; i++) {
    const id = String(rawDockIds[i] || "").trim();
    if (id && activeBmMap[id] && !seenDock[id]) {
      seenDock[id] = true;
      activeDockIds.push(id);
    }
  }

  return {
    allGroupRecs,
    allBookmarkRecs,
    userGroupsById,
    userBookmarksById,
    activeGroupRecs,
    activeBookmarkRecs,
    activeBmMap,
    settingsRec,
    appearance,
    engines,
    activeDockIds,
  };
}

function buildWorkspaceResponsePayload(userRec, state, catalog, includeBrandIcons) {
  const activeGroupIdSet = Object.create(null);
  const groupNameById = Object.create(null);
  const groupBmCount = Object.create(null);
  for (let i = 0; i < state.activeGroupRecs.length; i++) {
    const g = state.activeGroupRecs[i];
    activeGroupIdSet[g.id] = true;
    groupNameById[g.id] = g.getString("name") || "";
    groupBmCount[g.id] = 0;
  }
  for (let i = 0; i < state.activeBookmarkRecs.length; i++) {
    const gid = state.activeBookmarkRecs[i].getString("group_id");
    if (groupBmCount[gid] !== undefined) {
      groupBmCount[gid] += 1;
    }
  }

  const dockPinSet = Object.create(null);
  for (let i = 0; i < state.activeDockIds.length; i++) {
    dockPinSet[state.activeDockIds[i]] = true;
  }

  // 解析存活分组下的只读文件夹列表及 bookmark -> folderId 归属映射
  const rawFolders = Array.isArray(state.appearance.folders)
    ? state.appearance.folders
    : [];
  const validRawFolders = [];
  const seenFolderId = Object.create(null);
  for (let i = 0; i < rawFolders.length; i++) {
    const f = rawFolders[i];
    if (!f || typeof f !== "object" || Array.isArray(f)) continue;
    const fid = String(f.id || "").trim();
    const fgid = String(f.groupId || "").trim();
    if (!fid || !activeGroupIdSet[fgid] || seenFolderId[fid]) continue;
    seenFolderId[fid] = true;
    validRawFolders.push(f);
  }
  validRawFolders.sort(
    (a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0)
  );

  const bmFolderIdById = Object.create(null);
  const folders = [];
  for (let i = 0; i < validRawFolders.length; i++) {
    const f = validRawFolders[i];
    const fid = String(f.id || "").trim();
    const fgid = String(f.groupId || "").trim();
    const rawBmIds = Array.isArray(f.bookmarkIds) ? f.bookmarkIds : [];
    const validBmIds = [];
    for (let k = 0; k < rawBmIds.length; k++) {
      const bmId = String(rawBmIds[k] || "").trim();
      if (!bmId || bmFolderIdById[bmId]) continue;
      const bmRec = state.activeBmMap[bmId];
      if (bmRec && bmRec.getString("group_id") === fgid) {
        bmFolderIdById[bmId] = fid;
        validBmIds.push(bmId);
      }
    }
    folders.push({
      id: fid,
      groupId: fgid,
      groupName: groupNameById[fgid] || "",
      title: String(f.title || ""),
      cols: Number(f.cols || 4),
      rows: Number(f.rows || 4),
      accent: String(f.accent || "crimson"),
      bookmarkIds: validBmIds,
      bookmarkCount: validBmIds.length,
      sortOrder: Number(f.sortOrder || 1000),
      updatedAtMs: Number(f.updatedAtMs || 0),
    });
  }

  const groups = state.activeGroupRecs.map((g) => ({
    id: g.id,
    name: g.getString("name") || "",
    accent: g.getString("accent") || "#2563EB",
    wallpaperUrl: g.getString("wallpaper_url") || "",
    hasCustomWallpaperFile: Boolean(g.getString("wallpaper_file")),
    sortOrder: Number(g.getFloat("sort_order") || 1000),
    updatedAtMs: Number(g.getFloat("updated_at_ms") || 0),
    bookmarkCount: groupBmCount[g.id] || 0,
  }));

  const bookmarks = state.activeBookmarkRecs.map((b) => {
    const gid = b.getString("group_id") || "";
    const parsedEnvs = parseJsonColumn(b, "environments", []);
    const environments = Array.isArray(parsedEnvs) ? parsedEnvs : [];
    const iconFile = b.getString("icon_file") || "";
    return {
      id: b.id,
      groupId: gid,
      groupName: groupNameById[gid] || "",
      folderId: bmFolderIdById[b.id] || null,
      title: b.getString("title") || "",
      url: b.getString("url") || "",
      subtitle: b.getString("subtitle") || "",
      environments,
      iconType: b.getString("icon_type") || (iconFile ? "uploaded" : "brand"),
      iconValue: b.getString("icon_value") || "",
      hasUploadedIconFile: Boolean(iconFile),
      accentColor: b.getString("accent_color") || "#2563EB",
      sourceTag: b.getString("source_tag") || "L1 品牌库",
      dockPinned: Boolean(dockPinSet[b.id]),
      sortOrder: Number(b.getFloat("sort_order") || 1000),
      updatedAtMs: Number(b.getFloat("updated_at_ms") || 0),
    };
  });

  const bmSummaryById = Object.create(null);
  for (let i = 0; i < bookmarks.length; i++) {
    bmSummaryById[bookmarks[i].id] = bookmarks[i];
  }

  const dockItems = [];
  for (let i = 0; i < state.activeDockIds.length; i++) {
    const bm = bmSummaryById[state.activeDockIds[i]];
    if (bm) {
      dockItems.push({
        id: bm.id,
        title: bm.title,
        groupId: bm.groupId,
        groupName: bm.groupName,
        url: bm.url,
        iconType: bm.iconType,
        iconValue: bm.iconValue,
      });
    }
  }

  const payload = {
    user: {
      id: userRec.id,
      email: userRec.getString("email") || "",
      name:
        userRec.getString("name") ||
        (userRec.getString("email") || "").split("@")[0] ||
        "User",
    },
    summary: {
      groupCount: groups.length,
      folderCount: folders.length,
      bookmarkCount: bookmarks.length,
      dockCount: state.activeDockIds.length,
      brandIconCount: catalog.BRAND_ICONS.length,
    },
    groups,
    folders,
    bookmarks,
    dock: {
      showBottomDock: state.appearance.showBottomDock !== false,
      bookmarkIds: state.activeDockIds,
      items: dockItems,
    },
    palettes: {
      groupAccents: GROUP_ACCENT_PALETTE,
      envTones: PROJECT_ENV_TONES,
    },
  };

  if (includeBrandIcons) {
    payload.brandCategories = catalog.BRAND_ICON_CATEGORIES;
    payload.brandIcons = catalog.BRAND_ICONS.map((item) => ({
      slug: item.slug,
      name: item.name,
      category: item.category,
      src: item.src,
      defaultUrl: item.defaultUrl,
      accent: item.accent,
      keywords: item.keywords,
    }));
  }

  return payload;
}

/**
 * GET /api/ktab/agent/workspace（基于 ktab_pat_ 令牌鉴权，支持 ?icons=none 精简响应）
 */
function handleAgentGetWorkspace(e, ctx) {
  const auth = authenticateAgentRequest(e, ctx, false);
  if (!auth) return;

  const catalog = resolveCatalog(ctx);
  const iconsParam = normKey(extractQueryParam(e, "icons"));
  const includeBrandIcons = iconsParam !== "none" && iconsParam !== "0" && iconsParam !== "false";

  const state = loadUserWorkspaceState(ctx.app, auth.userId);
  return e.json(
    200,
    buildWorkspaceResponsePayload(auth.userRec, state, catalog, includeBrandIcons)
  );
}

// ============================================================================
// 四、声明式幂等编排与多重防误删引擎 POST /api/ktab/agent/apply
// ============================================================================

function normalizeEnvironmentsList(rawEnvs, existingEnvs, security, lib) {
  if (!Array.isArray(rawEnvs)) {
    return { ok: false, error: "environments 字段必须是数组" };
  }
  if (rawEnvs.length > 16) {
    return { ok: false, error: "单个节点最多配置 16 个多环境入口" };
  }

  const prevList = Array.isArray(existingEnvs) ? existingEnvs : [];
  const usedIds = Object.create(null);
  const normalized = [];

  for (let i = 0; i < rawEnvs.length; i++) {
    const item = rawEnvs[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, error: "environments[" + i + "] 必须是对象" };
    }
    const cleanUrl = normalizeAgentHttpUrl(item.url);
    if (!cleanUrl) {
      return {
        ok: false,
        error:
          "environments[" +
          i +
          "] 缺少合法的 http:// 或 https:// 地址（收到：" +
          String(item.url || "") +
          "）",
      };
    }
    const label = clampText(item.label || "环境 " + (i + 1), PB_LIMITS.envLabel);
    const rawTone = normKey(item.tone);
    const tone = VALID_ENV_TONE_MAP[rawTone] ? rawTone : inferEnvTone(label);
    const note = clampText(item.note || "", PB_LIMITS.envNote);

    let envId = String(item.id || "").trim();
    if (!envId) {
      for (let p = 0; p < prevList.length; p++) {
        const prev = prevList[p];
        if (!prev || !prev.id || usedIds[prev.id]) continue;
        if (
          normKey(prev.label) === normKey(label) ||
          canonicalUrlForMatch(prev.url) === canonicalUrlForMatch(cleanUrl)
        ) {
          envId = String(prev.id);
          break;
        }
      }
    }
    if (!envId || usedIds[envId]) {
      envId = "env_" + lib.generatePbId(security).slice(0, 10);
    }
    usedIds[envId] = true;

    const entry = {
      id: envId,
      label,
      tone,
      url: cleanUrl,
    };
    if (note) {
      entry.note = note;
    }
    normalized.push(entry);
  }

  return { ok: true, environments: normalized };
}

function resolveBookmarkIconConfig(params) {
  const { bInput, title, url, existingRec, catalog } = params;
  const explicitSlugRaw =
    bInput.brandSlug !== undefined
      ? String(bInput.brandSlug || "").trim().toLowerCase()
      : bInput.iconType === "brand" && bInput.iconValue
      ? String(bInput.iconValue || "").trim().toLowerCase()
      : "";

  // 1. 显式指定内置品牌图标 slug：校验合法性并给出候选提示，杜绝 404 坏图落库
  if (explicitSlugRaw) {
    const brand = catalog.getBrandIconBySlug(explicitSlugRaw);
    if (!brand) {
      const candidates = catalog
        .searchBrandIcons(explicitSlugRaw, "all")
        .slice(0, 5)
        .map((c) => c.slug);
      const hint =
        candidates.length > 0
          ? "，相近可用 slug：" + candidates.join(", ")
          : "（可先调用 GET /api/ktab/agent/workspace 查看 brandIcons 列表，或省略 brandSlug 交由服务端自动匹配）";
      return {
        ok: false,
        error: "未知的内置品牌图标 slug「" + explicitSlugRaw + "」" + hint,
      };
    }
    return {
      ok: true,
      iconType: "brand",
      iconValue: brand.slug,
      accentColor: clampText(bInput.accentColor || brand.accent, 32),
      sourceTag: "L1 品牌库",
      clearIconFile: true,
    };
  }

  // 2. 显式要求使用 L4 首字徽章
  if (bInput.iconType === "letter") {
    const badge = deriveDeterministicBadge(title, url);
    const customLetters = clampText(bInput.iconValue || "", 4).toUpperCase();
    return {
      ok: true,
      iconType: "letter",
      iconValue: customLetters || badge.letters,
      accentColor: clampText(bInput.accentColor || badge.accentColor, 32),
      sourceTag: "L4 首字徽章",
      clearIconFile: true,
    };
  }

  // 3. 更新已有节点且未显式覆盖图标时：严格保护用户已上传/抓取的高清 WebP 图标及未改 URL 的原图标
  if (existingRec && bInput.recomputeIcon !== true) {
    const existingIconFile = existingRec.getString("icon_file") || "";
    const existingIconType = existingRec.getString("icon_type") || "";
    const existingIconValue = existingRec.getString("icon_value") || "";
    const urlUnchanged =
      canonicalUrlForMatch(existingRec.getString("url")) === canonicalUrlForMatch(url);

    if (
      existingIconFile ||
      existingIconType === "uploaded" ||
      (urlUnchanged && existingIconType && (existingIconValue || existingIconFile))
    ) {
      return {
        ok: true,
        iconType: existingIconType || (existingIconFile ? "uploaded" : "brand"),
        iconValue: existingIconValue,
        accentColor: clampText(
          bInput.accentColor || existingRec.getString("accent_color") || "#2563EB",
          32
        ),
        sourceTag: existingRec.getString("source_tag") || "L1 品牌库",
        clearIconFile: false,
      };
    }
  }

  // 4. 自动执行词边界安全 L1 品牌库匹配（URL 优先，未命中则联合标题匹配），兜底 L4 首字徽章
  const matched =
    catalog.matchBrandIcon(url) || catalog.matchBrandIcon(url + " " + title);
  if (matched) {
    return {
      ok: true,
      iconType: "brand",
      iconValue: matched.slug,
      accentColor: clampText(bInput.accentColor || matched.accent, 32),
      sourceTag: "L1 品牌库",
      clearIconFile: false,
    };
  }

  const badge = deriveDeterministicBadge(title, url);
  return {
    ok: true,
    iconType: "letter",
    iconValue: badge.letters,
    accentColor: clampText(bInput.accentColor || badge.accentColor, 32),
    sourceTag: "L4 首字徽章",
    clearIconFile: false,
  };
}

function areEnvironmentsEqual(a, b) {
  const listA = Array.isArray(a) ? a : [];
  const listB = Array.isArray(b) ? b : [];
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i++) {
    const ea = listA[i] || {};
    const eb = listB[i] || {};
    if (
      String(ea.id || "") !== String(eb.id || "") ||
      String(ea.label || "") !== String(eb.label || "") ||
      String(ea.tone || "") !== String(eb.tone || "") ||
      String(ea.url || "") !== String(eb.url || "") ||
      String(ea.note || "") !== String(eb.note || "")
    ) {
      return false;
    }
  }
  return true;
}

function areStringArraysEqual(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * POST /api/ktab/agent/apply
 *
 * 多层防数据损毁机制（Anti-Wipe Architecture）：
 *  1. 强制用户隔离：仅读写当前令牌所属 userId 的数据，遇到不属于该用户的 ID 直接 403 拒绝；
 *  2. 默认安全合并（mode="merge"）：未在请求中列出的分组、节点、自定义上传图标、自定义壁纸与 Dock 固定项 100% 原样保留；
 *  3. Tombstone 防复活合规：软删除统一写 deleted_at_ms = nowMs & updated_at_ms = nowMs，新建项一律分配新 15 位 PB ID；
 *  4. 非空分组删除拦截：删除仍含活跃节点的分组必须显式传 cascadeDeleteBookmarks: true；
 *  5. 最后分组保护：严禁将工作台活跃分组删至 0 个；
 *  6. 大规模隐式清理熔断器：在 mode="sync" 或 pruneBookmarks=true 下，若隐式软删除 >= 3 个节点、>= 50% 现有节点或含节点的分组，
 *     未显式携带 confirmMassDelete: true 时一律在落库前 HTTP 409 熔断并返回影响预览；
 *  7. 全量前置校验 + 事务原子提交（或 dryRun: true 零写入预演）：任一参数错误则 0 条写入。
 */
function handleAgentApply(e, ctx) {
  const auth = authenticateAgentRequest(e, ctx, true);
  if (!auth) return;

  const lib = resolveLib(ctx);
  const catalog = resolveCatalog(ctx);
  const { app, security, RecordCtor } = ctx;
  const body = lib.readBody(e);

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return lib.jsonError(e, 400, "请求体必须是 JSON 对象");
  }

  const rawMode = normKey(body.mode || "merge");
  if (rawMode !== "merge" && rawMode !== "sync") {
    return lib.jsonError(
      e,
      400,
      "不支持的 mode「" + String(body.mode) + "」，仅支持 \"merge\"（默认安全增量幂等）或 \"sync\"（全量声明式收敛）"
    );
  }
  const isSyncMode = rawMode === "sync";
  const dryRun = body.dryRun === true;
  const cascadeDeleteBookmarks = body.cascadeDeleteBookmarks === true;
  const confirmMassDelete = body.confirmMassDelete === true;
  const nowMs = Date.now();

  if (body.groups !== undefined && !Array.isArray(body.groups)) {
    return lib.jsonError(e, 400, "groups 字段必须是数组");
  }
  if (body.bookmarks !== undefined && !Array.isArray(body.bookmarks)) {
    return lib.jsonError(e, 400, "bookmarks 字段必须是数组");
  }

  const inputGroups = Array.isArray(body.groups) ? body.groups : [];
  const inputTopBookmarks = Array.isArray(body.bookmarks) ? body.bookmarks : [];
  const inputDeleteGroups = Array.isArray(body.deleteGroups) ? body.deleteGroups : [];
  const inputDeleteBookmarks = Array.isArray(body.deleteBookmarks) ? body.deleteBookmarks : [];

  if (isSyncMode && inputGroups.length === 0) {
    return lib.jsonError(
      e,
      400,
      "安全拦截：sync 全量收敛模式下必须提供非空的 groups 数组，严禁通过空数组清空整个工作台"
    );
  }
  if (inputGroups.length > MAX_GROUPS_PER_APPLY) {
    return lib.jsonError(e, 400, "单次请求最多编排 " + MAX_GROUPS_PER_APPLY + " 个分组");
  }

  const state = loadUserWorkspaceState(app, auth.userId);

  // 构建当前用户活跃分组状态表（先加载全部既有活跃分组，再叠加变更计划）
  const plannedGroupsById = Object.create(null);
  const plannedGroupOrder = [];
  let maxGroupSortOrder = 0;

  for (let i = 0; i < state.activeGroupRecs.length; i++) {
    const rec = state.activeGroupRecs[i];
    const sortOrder = Number(rec.getFloat("sort_order") || (i + 1) * SORT_ORDER_STEP);
    if (sortOrder > maxGroupSortOrder) maxGroupSortOrder = sortOrder;
    const entry = {
      id: rec.id,
      existingRec: rec,
      action: "unchanged", // "create" | "update" | "delete" | "unchanged"
      deleteSource: "", // "explicit" | "sync"
      pruneBookmarks: false,
      name: rec.getString("name") || "未命名分组",
      accent: rec.getString("accent") || "#2563EB",
      wallpaperUrl: rec.getString("wallpaper_url") || "",
      sortOrder,
      touchedInInput: false,
    };
    plannedGroupsById[rec.id] = entry;
    plannedGroupOrder.push(entry);
  }

  function findPlannedActiveGroupByName(name) {
    const key = normKey(name);
    if (!key) return null;
    for (let i = 0; i < plannedGroupOrder.length; i++) {
      const g = plannedGroupOrder[i];
      if (g.action !== "delete" && normKey(g.name) === key) {
        return g;
      }
    }
    return null;
  }

  // 收集嵌套在 groups[].bookmarks 中的书签指令
  const flattenedBookmarks = [];

  // 第一阶段：解析 groups[]（新建 / 更新 / 组内显式 _delete）
  for (let i = 0; i < inputGroups.length; i++) {
    const gIn = inputGroups[i];
    if (!gIn || typeof gIn !== "object" || Array.isArray(gIn)) {
      return lib.jsonError(e, 400, "groups[" + i + "] 必须是对象");
    }

    const explicitId = gIn.id !== undefined && gIn.id !== null ? String(gIn.id).trim() : "";
    if (explicitId) {
      if (!lib.isValidPbId(explicitId)) {
        return lib.jsonError(
          e,
          400,
          "groups[" +
            i +
            "].id「" +
            explicitId +
            "」格式无效：PocketBase ID 必须为 15 位小写字母或数字，新建分组请省略 id"
        );
      }
      const ownedRec = state.userGroupsById[explicitId];
      if (!ownedRec && recordExistsGlobally(app, "groups", explicitId)) {
        return lib.jsonError(
          e,
          403,
          "安全拦截：分组 ID「" + explicitId + "」不属于当前令牌所属账号"
        );
      }
      if (ownedRec && Number(ownedRec.getFloat("deleted_at_ms") || 0) > 0) {
        if (gIn._delete === true) {
          continue;
        }
        return lib.jsonError(
          e,
          409,
          "分组 ID「" +
            explicitId +
            "」已被软删除（Tombstone 防复活保护），如需重新创建同名分组请省略 id 字段"
        );
      }
    }

    let targetGroup = explicitId ? plannedGroupsById[explicitId] || null : null;
    if (!targetGroup && gIn.name) {
      targetGroup = findPlannedActiveGroupByName(gIn.name);
    }
    if (!targetGroup && typeof gIn.renameTo === "string" && gIn.renameTo.trim()) {
      targetGroup = findPlannedActiveGroupByName(gIn.renameTo);
    }

    if (gIn._delete === true) {
      if (targetGroup && targetGroup.action !== "delete") {
        targetGroup.action = "delete";
        targetGroup.deleteSource = "explicit";
        targetGroup.touchedInInput = true;
      }
      continue;
    }

    const desiredNameRaw =
      typeof gIn.renameTo === "string" && gIn.renameTo.trim()
        ? gIn.renameTo
        : gIn.name || (targetGroup ? targetGroup.name : "");
    const cleanName = clampText(desiredNameRaw, PB_LIMITS.groupName);
    if (!cleanName) {
      return lib.jsonError(e, 400, "groups[" + i + "] 缺少有效的分组名称 name");
    }

    if (targetGroup) {
      targetGroup.touchedInInput = true;
      const nextAccent =
        typeof gIn.accent === "string" && gIn.accent.trim()
          ? clampText(gIn.accent, 32)
          : targetGroup.accent;
      const nextWallpaperUrl =
        typeof gIn.wallpaperUrl === "string"
          ? clampText(gIn.wallpaperUrl, PB_LIMITS.url)
          : targetGroup.wallpaperUrl;
      const nextSortOrder =
        typeof gIn.sortOrder === "number" && Number.isFinite(gIn.sortOrder)
          ? gIn.sortOrder
          : body.reorderGroups === true
          ? (i + 1) * SORT_ORDER_STEP
          : targetGroup.sortOrder;

      if (
        targetGroup.action !== "create" &&
        (cleanName !== targetGroup.name ||
          nextAccent !== targetGroup.accent ||
          nextWallpaperUrl !== targetGroup.wallpaperUrl ||
          nextSortOrder !== targetGroup.sortOrder)
      ) {
        targetGroup.action = "update";
      }
      targetGroup.name = cleanName;
      targetGroup.accent = nextAccent;
      targetGroup.wallpaperUrl = nextWallpaperUrl;
      targetGroup.sortOrder = nextSortOrder;
      if (gIn.pruneBookmarks === true) {
        targetGroup.pruneBookmarks = true;
      }
    } else {
      let newId = explicitId;
      while (!newId || state.userGroupsById[newId] || plannedGroupsById[newId] || recordExistsGlobally(app, "groups", newId)) {
        newId = lib.generatePbId(security);
      }
      maxGroupSortOrder =
        typeof gIn.sortOrder === "number" && Number.isFinite(gIn.sortOrder)
          ? Math.max(maxGroupSortOrder, gIn.sortOrder)
          : maxGroupSortOrder + SORT_ORDER_STEP;
      const nextSort =
        typeof gIn.sortOrder === "number" && Number.isFinite(gIn.sortOrder)
          ? gIn.sortOrder
          : body.reorderGroups === true
          ? (i + 1) * SORT_ORDER_STEP
          : maxGroupSortOrder;
      const accent =
        typeof gIn.accent === "string" && gIn.accent.trim()
          ? clampText(gIn.accent, 32)
          : GROUP_ACCENT_PALETTE[plannedGroupOrder.length % GROUP_ACCENT_PALETTE.length];
      const wallpaperUrl =
        typeof gIn.wallpaperUrl === "string" && gIn.wallpaperUrl.trim()
          ? clampText(gIn.wallpaperUrl, PB_LIMITS.url)
          : "/wallpapers/sunset-clouds.jpg";

      targetGroup = {
        id: newId,
        existingRec: null,
        action: "create",
        deleteSource: "",
        pruneBookmarks: gIn.pruneBookmarks === true,
        name: cleanName,
        accent,
        wallpaperUrl,
        sortOrder: nextSort,
        touchedInInput: true,
      };
      plannedGroupsById[newId] = targetGroup;
      plannedGroupOrder.push(targetGroup);
    }

    if (gIn.bookmarks !== undefined) {
      if (!Array.isArray(gIn.bookmarks)) {
        return lib.jsonError(e, 400, "分组「" + targetGroup.name + "」的 bookmarks 必须是数组");
      }
      for (let bIdx = 0; bIdx < gIn.bookmarks.length; bIdx++) {
        const nested = gIn.bookmarks[bIdx];
        if (!nested || typeof nested !== "object" || Array.isArray(nested)) {
          return lib.jsonError(
            e,
            400,
            "分组「" + targetGroup.name + "」的 bookmarks[" + bIdx + "] 必须是对象"
          );
        }
        flattenedBookmarks.push(
          Object.assign({}, nested, {
            __resolvedGroupId: targetGroup.id,
            __groupScopedIndex: bIdx,
          })
        );
      }
    }
  }

  // 处理 deleteGroups[] 显式删除指令
  for (let i = 0; i < inputDeleteGroups.length; i++) {
    const ref = inputDeleteGroups[i];
    const refStr =
      typeof ref === "string"
        ? ref.trim()
        : ref && typeof ref === "object"
        ? String(ref.id || ref.name || "").trim()
        : "";
    if (!refStr) continue;
    const g = plannedGroupsById[refStr] || findPlannedActiveGroupByName(refStr);
    if (g && g.action !== "delete" && g.existingRec) {
      g.action = "delete";
      g.deleteSource = "explicit";
    }
  }

  // sync 模式下，未出现在 groups[] 中的既有分组计划软删除
  if (isSyncMode) {
    for (let i = 0; i < plannedGroupOrder.length; i++) {
      const g = plannedGroupOrder[i];
      if (!g.touchedInInput && g.existingRec && g.action !== "delete") {
        g.action = "delete";
        g.deleteSource = "sync";
      }
    }
  }

  // 追加顶层 bookmarks[]
  for (let i = 0; i < inputTopBookmarks.length; i++) {
    const bmIn = inputTopBookmarks[i];
    if (!bmIn || typeof bmIn !== "object" || Array.isArray(bmIn)) {
      return lib.jsonError(e, 400, "bookmarks[" + i + "] 必须是对象");
    }
    flattenedBookmarks.push(bmIn);
  }

  if (flattenedBookmarks.length > MAX_BOOKMARKS_PER_APPLY) {
    return lib.jsonError(
      e,
      400,
      "单次请求最多编排 " + MAX_BOOKMARKS_PER_APPLY + " 个节点"
    );
  }

  // 构建当前用户活跃书签计划表
  const plannedBookmarksById = Object.create(null);
  const plannedBookmarkOrder = [];
  const maxBmSortByGroup = Object.create(null);

  for (let i = 0; i < state.activeBookmarkRecs.length; i++) {
    const rec = state.activeBookmarkRecs[i];
    const gid = rec.getString("group_id") || "";
    const sortOrder = Number(rec.getFloat("sort_order") || (i + 1) * SORT_ORDER_STEP);
    if (!maxBmSortByGroup[gid] || sortOrder > maxBmSortByGroup[gid]) {
      maxBmSortByGroup[gid] = sortOrder;
    }
    const existingEnvs = parseJsonColumn(rec, "environments", []);
    const entry = {
      id: rec.id,
      existingRec: rec,
      action: "unchanged", // "create" | "update" | "delete" | "unchanged"
      deleteSource: "", // "explicit" | "sync" | "cascade"
      groupId: gid,
      title: rec.getString("title") || "",
      url: rec.getString("url") || "",
      subtitle: rec.getString("subtitle") || "",
      environments: Array.isArray(existingEnvs) ? existingEnvs : [],
      iconType: rec.getString("icon_type") || (rec.getString("icon_file") ? "uploaded" : "brand"),
      iconValue: rec.getString("icon_value") || "",
      clearIconFile: false,
      accentColor: rec.getString("accent_color") || "#2563EB",
      sourceTag: rec.getString("source_tag") || "L1 品牌库",
      sortOrder,
      touchedInInput: false,
      dockPinDirective: undefined, // true | false | undefined
    };
    plannedBookmarksById[rec.id] = entry;
    plannedBookmarkOrder.push(entry);
  }

  function resolveTargetGroupForBookmark(bIn, existingEntry) {
    if (bIn.__resolvedGroupId && plannedGroupsById[bIn.__resolvedGroupId]) {
      return plannedGroupsById[bIn.__resolvedGroupId];
    }
    if (bIn.groupId !== undefined && bIn.groupId !== null && String(bIn.groupId).trim()) {
      const gid = String(bIn.groupId).trim();
      const hit = plannedGroupsById[gid];
      if (!hit || hit.action === "delete") return null;
      return hit;
    }
    const groupNameRef = String(bIn.group || bIn.groupName || "").trim();
    if (groupNameRef) {
      const byName = findPlannedActiveGroupByName(groupNameRef);
      if (byName) return byName;
      // 若顶层 bookmarks 指定了尚不存在的新分组名且 allowAutoCreateGroup !== false，自动建组避免报错
      if (bIn._delete !== true && bIn.allowAutoCreateGroup !== false) {
        let newGid = lib.generatePbId(security);
        while (state.userGroupsById[newGid] || plannedGroupsById[newGid] || recordExistsGlobally(app, "groups", newGid)) {
          newGid = lib.generatePbId(security);
        }
        maxGroupSortOrder += SORT_ORDER_STEP;
        const autoGrp = {
          id: newGid,
          existingRec: null,
          action: "create",
          deleteSource: "",
          pruneBookmarks: false,
          name: clampText(groupNameRef, PB_LIMITS.groupName),
          accent: GROUP_ACCENT_PALETTE[plannedGroupOrder.length % GROUP_ACCENT_PALETTE.length],
          wallpaperUrl: "/wallpapers/sunset-clouds.jpg",
          sortOrder: maxGroupSortOrder,
          touchedInInput: true,
        };
        plannedGroupsById[newGid] = autoGrp;
        plannedGroupOrder.push(autoGrp);
        return autoGrp;
      }
      return null;
    }
    if (existingEntry && plannedGroupsById[existingEntry.groupId] && plannedGroupsById[existingEntry.groupId].action !== "delete") {
      return plannedGroupsById[existingEntry.groupId];
    }
    // 兜底：若当前用户仅有一个活跃分组，默认归入该分组；若账号尚无任何分组，自动初始化「常用工作台」
    const activeGrps = plannedGroupOrder.filter((g) => g.action !== "delete");
    if (activeGrps.length === 1) return activeGrps[0];
    if (activeGrps.length === 0 && bIn._delete !== true && bIn.allowAutoCreateGroup !== false) {
      let defGid = lib.generatePbId(security);
      while (state.userGroupsById[defGid] || plannedGroupsById[defGid] || recordExistsGlobally(app, "groups", defGid)) {
        defGid = lib.generatePbId(security);
      }
      maxGroupSortOrder += SORT_ORDER_STEP;
      const defGrp = {
        id: defGid,
        existingRec: null,
        action: "create",
        deleteSource: "",
        pruneBookmarks: false,
        name: "常用工作台",
        accent: "#2563EB",
        wallpaperUrl: "/wallpapers/sunset-clouds.jpg",
        sortOrder: maxGroupSortOrder,
        touchedInInput: true,
      };
      plannedGroupsById[defGid] = defGrp;
      plannedGroupOrder.push(defGrp);
      return defGrp;
    }
    return null;
  }

  function findUnclaimedBookmarkInGroup(groupId, matchTitle, matchUrl, allowDuplicateUrl) {
    const tKey = normKey(matchTitle);
    if (tKey) {
      for (let i = 0; i < plannedBookmarkOrder.length; i++) {
        const bm = plannedBookmarkOrder[i];
        if (
          bm.existingRec &&
          !bm.touchedInInput &&
          bm.action !== "delete" &&
          bm.groupId === groupId &&
          normKey(bm.title) === tKey
        ) {
          return bm;
        }
      }
    }
    const uKey = canonicalUrlForMatch(matchUrl);
    if (uKey && !allowDuplicateUrl) {
      for (let i = 0; i < plannedBookmarkOrder.length; i++) {
        const bm = plannedBookmarkOrder[i];
        if (
          bm.existingRec &&
          !bm.touchedInInput &&
          bm.action !== "delete" &&
          bm.groupId === groupId &&
          canonicalUrlForMatch(bm.url) === uKey
        ) {
          return bm;
        }
      }
    }
    return null;
  }

  // 第二阶段：解析所有书签（新建 / 更新 / 移动分组 / 多环境 / 自动品牌图标 / 显式 _delete）
  for (let i = 0; i < flattenedBookmarks.length; i++) {
    const bIn = flattenedBookmarks[i];
    const explicitId = bIn.id !== undefined && bIn.id !== null ? String(bIn.id).trim() : "";

    if (explicitId) {
      if (!lib.isValidPbId(explicitId)) {
        return lib.jsonError(
          e,
          400,
          "节点 id「" +
            explicitId +
            "」格式无效：PocketBase ID 必须为 15 位小写字母或数字，新建节点请省略 id"
        );
      }
      const ownedBm = state.userBookmarksById[explicitId];
      if (!ownedBm && recordExistsGlobally(app, "bookmarks", explicitId)) {
        return lib.jsonError(
          e,
          403,
          "安全拦截：节点 ID「" + explicitId + "」不属于当前令牌所属账号"
        );
      }
      if (ownedBm && Number(ownedBm.getFloat("deleted_at_ms") || 0) > 0) {
        if (bIn._delete === true) {
          continue;
        }
        return lib.jsonError(
          e,
          409,
          "节点 ID「" +
            explicitId +
            "」已被软删除（Tombstone 防复活保护），如需重新创建请省略 id 字段"
        );
      }
    }

    let existingEntry = explicitId ? plannedBookmarksById[explicitId] || null : null;
    const targetGrp = resolveTargetGroupForBookmark(bIn, existingEntry);

    if (bIn._delete === true) {
      if (!existingEntry && targetGrp) {
        existingEntry = findUnclaimedBookmarkInGroup(
          targetGrp.id,
          bIn.title,
          bIn.url,
          false
        );
      }
      if (!existingEntry && bIn.title) {
        const matches = plannedBookmarkOrder.filter(
          (bm) => bm.action !== "delete" && normKey(bm.title) === normKey(bIn.title)
        );
        if (matches.length === 1) existingEntry = matches[0];
        else if (matches.length > 1) {
          return lib.jsonError(
            e,
            409,
            "存在多个同名节点「" + bIn.title + "」，删除时请指定 group 或精确 id"
          );
        }
      }
      if (existingEntry && existingEntry.existingRec && existingEntry.action !== "delete") {
        existingEntry.action = "delete";
        existingEntry.deleteSource = "explicit";
        existingEntry.touchedInInput = true;
      }
      continue;
    }

    if (!targetGrp || targetGrp.action === "delete") {
      return lib.jsonError(
        e,
        400,
        "节点「" +
          String(bIn.title || bIn.url || "#" + (i + 1)) +
          "」未指定有效的目标分组（请传 group 分组名称或将其嵌套在 groups[].bookmarks 内）"
      );
    }

    // 预解析品牌预设以便支持仅传 brandSlug 自动补全默认标题和默认链接
    const presetBrand = bIn.brandSlug
      ? catalog.getBrandIconBySlug(String(bIn.brandSlug).trim().toLowerCase())
      : null;

    if (!existingEntry) {
      const lookupUrl =
        bIn.url ||
        (Array.isArray(bIn.environments) && bIn.environments[0] && bIn.environments[0].url) ||
        (presetBrand ? presetBrand.defaultUrl : "");
      existingEntry = findUnclaimedBookmarkInGroup(
        targetGrp.id,
        bIn.title || (presetBrand ? presetBrand.name : ""),
        lookupUrl,
        bIn.allowDuplicateUrl === true
      );
      if (!existingEntry && typeof bIn.renameTo === "string" && bIn.renameTo.trim()) {
        existingEntry = findUnclaimedBookmarkInGroup(
          targetGrp.id,
          bIn.renameTo,
          lookupUrl,
          bIn.allowDuplicateUrl === true
        );
      }
    }

    // 规范化 environments（若省略则保留既有节点的多环境配置）
    let nextEnvs = existingEntry ? existingEntry.environments : [];
    if (bIn.environments !== undefined) {
      const envRes = normalizeEnvironmentsList(
        bIn.environments,
        existingEntry ? existingEntry.environments : [],
        security,
        lib
      );
      if (!envRes.ok) {
        return lib.jsonError(
          e,
          400,
          "节点「" + String(bIn.title || bIn.url || "#" + (i + 1)) + "」多环境配置错误：" + envRes.error
        );
      }
      nextEnvs = envRes.environments;
    }

    const rawPrimaryUrl =
      bIn.url !== undefined && String(bIn.url).trim()
        ? bIn.url
        : existingEntry && existingEntry.url
        ? existingEntry.url
        : nextEnvs.length > 0
        ? nextEnvs[0].url
        : presetBrand
        ? presetBrand.defaultUrl
        : "";
    const cleanUrl = normalizeAgentHttpUrl(rawPrimaryUrl);
    if (!cleanUrl) {
      return lib.jsonError(
        e,
        400,
        "节点「" +
          String(bIn.title || "#" + (i + 1)) +
          "」缺少合法的 http:// 或 https:// 地址"
      );
    }

    const desiredTitleRaw =
      typeof bIn.renameTo === "string" && bIn.renameTo.trim()
        ? bIn.renameTo
        : typeof bIn.title === "string" && bIn.title.trim()
        ? bIn.title
        : existingEntry && existingEntry.title
        ? existingEntry.title
        : presetBrand
        ? presetBrand.name
        : deriveTitleFromUrl(cleanUrl);
    const cleanTitle = clampText(desiredTitleRaw, PB_LIMITS.title);

    const nextSubtitle =
      bIn.subtitle !== undefined
        ? clampText(bIn.subtitle, PB_LIMITS.subtitle)
        : existingEntry
        ? existingEntry.subtitle
        : "";

    const iconRes = resolveBookmarkIconConfig({
      bInput: bIn,
      title: cleanTitle,
      url: cleanUrl,
      existingRec: existingEntry ? existingEntry.existingRec : null,
      catalog,
    });
    if (!iconRes.ok) {
      return lib.jsonError(e, 400, iconRes.error);
    }

    const dockPinDirective =
      typeof bIn.dockPinned === "boolean" ? bIn.dockPinned : undefined;

    if (existingEntry) {
      existingEntry.touchedInInput = true;
      let nextSortOrder = existingEntry.sortOrder;
      if (typeof bIn.sortOrder === "number" && Number.isFinite(bIn.sortOrder)) {
        nextSortOrder = bIn.sortOrder;
      } else if (
        body.reorderBookmarks === true &&
        typeof bIn.__groupScopedIndex === "number"
      ) {
        nextSortOrder = (bIn.__groupScopedIndex + 1) * SORT_ORDER_STEP;
      } else if (existingEntry.groupId !== targetGrp.id) {
        // 跨分组移动节点时，默认排到新分组末尾
        const nextMax = (maxBmSortByGroup[targetGrp.id] || 0) + SORT_ORDER_STEP;
        maxBmSortByGroup[targetGrp.id] = nextMax;
        nextSortOrder = nextMax;
      }

      const changed =
        existingEntry.action === "create" ||
        existingEntry.groupId !== targetGrp.id ||
        existingEntry.title !== cleanTitle ||
        existingEntry.url !== cleanUrl ||
        existingEntry.subtitle !== nextSubtitle ||
        !areEnvironmentsEqual(existingEntry.environments, nextEnvs) ||
        existingEntry.iconType !== iconRes.iconType ||
        existingEntry.iconValue !== iconRes.iconValue ||
        Boolean(iconRes.clearIconFile && existingEntry.existingRec && existingEntry.existingRec.getString("icon_file")) ||
        existingEntry.accentColor !== iconRes.accentColor ||
        existingEntry.sourceTag !== iconRes.sourceTag ||
        existingEntry.sortOrder !== nextSortOrder;

      if (changed && existingEntry.action !== "create") {
        existingEntry.action = "update";
      }
      existingEntry.groupId = targetGrp.id;
      existingEntry.title = cleanTitle;
      existingEntry.url = cleanUrl;
      existingEntry.subtitle = nextSubtitle;
      existingEntry.environments = nextEnvs;
      existingEntry.iconType = iconRes.iconType;
      existingEntry.iconValue = iconRes.iconValue;
      existingEntry.clearIconFile = Boolean(iconRes.clearIconFile);
      existingEntry.accentColor = iconRes.accentColor;
      existingEntry.sourceTag = iconRes.sourceTag;
      existingEntry.sortOrder = nextSortOrder;
      if (dockPinDirective !== undefined) {
        existingEntry.dockPinDirective = dockPinDirective;
      }
    } else {
      let newBmId = explicitId;
      while (
        !newBmId ||
        state.userBookmarksById[newBmId] ||
        plannedBookmarksById[newBmId] ||
        recordExistsGlobally(app, "bookmarks", newBmId)
      ) {
        newBmId = lib.generatePbId(security);
      }

      const nextMax =
        typeof bIn.sortOrder === "number" && Number.isFinite(bIn.sortOrder)
          ? Math.max(maxBmSortByGroup[targetGrp.id] || 0, bIn.sortOrder)
          : (maxBmSortByGroup[targetGrp.id] || 0) + SORT_ORDER_STEP;
      maxBmSortByGroup[targetGrp.id] = nextMax;
      const nextSortOrder =
        typeof bIn.sortOrder === "number" && Number.isFinite(bIn.sortOrder)
          ? bIn.sortOrder
          : body.reorderBookmarks === true && typeof bIn.__groupScopedIndex === "number"
          ? (bIn.__groupScopedIndex + 1) * SORT_ORDER_STEP
          : nextMax;

      const createdEntry = {
        id: newBmId,
        existingRec: null,
        action: "create",
        deleteSource: "",
        groupId: targetGrp.id,
        title: cleanTitle,
        url: cleanUrl,
        subtitle: nextSubtitle,
        environments: nextEnvs,
        iconType: iconRes.iconType,
        iconValue: iconRes.iconValue,
        clearIconFile: false,
        accentColor: iconRes.accentColor,
        sourceTag: iconRes.sourceTag,
        sortOrder: nextSortOrder,
        touchedInInput: true,
        dockPinDirective,
      };
      plannedBookmarksById[newBmId] = createdEntry;
      plannedBookmarkOrder.push(createdEntry);
    }
  }

  // 处理 deleteBookmarks[] 显式软删除指令
  for (let i = 0; i < inputDeleteBookmarks.length; i++) {
    const ref = inputDeleteBookmarks[i];
    let hit = null;
    if (typeof ref === "string") {
      const key = ref.trim();
      if (!key) continue;
      hit = plannedBookmarksById[key] || null;
      if (!hit) {
        const matches = plannedBookmarkOrder.filter(
          (bm) =>
            bm.action !== "delete" &&
            (normKey(bm.title) === normKey(key) ||
              canonicalUrlForMatch(bm.url) === canonicalUrlForMatch(key))
        );
        if (matches.length === 1) hit = matches[0];
        else if (matches.length > 1) {
          return lib.jsonError(
            e,
            409,
            "deleteBookmarks 中的「" + key + "」匹配到多个节点，请改传精确 id 或 { group, title }"
          );
        }
      }
    } else if (ref && typeof ref === "object") {
      if (ref.id && plannedBookmarksById[String(ref.id).trim()]) {
        hit = plannedBookmarksById[String(ref.id).trim()];
      } else {
        const grp = ref.groupId
          ? plannedGroupsById[String(ref.groupId).trim()]
          : ref.group || ref.groupName
          ? findPlannedActiveGroupByName(ref.group || ref.groupName)
          : null;
        const matches = plannedBookmarkOrder.filter((bm) => {
          if (bm.action === "delete") return false;
          if (grp && bm.groupId !== grp.id) return false;
          if (ref.title && normKey(bm.title) === normKey(ref.title)) return true;
          if (ref.url && canonicalUrlForMatch(bm.url) === canonicalUrlForMatch(ref.url)) return true;
          return false;
        });
        if (matches.length === 1) hit = matches[0];
        else if (matches.length > 1) {
          return lib.jsonError(
            e,
            409,
            "deleteBookmarks 匹配到多个节点，请补充精确 id 或 group"
          );
        }
      }
    }
    if (hit && hit.existingRec && hit.action !== "delete") {
      hit.action = "delete";
      hit.deleteSource = "explicit";
      hit.touchedInInput = true;
    }
  }

  // 处理 sync 模式或单组 pruneBookmarks=true 的隐式节点收敛
  for (let i = 0; i < plannedBookmarkOrder.length; i++) {
    const bm = plannedBookmarkOrder[i];
    if (!bm.existingRec || bm.action === "delete" || bm.touchedInInput) continue;
    const parentGrp = plannedGroupsById[bm.groupId];
    if (isSyncMode || (parentGrp && parentGrp.pruneBookmarks)) {
      bm.action = "delete";
      bm.deleteSource = "sync";
    }
  }

  // ==========================================================================
  // 第三阶段：提交前数据防毁门禁（最后分组保护 + 非空分组保护 + 大规模清理熔断器）
  // ==========================================================================

  const remainingActiveGroups = plannedGroupOrder.filter((g) => g.action !== "delete");
  if (remainingActiveGroups.length === 0) {
    return lib.jsonError(
      e,
      409,
      "安全拦截：工作台至少需要保留 1 个活跃分组，禁止删除全部空间分组"
    );
  }

  // 检查被删分组下是否仍挂有未被移走/未被删的活跃节点
  for (let i = 0; i < plannedGroupOrder.length; i++) {
    const g = plannedGroupOrder[i];
    if (g.action !== "delete") continue;
    const attachedActiveBms = plannedBookmarkOrder.filter(
      (bm) => bm.groupId === g.id && bm.action !== "delete"
    );
    if (attachedActiveBms.length > 0) {
      if (!cascadeDeleteBookmarks) {
        return lib.jsonError(
          e,
          409,
          "安全拦截：分组「" +
            g.name +
            "」下仍有 " +
            attachedActiveBms.length +
            " 个活跃节点，为防止误删已拒绝操作。请先将节点移至其他分组，或在确认删除整组节点时显式传入 cascadeDeleteBookmarks: true",
          {
            code: "NON_EMPTY_GROUP_PROTECTED",
            group: { id: g.id, name: g.name },
            activeBookmarkCount: attachedActiveBms.length,
            sampleBookmarks: attachedActiveBms.slice(0, 10).map((b) => ({
              id: b.id,
              title: b.title,
              url: b.url,
            })),
          }
        );
      }
      for (let k = 0; k < attachedActiveBms.length; k++) {
        if (attachedActiveBms[k].existingRec) {
          attachedActiveBms[k].action = "delete";
          attachedActiveBms[k].deleteSource =
            g.deleteSource === "sync" ? "sync" : "cascade";
        }
      }
    }
  }

  // 大规模隐式清理熔断器（防 AI Agent 误传 mode: "sync" 局部列表一次性清空用户工作台）
  const implicitDeletedGroups = plannedGroupOrder.filter(
    (g) => g.action === "delete" && g.deleteSource === "sync"
  );
  const implicitDeletedBookmarks = plannedBookmarkOrder.filter(
    (bm) => bm.action === "delete" && bm.deleteSource === "sync"
  );
  const existingBmTotal = state.activeBookmarkRecs.length;

  const triggersMassDeleteBreaker =
    !confirmMassDelete &&
    (implicitDeletedBookmarks.length >= 3 ||
      (existingBmTotal >= 2 &&
        implicitDeletedBookmarks.length > 0 &&
        implicitDeletedBookmarks.length * 2 >= existingBmTotal) ||
      implicitDeletedGroups.some((g) =>
        state.activeBookmarkRecs.some((b) => b.getString("group_id") === g.id)
      ));

  if (triggersMassDeleteBreaker) {
    return lib.jsonError(
      e,
      409,
      "防误删熔断拦截：本次 sync/prune 收敛将隐式软删除 " +
        implicitDeletedGroups.length +
        " 个分组与 " +
        implicitDeletedBookmarks.length +
        " 个现有节点。若仅需增量新增或修改，请改用默认 mode: \"merge\"；若用户已明确授权全量覆盖清理，请先用 dryRun: true 核对后再显式传入 confirmMassDelete: true",
      {
        code: "MASS_DELETE_CIRCUIT_BREAKER",
        impactPreview: {
          existingBookmarkCount: existingBmTotal,
          wouldDeleteGroupCount: implicitDeletedGroups.length,
          wouldDeleteBookmarkCount: implicitDeletedBookmarks.length,
          wouldDeleteGroups: implicitDeletedGroups.map((g) => ({
            id: g.id,
            name: g.name,
          })),
          wouldDeleteBookmarks: implicitDeletedBookmarks.slice(0, 30).map((b) => ({
            id: b.id,
            title: b.title,
            url: b.url,
          })),
        },
      }
    );
  }

  // ==========================================================================
  // 第四阶段：解析悬浮底部 Dock 固定列表（零破坏合并）
  // ==========================================================================

  function resolveActiveBookmarkRef(ref, labelForError) {
    if (typeof ref === "string") {
      const key = ref.trim();
      if (!key) return { ok: false, error: labelForError + " 中包含空引用" };
      const byId = plannedBookmarksById[key];
      if (byId && byId.action !== "delete") {
        return { ok: true, id: byId.id };
      }
      const matches = plannedBookmarkOrder.filter(
        (bm) =>
          bm.action !== "delete" &&
          (normKey(bm.title) === normKey(key) ||
            canonicalUrlForMatch(bm.url) === canonicalUrlForMatch(key))
      );
      if (matches.length === 1) return { ok: true, id: matches[0].id };
      if (matches.length > 1) {
        return {
          ok: false,
          error:
            labelForError +
            " 中的「" +
            key +
            "」匹配到多个同名节点，请改用 { \"group\": \"分组名\", \"title\": \"" +
            key +
            "\" } 或精确 id",
        };
      }
      return {
        ok: false,
        error: labelForError + " 未找到匹配的活跃节点「" + key + "」",
      };
    }

    if (ref && typeof ref === "object" && !Array.isArray(ref)) {
      if (ref.id) {
        const hit = plannedBookmarksById[String(ref.id).trim()];
        if (hit && hit.action !== "delete") return { ok: true, id: hit.id };
        return {
          ok: false,
          error: labelForError + " 未找到活跃节点 ID「" + String(ref.id) + "」",
        };
      }
      const grp = ref.groupId
        ? plannedGroupsById[String(ref.groupId).trim()]
        : ref.group || ref.groupName
        ? findPlannedActiveGroupByName(ref.group || ref.groupName)
        : null;
      const matches = plannedBookmarkOrder.filter((bm) => {
        if (bm.action === "delete") return false;
        if (grp && bm.groupId !== grp.id) return false;
        if (ref.title && normKey(bm.title) === normKey(ref.title)) return true;
        if (ref.url && canonicalUrlForMatch(bm.url) === canonicalUrlForMatch(ref.url)) return true;
        return false;
      });
      if (matches.length === 1) return { ok: true, id: matches[0].id };
      if (matches.length > 1) {
        return { ok: false, error: labelForError + " 匹配到多个节点，请补充 group 或 id" };
      }
      return {
        ok: false,
        error:
          labelForError +
          " 未找到匹配节点「" +
          String(ref.title || ref.url || "") +
          "」",
      };
    }

    return { ok: false, error: labelForError + " 元素格式无效" };
  }

  let nextDockIds = state.activeDockIds.slice();

  // 若显式传入顶层 dock 数组，则以该声明式有序列表作为新的 Dock 基线
  if (body.dock !== undefined) {
    if (!Array.isArray(body.dock)) {
      return lib.jsonError(e, 400, "dock 字段必须是数组（或使用 dockPin / dockUnpin 增量增减）");
    }
    nextDockIds = [];
    for (let i = 0; i < body.dock.length; i++) {
      const resolved = resolveActiveBookmarkRef(body.dock[i], "dock[" + i + "]");
      if (!resolved.ok) return lib.jsonError(e, 400, resolved.error);
      if (nextDockIds.indexOf(resolved.id) === -1) {
        nextDockIds.push(resolved.id);
      }
    }
  }

  // 应用每个节点上的 dockPinned: true / false 声明
  for (let i = 0; i < plannedBookmarkOrder.length; i++) {
    const bm = plannedBookmarkOrder[i];
    if (bm.action === "delete") continue;
    if (bm.dockPinDirective === true) {
      if (nextDockIds.indexOf(bm.id) === -1) nextDockIds.push(bm.id);
    } else if (bm.dockPinDirective === false) {
      nextDockIds = nextDockIds.filter((id) => id !== bm.id);
    }
  }

  // 应用增量 dockPin[] 与 dockUnpin[]
  if (body.dockPin !== undefined) {
    if (!Array.isArray(body.dockPin)) {
      return lib.jsonError(e, 400, "dockPin 字段必须是数组");
    }
    for (let i = 0; i < body.dockPin.length; i++) {
      const resolved = resolveActiveBookmarkRef(body.dockPin[i], "dockPin[" + i + "]");
      if (!resolved.ok) return lib.jsonError(e, 400, resolved.error);
      if (nextDockIds.indexOf(resolved.id) === -1) {
        nextDockIds.push(resolved.id);
      }
    }
  }

  if (body.dockUnpin !== undefined) {
    if (!Array.isArray(body.dockUnpin)) {
      return lib.jsonError(e, 400, "dockUnpin 字段必须是数组");
    }
    for (let i = 0; i < body.dockUnpin.length; i++) {
      const ref = body.dockUnpin[i];
      if (typeof ref === "string" && plannedBookmarksById[ref.trim()]) {
        nextDockIds = nextDockIds.filter((id) => id !== ref.trim());
        continue;
      }
      const resolved = resolveActiveBookmarkRef(ref, "dockUnpin[" + i + "]");
      if (resolved.ok) {
        nextDockIds = nextDockIds.filter((id) => id !== resolved.id);
      }
    }
  }

  // 自动剔除本次已被软删除的节点 ID
  nextDockIds = nextDockIds.filter((id) => {
    const bm = plannedBookmarksById[id];
    return Boolean(bm && bm.action !== "delete");
  });

  // 对齐前端底部 Dock 16 项上限
  if (nextDockIds.length > MAX_DOCK_ITEMS) {
    return lib.jsonError(
      e,
      400,
      "底部 Dock 栏最多固定 " +
        MAX_DOCK_ITEMS +
        " 个 Link（当前请求合并后共 " +
        nextDockIds.length +
        " 个），请先通过 dockUnpin 取消部分固定项"
    );
  }

  const showBottomDockChanged =
    typeof body.showBottomDock === "boolean" &&
    body.showBottomDock !== Boolean(state.appearance.showBottomDock);
  const dockChanged =
    !areStringArraysEqual(state.activeDockIds, nextDockIds) || showBottomDockChanged;

  // 同步清洗 user_settings.appearance 中的 folders 与 gridPositions（跨分支兼容）：
  // ① 移除已软删分组下的 WorkspaceFolder 及其 gridPositions['folder-item:' + folder.id]
  // ② 从存活 folders[].bookmarkIds 移除已软删或当前 bm.groupId !== folder.groupId 的 Link ID
  // ③ 从 gridPositions 移除已软删、本次跨分组变更了 groupId 或正处于某个文件夹内的 bm.id
  const survivingGroupSet = Object.create(null);
  for (let i = 0; i < plannedGroupOrder.length; i++) {
    if (plannedGroupOrder[i].action !== "delete") {
      survivingGroupSet[plannedGroupOrder[i].id] = true;
    }
  }

  const survivingBmById = Object.create(null);
  const movedGroupBmSet = Object.create(null);
  for (let i = 0; i < plannedBookmarkOrder.length; i++) {
    const bm = plannedBookmarkOrder[i];
    if (bm.action !== "delete") {
      survivingBmById[bm.id] = bm;
      if (bm.existingRec && bm.existingRec.getString("group_id") !== bm.groupId) {
        movedGroupBmSet[bm.id] = true;
      }
    }
  }

  let foldersChanged = false;
  let nextFolders = state.appearance.folders;
  const survivingFolderSet = Object.create(null);
  const removedFolderSet = Object.create(null);
  const inFolderBmSet = Object.create(null);

  if (Array.isArray(state.appearance.folders)) {
    const cleanedFolders = [];
    for (let i = 0; i < state.appearance.folders.length; i++) {
      const f = state.appearance.folders[i];
      if (!f || typeof f !== "object" || Array.isArray(f)) {
        foldersChanged = true;
        continue;
      }
      const fid = String(f.id || "").trim();
      const fgid = String(f.groupId || "").trim();
      if (!fid || !survivingGroupSet[fgid]) {
        if (fid) removedFolderSet[fid] = true;
        foldersChanged = true;
        continue;
      }
      survivingFolderSet[fid] = true;
      const prevBmIds = Array.isArray(f.bookmarkIds) ? f.bookmarkIds : [];
      const cleanBmIds = [];
      for (let k = 0; k < prevBmIds.length; k++) {
        const bmId = String(prevBmIds[k] || "").trim();
        if (!bmId || inFolderBmSet[bmId]) continue;
        const hitBm = survivingBmById[bmId];
        if (hitBm && hitBm.groupId === fgid) {
          inFolderBmSet[bmId] = true;
          cleanBmIds.push(bmId);
        }
      }
      if (!Array.isArray(f.bookmarkIds) || !areStringArraysEqual(prevBmIds, cleanBmIds)) {
        foldersChanged = true;
        cleanedFolders.push(
          Object.assign({}, f, {
            bookmarkIds: cleanBmIds,
            updatedAtMs: nowMs,
          })
        );
      } else {
        cleanedFolders.push(f);
      }
    }
    if (foldersChanged) {
      nextFolders = cleanedFolders;
    }
  }

  let gridPositionsChanged = false;
  let nextGridPositions = state.appearance.gridPositions;
  const rawGridPositions = state.appearance.gridPositions;

  if (
    rawGridPositions &&
    typeof rawGridPositions === "object" &&
    !Array.isArray(rawGridPositions)
  ) {
    const cleanedGridPositions = {};
    const gridKeys = Object.keys(rawGridPositions);
    for (let i = 0; i < gridKeys.length; i++) {
      const key = gridKeys[i];
      if (key.indexOf(FOLDER_GRID_KEY_PREFIX) === 0) {
        const fid = key.slice(FOLDER_GRID_KEY_PREFIX.length);
        if (removedFolderSet[fid] || !survivingFolderSet[fid]) {
          gridPositionsChanged = true;
          continue;
        }
        cleanedGridPositions[key] = rawGridPositions[key];
      } else {
        if (
          !survivingBmById[key] ||
          movedGroupBmSet[key] ||
          inFolderBmSet[key]
        ) {
          gridPositionsChanged = true;
          continue;
        }
        cleanedGridPositions[key] = rawGridPositions[key];
      }
    }
    if (gridPositionsChanged) {
      nextGridPositions = cleanedGridPositions;
    }
  }

  const settingsChanged = dockChanged || foldersChanged || gridPositionsChanged;

  // 汇总统计与变更明细
  const groupStats = { created: 0, updated: 0, deleted: 0, unchanged: 0 };
  const bookmarkStats = { created: 0, updated: 0, deleted: 0, unchanged: 0 };
  const operations = [];

  for (let i = 0; i < plannedGroupOrder.length; i++) {
    const g = plannedGroupOrder[i];
    if (g.action === "create") {
      groupStats.created += 1;
      operations.push({ entity: "group", action: "create", id: g.id, name: g.name });
    } else if (g.action === "update") {
      groupStats.updated += 1;
      operations.push({ entity: "group", action: "update", id: g.id, name: g.name });
    } else if (g.action === "delete") {
      groupStats.deleted += 1;
      operations.push({ entity: "group", action: "soft_delete", id: g.id, name: g.name });
    } else {
      groupStats.unchanged += 1;
    }
  }

  for (let i = 0; i < plannedBookmarkOrder.length; i++) {
    const bm = plannedBookmarkOrder[i];
    const grpName =
      (plannedGroupsById[bm.groupId] && plannedGroupsById[bm.groupId].name) || "";
    if (bm.action === "create") {
      bookmarkStats.created += 1;
      operations.push({
        entity: "bookmark",
        action: "create",
        id: bm.id,
        groupId: bm.groupId,
        groupName: grpName,
        title: bm.title,
        url: bm.url,
        iconType: bm.iconType,
        iconValue: bm.iconValue,
      });
    } else if (bm.action === "update") {
      bookmarkStats.updated += 1;
      operations.push({
        entity: "bookmark",
        action: "update",
        id: bm.id,
        groupId: bm.groupId,
        groupName: grpName,
        title: bm.title,
        url: bm.url,
        iconType: bm.iconType,
        iconValue: bm.iconValue,
      });
    } else if (bm.action === "delete") {
      bookmarkStats.deleted += 1;
      operations.push({
        entity: "bookmark",
        action: "soft_delete",
        id: bm.id,
        groupId: bm.groupId,
        groupName: grpName,
        title: bm.title,
      });
    } else {
      bookmarkStats.unchanged += 1;
    }
  }

  const hasAnyWrite =
    groupStats.created > 0 ||
    groupStats.updated > 0 ||
    groupStats.deleted > 0 ||
    bookmarkStats.created > 0 ||
    bookmarkStats.updated > 0 ||
    bookmarkStats.deleted > 0 ||
    settingsChanged;

  // dryRun 预演模式：零数据库写入直接返回完整变更计划
  if (dryRun) {
    return e.json(200, {
      ok: true,
      dryRun: true,
      mode: rawMode,
      changed: hasAnyWrite,
      appliedAtMs: nowMs,
      stats: {
        groups: groupStats,
        bookmarks: bookmarkStats,
        dockChanged,
        foldersChanged,
        gridPositionsChanged,
        dockBeforeCount: state.activeDockIds.length,
        dockAfterCount: nextDockIds.length,
      },
      dockBookmarkIds: nextDockIds,
      operations,
    });
  }

  // 第五阶段：原子持久化落库（自动触发 PocketBase SSE 实时同步给所有已打开的浏览器标签页）
  if (hasAnyWrite) {
    const commitWrites = (targetApp) => {
      const groupsCol = targetApp.findCollectionByNameOrId("groups");
      const bookmarksCol = targetApp.findCollectionByNameOrId("bookmarks");

      for (let i = 0; i < plannedGroupOrder.length; i++) {
        const g = plannedGroupOrder[i];
        if (g.action === "unchanged") continue;

        if (g.action === "delete" && g.existingRec) {
          g.existingRec.set("deleted_at_ms", nowMs);
          g.existingRec.set("updated_at_ms", nowMs);
          targetApp.save(g.existingRec);
          continue;
        }

        const rec = g.existingRec || new RecordCtor(groupsCol);
        if (!g.existingRec) {
          rec.set("id", g.id);
          rec.set("user", auth.userId);
        }
        rec.set("name", g.name);
        rec.set("accent", g.accent);
        rec.set("wallpaper_url", g.wallpaperUrl);
        rec.set("sort_order", g.sortOrder);
        rec.set("updated_at_ms", nowMs);
        rec.set("deleted_at_ms", 0);
        targetApp.save(rec);
      }

      for (let i = 0; i < plannedBookmarkOrder.length; i++) {
        const bm = plannedBookmarkOrder[i];
        if (bm.action === "unchanged") continue;

        if (bm.action === "delete" && bm.existingRec) {
          bm.existingRec.set("deleted_at_ms", nowMs);
          bm.existingRec.set("updated_at_ms", nowMs);
          targetApp.save(bm.existingRec);
          continue;
        }

        const rec = bm.existingRec || new RecordCtor(bookmarksCol);
        if (!bm.existingRec) {
          rec.set("id", bm.id);
          rec.set("user", auth.userId);
        }
        rec.set("group_id", bm.groupId);
        rec.set("title", bm.title);
        rec.set("url", bm.url);
        rec.set("subtitle", bm.subtitle);
        rec.set("environments", bm.environments);
        rec.set("icon_type", bm.iconType);
        rec.set("icon_value", bm.iconValue);
        if (bm.clearIconFile && bm.existingRec && bm.existingRec.getString("icon_file")) {
          rec.set("icon_file", "");
        }
        rec.set("accent_color", bm.accentColor);
        rec.set("source_tag", bm.sourceTag);
        rec.set("sort_order", bm.sortOrder);
        rec.set("updated_at_ms", nowMs);
        rec.set("deleted_at_ms", 0);
        targetApp.save(rec);
      }

      if (settingsChanged) {
        const settingsCol = targetApp.findCollectionByNameOrId("user_settings");
        const settingsRec = state.settingsRec || new RecordCtor(settingsCol);
        if (!state.settingsRec) {
          settingsRec.set("user", auth.userId);
        }
        const nextAppearance = Object.assign({}, state.appearance, {
          dockBookmarkIds: nextDockIds,
        });
        if (typeof body.showBottomDock === "boolean") {
          nextAppearance.showBottomDock = body.showBottomDock;
        }
        if (foldersChanged) {
          nextAppearance.folders = nextFolders;
        }
        if (gridPositionsChanged) {
          nextAppearance.gridPositions = nextGridPositions;
        }
        settingsRec.set("appearance", nextAppearance);
        settingsRec.set("engines", state.engines);
        settingsRec.set("schema_version", 2);
        settingsRec.set("updated_at_ms", nowMs);
        targetApp.save(settingsRec);
      }
    };

    if (typeof app.runInTransaction === "function") {
      app.runInTransaction((txApp) => {
        commitWrites(txApp);
      });
    } else {
      commitWrites(app);
    }
  }

  const freshState = hasAnyWrite ? loadUserWorkspaceState(app, auth.userId) : state;
  const freshWorkspace = buildWorkspaceResponsePayload(
    auth.userRec,
    freshState,
    catalog,
    false
  );

  return e.json(200, {
    ok: true,
    dryRun: false,
    mode: rawMode,
    changed: hasAnyWrite,
    appliedAtMs: nowMs,
    stats: {
      groups: groupStats,
      bookmarks: bookmarkStats,
      dockChanged,
      foldersChanged,
      gridPositionsChanged,
      dockBeforeCount: state.activeDockIds.length,
      dockAfterCount: nextDockIds.length,
    },
    operations,
    workspace: freshWorkspace,
  });
}

module.exports = {
  handleListAgentTokens,
  handleCreateAgentToken,
  handleRevokeAgentToken,
  handleAgentGetWorkspace,
  handleAgentApply,
  authenticateAgentRequest,
  normalizeAgentHttpUrl,
};
