/// <reference path="../pb_data/types.d.ts" />

/**
 * ktab PocketBase v0.23+ JSVM Hooks 入口（薄路由注册层 + 全局响应头中间件）
 *
 * 业务处理器按职责拆分为独立 CommonJS 子模块（不以 .pb.js 结尾，满足 Goja VM 池隔离要求）：
 *  - ktab_lib.js     : 纯 JS SSRF 防护、RFC 6238 TOTP、SHA-256、Base32/64、HTML 元数据与有界 CBOR/AAGUID 工具
 *  - ktab_admin.js   : 首启管理员向导与成员账号管理（永久禁止公开自助注册）
 *  - ktab_webdav.js  : 管理员专属 SQLite -> WebDAV 在线一致性备份与自动定时备份
 *  - ktab_update.js  : 管理员专属免 docker.sock 容器内在线 OTA 热更新、GITHUB_PROXY 加速与回滚
 *  - ktab_meta.js    : POST /api/ktab/fetch-meta（L3 逐跳防 SSRF 站点抓取 + Cloudflare Worker 兜底）
 *  - ktab_passkey.js : POST /api/ktab/auth/passkey/{options,register,login}
 *  - ktab_totp.js    : POST /api/ktab/auth/totp/{setup,verify,disable}
 *  - ktab_agent.js   : Agent 访问令牌管理（GET/POST/DELETE /api/ktab/auth/agent-tokens）与工作台编排（GET/POST /api/ktab/agent/{workspace,apply}）
 */

// 1. 全局响应头中间件（静态资产强缓存、上传文件沙箱隔离、HTML/SW 零缓存、CSP 允许扩展 iframe 嵌入）
routerUse((e) => {
  const path = (e.request && e.request.url && e.request.url.path) || "";
  const header = e.response.header();

  if (path.startsWith("/api/files/")) {
    // 阻断直接打开用户上传的 SVG 文件触发同源脚本执行
    header.set(
      "Content-Security-Policy",
      "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox"
    );
  } else {
    header.set(
      "Content-Security-Policy",
      "frame-ancestors 'self' chrome-extension://*"
    );
  }
  header.set("X-Content-Type-Options", "nosniff");
  header.set("Referrer-Policy", "strict-origin-when-cross-origin");

  if (path.startsWith("/assets/") || path.startsWith("/brand-icons/")) {
    header.set("Cache-Control", "public, max-age=31536000, immutable");
  } else if (path === "/version.json") {
    header.set("Cache-Control", "no-store, no-cache, must-revalidate");
  } else if (path === "/ktab-extension.zip") {
    header.set("Cache-Control", "no-cache");
    header.set("Content-Type", "application/zip");
    header.set(
      "Content-Disposition",
      'attachment; filename="ktab-extension.zip"'
    );
  } else if (
    path === "/" ||
    path === "/index.html" ||
    path === "/sw.js" ||
    path === "/manifest.webmanifest"
  ) {
    header.set("Cache-Control", "no-cache");
  }

  return e.next();
});

// 2. L3 站点元数据与 Favicon 抓取（需登录态，请求体上限 64KB）
routerAdd(
  "POST",
  "/api/ktab/fetch-meta",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleFetchMeta } = require(__hooks + "/ktab_meta.js");
    return handleFetchMeta(e, { http: $http, os: $os, lib });
  },
  $apis.requireAuth(),
  ...(typeof $apis !== "undefined" && typeof $apis.bodyLimit === "function"
    ? [$apis.bodyLimit(65536)]
    : [])
);

// 3. WebAuthn Passkey 自定义路由（不限制 authenticatorAttachment，请求体上限 64KB）
routerAdd(
  "POST",
  "/api/ktab/auth/passkey/options",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handlePasskeyOptions } = require(__hooks + "/ktab_passkey.js");
    return handlePasskeyOptions(e, { app: $app, os: $os, security: $security, lib });
  },
  ...(typeof $apis !== "undefined" && typeof $apis.bodyLimit === "function"
    ? [$apis.bodyLimit(65536)]
    : [])
);

routerAdd(
  "POST",
  "/api/ktab/auth/passkey/register",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handlePasskeyRegister } = require(__hooks + "/ktab_passkey.js");
    return handlePasskeyRegister(e, {
      app: $app,
      os: $os,
      security: $security,
      RecordCtor: Record,
      lib,
    });
  },
  $apis.requireAuth(),
  ...(typeof $apis !== "undefined" && typeof $apis.bodyLimit === "function"
    ? [$apis.bodyLimit(65536)]
    : [])
);

routerAdd(
  "POST",
  "/api/ktab/auth/passkey/login",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handlePasskeyLogin } = require(__hooks + "/ktab_passkey.js");
    return handlePasskeyLogin(e, { app: $app, os: $os, security: $security, lib });
  },
  ...(typeof $apis !== "undefined" && typeof $apis.bodyLimit === "function"
    ? [$apis.bodyLimit(65536)]
    : [])
);

