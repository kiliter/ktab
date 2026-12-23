/// <reference path="../pb_data/types.d.ts" />

/**
 * ktab PocketBase v0.23+ JSVM Hooks 入口（薄路由注册层 + 全局响应头中间件）
 *
 * 业务处理器按职责拆分为独立 CommonJS 子模块（不以 .pb.js 结尾，满足 Goja VM 池隔离要求）：
 *  - ktab_lib.js     : 纯 JS SSRF 防护、RFC 6238 TOTP、Base32/64、HTML 元数据与 WebAuthn CBOR/AAGUID 工具
 *  - ktab_meta.js    : POST /api/ktab/fetch-meta（L3 站点抓取 + Cloudflare Worker 兜底）
 *  - ktab_passkey.js : POST /api/ktab/auth/passkey/{options,register,login}
 *  - ktab_totp.js    : POST /api/ktab/auth/totp/{setup,verify,disable}
 */

// 1. 全局响应头中间件（静态资产强缓存、HTML/SW 零缓存、CSP 允许 Chrome MV3 扩展 iframe 嵌入）
routerUse((e) => {
  const path = (e.request && e.request.url && e.request.url.path) || "";
  const header = e.response.header();

  header.set(
    "Content-Security-Policy",
    "frame-ancestors 'self' chrome-extension://*"
  );
  header.set("X-Content-Type-Options", "nosniff");
  header.set("Referrer-Policy", "strict-origin-when-cross-origin");

  if (path.startsWith("/assets/") || path.startsWith("/brand-icons/")) {
    header.set("Cache-Control", "public, max-age=31536000, immutable");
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

// 2. L3 站点元数据与 Favicon 抓取（需登录态）
routerAdd(
  "POST",
  "/api/ktab/fetch-meta",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleFetchMeta } = require(__hooks + "/ktab_meta.js");
    return handleFetchMeta(e, { http: $http, os: $os, lib });
  },
  $apis.requireAuth()
);

// 3. WebAuthn Passkey 自定义路由（不限制 authenticatorAttachment）
routerAdd("POST", "/api/ktab/auth/passkey/options", (e) => {
  const lib = require(__hooks + "/ktab_lib.js");
  const { handlePasskeyOptions } = require(__hooks + "/ktab_passkey.js");
  return handlePasskeyOptions(e, { app: $app, os: $os, security: $security, lib });
});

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
  $apis.requireAuth()
);

routerAdd("POST", "/api/ktab/auth/passkey/login", (e) => {
  const lib = require(__hooks + "/ktab_lib.js");
  const { handlePasskeyLogin } = require(__hooks + "/ktab_passkey.js");
  return handlePasskeyLogin(e, { app: $app, os: $os, security: $security, lib });
});

// 5. 系统首次初始化与管理员专属用户管理（关闭公开自主注册）
routerAdd("GET", "/api/ktab/system/status", (e) => {
  const { handleSystemStatus } = require(__hooks + "/ktab_admin.js");
  return handleSystemStatus(e, { app: $app });
});

routerAdd("POST", "/api/ktab/system/setup", (e) => {
  const { handleSystemSetup } = require(__hooks + "/ktab_admin.js");
  return handleSystemSetup(e, { app: $app, RecordCtor: Record });
});

routerAdd(
  "GET",
  "/api/ktab/admin/users",
  (e) => {
    const { handleAdminListUsers } = require(__hooks + "/ktab_admin.js");
    return handleAdminListUsers(e, { app: $app });
  },
  $apis.requireAuth()
);

routerAdd(
  "POST",
  "/api/ktab/admin/users",
  (e) => {
    const { handleAdminCreateUser } = require(__hooks + "/ktab_admin.js");
    return handleAdminCreateUser(e, { app: $app, RecordCtor: Record });
  },
  $apis.requireAuth()
);

routerAdd(
  "DELETE",
  "/api/ktab/admin/users/{id}",
  (e) => {
    const { handleAdminDeleteUser } = require(__hooks + "/ktab_admin.js");
    return handleAdminDeleteUser(e, { app: $app });
  },
  $apis.requireAuth()
);

// 6. SQLite -> WebDAV 备份与下载（仅系统管理员可访问） + 定时自动备份 Cron
routerAdd(
  "GET",
  "/api/ktab/admin/webdav/config",
  (e) => {
    const { handleGetWebdavConfig } = require(__hooks + "/ktab_webdav.js");
    return handleGetWebdavConfig(e, { app: $app, os: $os, RecordCtor: Record });
  },
  $apis.requireAuth()
);

routerAdd(
  "POST",
  "/api/ktab/admin/webdav/config",
  (e) => {
    const { handleSaveWebdavConfig } = require(__hooks + "/ktab_webdav.js");
    return handleSaveWebdavConfig(e, { app: $app, os: $os, RecordCtor: Record });
  },
  $apis.requireAuth()
);

routerAdd(
  "POST",
  "/api/ktab/admin/webdav/test",
  (e) => {
    const { handleTestWebdav } = require(__hooks + "/ktab_webdav.js");
    return handleTestWebdav(e, { app: $app, os: $os, RecordCtor: Record });
  },
  $apis.requireAuth()
);

routerAdd(
  "POST",
  "/api/ktab/admin/webdav/backup",
  (e) => {
    const { handleRunWebdavBackup } = require(__hooks + "/ktab_webdav.js");
    return handleRunWebdavBackup(e, { app: $app, os: $os, RecordCtor: Record });
  },
  $apis.requireAuth()
);

routerAdd(
  "POST",
  "/api/ktab/admin/sqlite/download",
  (e) => {
    const { handleDownloadSqliteBackup } = require(__hooks + "/ktab_webdav.js");
    return handleDownloadSqliteBackup(e, { app: $app, os: $os, RecordCtor: Record });
  },
  $apis.requireAuth()
);

cronAdd("ktab_webdav_auto_backup", "0 * * * *", () => {
  const { runScheduledWebdavBackup } = require(__hooks + "/ktab_webdav.js");
  runScheduledWebdavBackup({ app: $app, os: $os });
});

// 4. TOTP 6 位动态口令自定义路由（RFC 6238 HMAC-SHA1，无 Email OTP）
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
  $apis.requireAuth()
);

routerAdd("POST", "/api/ktab/auth/totp/verify", (e) => {
  const lib = require(__hooks + "/ktab_lib.js");
  const { handleTotpVerify } = require(__hooks + "/ktab_totp.js");
  return handleTotpVerify(e, { app: $app, lib });
});

routerAdd(
  "POST",
  "/api/ktab/auth/totp/disable",
  (e) => {
    const lib = require(__hooks + "/ktab_lib.js");
    const { handleTotpDisable } = require(__hooks + "/ktab_totp.js");
    return handleTotpDisable(e, { app: $app, lib });
  },
  $apis.requireAuth()
);