// 4. TOTP 6 位动态口令自定义路由（RFC 6238 HMAC-SHA1，无 Email OTP，请求体上限 64KB）
routerAdd(
  "POST",
  "/api/ktab/auth/totp/setup",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleTotpSetup } = require(__hooks + "/ktab_totp.js");
    return handleTotpSetup(e, {
      app: $app,
      os: $os,
      security: $security,
      RecordCtor: Record,
      lib,
    });
  },
  $apis.requireAuth(),
  ...(typeof $apis !== "undefined" && typeof $apis.bodyLimit === "function"
    ? [$apis.bodyLimit(65536)]
    : [])
);

routerAdd(
  "POST",
  "/api/ktab/auth/totp/verify",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleTotpVerify } = require(__hooks + "/ktab_totp.js");
    return handleTotpVerify(e, { app: $app, lib });
  },
  ...(typeof $apis !== "undefined" && typeof $apis.bodyLimit === "function"
    ? [$apis.bodyLimit(65536)]
    : [])
);

routerAdd(
  "POST",
  "/api/ktab/auth/totp/disable",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleTotpDisable } = require(__hooks + "/ktab_totp.js");
    return handleTotpDisable(e, { app: $app, lib });
  },
  $apis.requireAuth(),
  ...(typeof $apis !== "undefined" && typeof $apis.bodyLimit === "function"
    ? [$apis.bodyLimit(65536)]
    : [])
);

// 5. 系统首次初始化与管理员专属用户管理（关闭公开自主注册）
routerAdd("GET", "/api/ktab/system/status", (e) => {
  const lib = require(__hooks + "/ktab_lib.js");
  const { handleSystemStatus } = require(__hooks + "/ktab_admin.js");
  return handleSystemStatus(e, { app: $app, lib });
});

routerAdd(
  "POST",
  "/api/ktab/system/setup",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleSystemSetup } = require(__hooks + "/ktab_admin.js");
    return handleSystemSetup(e, { app: $app, RecordCtor: Record, lib });
  },
  ...(typeof $apis !== "undefined" && typeof $apis.bodyLimit === "function"
    ? [$apis.bodyLimit(65536)]
    : [])
);

routerAdd(
  "GET",
  "/api/ktab/admin/users",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleAdminListUsers } = require(__hooks + "/ktab_admin.js");
    return handleAdminListUsers(e, { app: $app, lib });
  },
  $apis.requireAuth()
);

routerAdd(
  "POST",
  "/api/ktab/admin/users",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleAdminCreateUser } = require(__hooks + "/ktab_admin.js");
    return handleAdminCreateUser(e, { app: $app, RecordCtor: Record, lib });
  },
  $apis.requireAuth()
);

routerAdd(
  "DELETE",
  "/api/ktab/admin/users/{id}",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleAdminDeleteUser } = require(__hooks + "/ktab_admin.js");
    return handleAdminDeleteUser(e, { app: $app, lib });
  },
  $apis.requireAuth()
);

// 6. SQLite -> WebDAV 备份、恢复与下载（仅系统管理员可访问） + 排除 pb_data/ota 目录保护
if (typeof onBackupCreate === "function") {
  onBackupCreate((e) => {
    if (e && Array.isArray(e.exclude) && e.exclude.indexOf("ota") < 0) {
      e.exclude.push("ota");
    }
    return e.next();
  });
}

if (typeof onBackupRestore === "function") {
  onBackupRestore((e) => {
    if (e && Array.isArray(e.exclude) && e.exclude.indexOf("ota") < 0) {
      e.exclude.push("ota");
    }
    return e.next();
  });
}

routerAdd(
  "GET",
  "/api/ktab/admin/webdav/config",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleGetWebdavConfig } = require(__hooks + "/ktab_webdav.js");
    return handleGetWebdavConfig(e, { app: $app, os: $os, RecordCtor: Record, lib });
  },
  $apis.requireAuth()
);

routerAdd(
  "POST",
  "/api/ktab/admin/webdav/config",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleSaveWebdavConfig } = require(__hooks + "/ktab_webdav.js");
    return handleSaveWebdavConfig(e, { app: $app, os: $os, RecordCtor: Record, lib });
  },
  $apis.requireAuth()
);

routerAdd(
  "POST",
  "/api/ktab/admin/webdav/test",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleTestWebdav } = require(__hooks + "/ktab_webdav.js");
    return handleTestWebdav(e, { app: $app, os: $os, RecordCtor: Record, lib });
  },
  $apis.requireAuth()
);

routerAdd(
  "POST",
  "/api/ktab/admin/webdav/backup",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleRunWebdavBackup } = require(__hooks + "/ktab_webdav.js");
    return handleRunWebdavBackup(e, { app: $app, os: $os, RecordCtor: Record, lib });
  },
  $apis.requireAuth()
);

routerAdd(
  "POST",
  "/api/ktab/admin/webdav/backups",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleListWebdavBackups } = require(__hooks + "/ktab_webdav.js");
    return handleListWebdavBackups(e, { app: $app, os: $os, RecordCtor: Record, lib });
  },
  $apis.requireAuth(),
  ...(typeof $apis !== "undefined" && typeof $apis.bodyLimit === "function"
    ? [$apis.bodyLimit(65536)]
    : [])
);

routerAdd(
  "POST",
  "/api/ktab/admin/webdav/restore",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleRestoreWebdavBackup } = require(__hooks + "/ktab_webdav.js");
    return handleRestoreWebdavBackup(e, { app: $app, os: $os, RecordCtor: Record, lib });
  },
  $apis.requireAuth(),
  ...(typeof $apis !== "undefined" && typeof $apis.bodyLimit === "function"
    ? [$apis.bodyLimit(65536)]
    : [])
);

routerAdd(
  "POST",
  "/api/ktab/admin/sqlite/download",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleDownloadSqliteBackup } = require(__hooks + "/ktab_webdav.js");
    return handleDownloadSqliteBackup(e, { app: $app, os: $os, RecordCtor: Record, lib });
  },
  $apis.requireAuth()
);

cronAdd("ktab_webdav_auto_backup", "0 * * * *", () => {
  const lib = require(__hooks + "/ktab_lib.js");
  const { runScheduledWebdavBackup } = require(__hooks + "/ktab_webdav.js");
  runScheduledWebdavBackup({ app: $app, os: $os, lib });
});

// 7. 容器内免 docker.sock 在线 OTA 热更新与回滚（仅系统管理员可访问） + 每 6 小时后台异步检查
routerAdd(
  "GET",
  "/api/ktab/admin/update/status",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleGetUpdateStatus } = require(__hooks + "/ktab_update.js");
    return handleGetUpdateStatus(e, { app: $app, os: $os, RecordCtor: Record, lib });
  },
  $apis.requireAuth()
);

routerAdd(
  "POST",
  "/api/ktab/admin/update/config",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleSaveUpdateConfig } = require(__hooks + "/ktab_update.js");
    return handleSaveUpdateConfig(e, { app: $app, os: $os, RecordCtor: Record, lib });
  },
  $apis.requireAuth()
);

routerAdd(
  "POST",
  "/api/ktab/admin/update/check",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleCheckUpdate } = require(__hooks + "/ktab_update.js");
    return handleCheckUpdate(e, { app: $app, os: $os, RecordCtor: Record, lib });
  },
  $apis.requireAuth()
);

routerAdd(
  "POST",
  "/api/ktab/admin/update/apply",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleApplyUpdate } = require(__hooks + "/ktab_update.js");
    return handleApplyUpdate(e, { app: $app, os: $os, RecordCtor: Record, lib });
  },
  $apis.requireAuth()
);

routerAdd(
  "POST",
  "/api/ktab/admin/update/rollback",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleRollbackUpdate } = require(__hooks + "/ktab_update.js");
    return handleRollbackUpdate(e, { app: $app, os: $os, RecordCtor: Record, lib });
  },
  $apis.requireAuth()
);

cronAdd("ktab_update_auto_check", "15 */6 * * *", () => {
  const lib = require(__hooks + "/ktab_lib.js");
  const { runScheduledUpdateCheck } = require(__hooks + "/ktab_update.js");
  runScheduledUpdateCheck({ app: $app, os: $os, RecordCtor: Record, lib });
});

// 8. 本地 AI Agent 访问令牌管理（登录用户自管，严格按 e.auth.id 隔离）与纯 Token 鉴权工作台读写接口
routerAdd(
  "GET",
  "/api/ktab/auth/agent-tokens",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleListAgentTokens } = require(__hooks + "/ktab_agent.js");
    return handleListAgentTokens(e, { app: $app, lib });
  },
  $apis.requireAuth()
);

routerAdd(
  "POST",
  "/api/ktab/auth/agent-tokens",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleCreateAgentToken } = require(__hooks + "/ktab_agent.js");
    return handleCreateAgentToken(e, {
      app: $app,
      security: $security,
      RecordCtor: Record,
      lib,
    });
  },
  $apis.requireAuth(),
  ...(typeof $apis !== "undefined" && typeof $apis.bodyLimit === "function"
    ? [$apis.bodyLimit(65536)]
    : [])
);

routerAdd(
  "DELETE",
  "/api/ktab/auth/agent-tokens/{id}",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleRevokeAgentToken } = require(__hooks + "/ktab_agent.js");
    return handleRevokeAgentToken(e, { app: $app, lib });
  },
  $apis.requireAuth()
);

routerAdd("GET", "/api/ktab/agent/workspace", (e) => {
  const lib = require(__hooks + "/ktab_lib.js");
  const catalog = require(__hooks + "/ktab_brand_catalog.js");
  const { handleAgentGetWorkspace } = require(__hooks + "/ktab_agent.js");
  return handleAgentGetWorkspace(e, { app: $app, lib, catalog });
});

routerAdd(
  "POST",
  "/api/ktab/agent/apply",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const catalog = require(__hooks + "/ktab_brand_catalog.js");
    const { handleAgentApply } = require(__hooks + "/ktab_agent.js");
    return handleAgentApply(e, {
      app: $app,
      security: $security,
      RecordCtor: Record,
      lib,
      catalog,
    });
  },
  ...(typeof $apis !== "undefined" && typeof $apis.bodyLimit === "function"
    ? [$apis.bodyLimit(2097152)]
    : [])
);
