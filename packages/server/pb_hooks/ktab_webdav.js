// ktab SQLite -> WebDAV 备份与下载管理（仅系统管理员 role === "admin" 可访问）
"use strict";

const WEBDAV_BACKUP_LOCK_KEY = "ktab_webdav_backup_lock";
const WEBDAV_BACKUP_LOCK_TTL_MS = 10 * 60 * 1000; // 10 分钟死锁自愈保护

function resolveLib(ctx) {
  return (ctx && ctx.lib) || require(__hooks + "/ktab_lib.js");
}

function acquireWebdavBackupLock(app) {
  if (!app || typeof app.store !== "function") return true;
  const store = app.store();
  if (!store) return true;
  const now = Date.now();
  const existing = Number(store.get(WEBDAV_BACKUP_LOCK_KEY) || 0);
  if (existing > 0 && now - existing < WEBDAV_BACKUP_LOCK_TTL_MS) {
    return false;
  }
  store.set(WEBDAV_BACKUP_LOCK_KEY, String(now));
  return true;
}

function releaseWebdavBackupLock(app) {
  try {
    if (app && typeof app.store === "function") {
      const store = app.store();
      if (store) store.remove(WEBDAV_BACKUP_LOCK_KEY);
    }
  } catch (_) {}
}

function requireAdmin(e, ctx) {
  return resolveLib(ctx).requireAdmin(e, "仅系统管理员可管理 SQLite WebDAV 备份");
}

function getOrCreateConfigRecord(app, RecordCtor) {
  try {
    const list = app.findRecordsByFilter("system_webdav", "id != ''", "-created", 1, 0);
    if (list && list.length > 0) return list[0];
  } catch (_) {
    // fallback below
  }
  if (!RecordCtor) return null;
  const col = app.findCollectionByNameOrId("system_webdav");
  const rec = new RecordCtor(col);
  rec.set("enabled", false);
  rec.set("url", "");
  rec.set("username", "");
  rec.set("password", "");
  rec.set("remote_dir", "ktab-backups");
  rec.set("auto_interval_hours", 0);
  rec.set("keep_local_count", 5);
  rec.set("last_status", "idle");
  rec.set("last_message", "");
  rec.set("history", []);
  app.save(rec);
  return rec;
}

function normalizeWebdavUrl(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s) return "";
  if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(s)) {
    throw new Error("WebDAV 地址必须以 http:// 或 https:// 开头");
  }
  return s.replace(/\/+$/, "");
}

function encodeUrlForCurl(rawUrl) {
  const clean = normalizeWebdavUrl(rawUrl);
  if (!clean) return "";
  const match = clean.match(/^(https?:\/\/[^/?#]+)(.*)$/i);
  if (!match) return clean;
  const origin = match[1];
  const rest = match[2] || "";
  if (!rest) return origin;
  const encodedPath = rest
    .split("/")
    .map((seg) => {
      if (!seg) return "";
      try {
        return encodeURIComponent(decodeURIComponent(seg));
      } catch (_) {
        return encodeURIComponent(seg);
      }
    })
    .join("/");
  return origin + encodedPath;
}

function resolveGoContext(e, app) {
  try {
    if (e && e.request && typeof e.request.context === "function") {
      const reqCtx = e.request.context();
      if (reqCtx) return reqCtx;
    }
  } catch (_) {
    // fallback below
  }
  try {
    if (app && app.rootCmd && typeof app.rootCmd.context === "function") {
      const rootCtx = app.rootCmd.context();
      if (rootCtx) return rootCtx;
    }
  } catch (_) {
    // ignore
  }
  return null;
}

function normalizeRemoteDir(rawDir) {
  return String(rawDir || "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/\/+$/, "")
    .replace(/\.\.+/g, "");
}

function buildRemoteBaseUrl(baseUrl, remoteDir) {
  if (!remoteDir) return baseUrl;
  const encodedSegments = remoteDir
    .split("/")
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg));
  if (encodedSegments.length === 0) return baseUrl;
  return baseUrl + "/" + encodedSegments.join("/");
}

function formatBackupTimestamp(date) {
  const pad = (n) => (n < 10 ? "0" + n : String(n));
  return (
    date.getFullYear() +
    pad(date.getMonth() + 1) +
    pad(date.getDate()) +
    "-" +
    pad(date.getHours()) +
    pad(date.getMinutes()) +
    pad(date.getSeconds())
  );
}

function getFileSizeBytes(os, filePath) {
  // 1. Linux / Alpine GNU stat
  try {
    const out = toString(os.cmd("stat", "-c", "%s", filePath).output()).trim();
    const n = Number(out);
    if (Number.isFinite(n) && n >= 0) return n;
  } catch (_) {
    // try BSD/macOS stat below
  }
  // 2. macOS / BSD stat（绝不回退 os.readFile 把整个 data.db 读进 Goja 内存！）
  try {
    const out = toString(os.cmd("stat", "-f", "%z", filePath).output()).trim();
    const n = Number(out);
    if (Number.isFinite(n) && n >= 0) return n;
  } catch (_) {
    // ignore
  }
  return -1;
}

function readDataDbSize(app, os) {
  const size = getFileSizeBytes(os, app.dataDir() + "/data.db");
  return size > 0 ? size : 0;
}

function parseHistory(rec) {
  try {
    // CRITICAL in PocketBase Goja: rec.get("history") returns types.JSONRaw byte slice
    // (e.g. [91, 93] for "[]"), so ALWAYS read via rec.getString("history")!
    const rawStr = String(rec.getString("history") || "").trim();
    if (!rawStr) return [];
    const parsed = JSON.parse(rawStr);
    if (!Array.isArray(parsed)) return [];
    const valid = [];
    for (let i = 0; i < parsed.length; i++) {
      const item = parsed[i];
      if (item && typeof item === "object" && typeof item.fileName === "string") {
        valid.push(item);
      }
    }
    return valid;
  } catch (_) {
    return [];
  }
}

function serializeConfig(rec, app, os) {
  return {
    enabled: Boolean(rec.getBool("enabled")),
    url: rec.getString("url") || "",
    username: rec.getString("username") || "",
    hasPassword: Boolean(rec.getString("password")),
    remoteDir: rec.getString("remote_dir") || "ktab-backups",
    autoIntervalHours: Number(rec.getInt("auto_interval_hours") || 0),
    keepLocalCount: Math.max(1, Number(rec.getInt("keep_local_count") || 5)),
    lastBackupAt: rec.getString("last_backup_at") || "",
    lastBackupAtMs: Number(rec.getFloat("last_backup_at_ms") || 0),
    lastBackupFile: rec.getString("last_backup_file") || "",
    lastBackupSize: Number(rec.getInt("last_backup_size") || 0),
    lastStatus: rec.getString("last_status") || "idle",
    lastMessage: rec.getString("last_message") || "",
    history: parseHistory(rec).slice(0, 20),
    dbSizeBytes: readDataDbSize(app, os),
  };
}

function runCurlHttpCode(os, args) {
  const cmd = os.cmd("curl", "--globoff", ...args);
  const out = toString(cmd.output()).trim();
  const code = Number(out.slice(-3));
  return Number.isFinite(code) ? code : 0;
}

function buildAuthArgs(username, password, ctx) {
  if (!username && !password) return [];
  const token = resolveLib(ctx).base64EncodeUtf8(
    String(username || "") + ":" + String(password || "")
  );
  return ["-H", "Authorization: Basic " + token];
}

function ensureRemoteDirs(os, baseUrl, remoteDir, authArgs) {
  if (!remoteDir) return;
  const segments = remoteDir.split("/").filter(Boolean);
  let current = baseUrl;
  for (let i = 0; i < segments.length; i++) {
    current += "/" + encodeURIComponent(segments[i]);
    try {
      runCurlHttpCode(os, [
        "-sS",
        "--max-time",
        "15",
        "-o",
        "/dev/null",
        "-w",
        "%{http_code}",
        "-X",
        "MKCOL",
        ...authArgs,
        current + "/",
      ]);
    } catch (_) {
      // Directory may already exist (405) or server auto-creates on PUT
    }
  }
}

function pruneOldLocalBackups(app, os, keepCount) {
  const limit = Math.max(1, Math.min(30, Number(keepCount || 5)));
  const backupsDir = app.dataDir() + "/backups";
  try {
    const entries = os.readDir(backupsDir) || [];
    const zipNames = [];
    for (let i = 0; i < entries.length; i++) {
      const name = entries[i].name();
      if (name && name.startsWith("ktab-sqlite-") && name.endsWith(".zip")) {
        zipNames.push(name);
      }
    }
    zipNames.sort(); // chronological ascending by timestamp filename
    while (zipNames.length > limit) {
      const oldest = zipNames.shift();
      try {
        os.remove(backupsDir + "/" + oldest);
      } catch (_) {
        // ignore single file removal error
      }
      try {
        os.remove(backupsDir + "/" + oldest + ".attrs");
      } catch (_) {
        // ignore attrs removal error
      }
    }
  } catch (_) {
    // ignore if backups dir not created yet
  }
}

function executeWebdavBackup(app, os, rec, goCtx, ctx) {
  const rawBaseUrl = normalizeWebdavUrl(rec.getString("url"));
  if (!rawBaseUrl) {
    throw new Error("请先配置并保存有效的 WebDAV 服务地址");
  }
  const encodedBaseUrl = encodeUrlForCurl(rawBaseUrl);
  const username = rec.getString("username") || "";
  const password = rec.getString("password") || "";
  const remoteDir = normalizeRemoteDir(rec.getString("remote_dir"));
  const keepLocalCount = Math.max(1, Number(rec.getInt("keep_local_count") || 5));

  const now = new Date();
  const fileName = "ktab-sqlite-" + formatBackupTimestamp(now) + ".zip";
  const backupsDir = app.dataDir() + "/backups";
  const localPath = backupsDir + "/" + fileName;

  // 1. Atomic online-safe PocketBase SQLite backup zip (requires non-nil Go context!)
  const backupCtx = goCtx || resolveGoContext(null, app);
  if (!backupCtx) {
    throw new Error("无法获取 PocketBase 运行上下文，请重启后端容器后重试");
  }
  app.createBackup(backupCtx, fileName);

  const sizeBytes = getFileSizeBytes(os, localPath);
  if (sizeBytes < 0) {
    throw new Error("本地 SQLite 备份文件读取失败：" + localPath);
  }

  const authArgs = buildAuthArgs(username, password, ctx);
  ensureRemoteDirs(os, encodedBaseUrl, remoteDir, authArgs);

  const remoteBase = buildRemoteBaseUrl(encodedBaseUrl, remoteDir);
  const remoteFileUrl = remoteBase + "/" + encodeURIComponent(fileName);

  let httpCode = 0;
  let errorDetail = "";
  try {
    httpCode = runCurlHttpCode(os, [
      "-sS",
      "--max-time",
      "120",
      "-o",
      "/dev/null",
      "-w",
      "%{http_code}",
      "-T",
      localPath,
      "-H",
      "Content-Type: application/zip",
      ...authArgs,
      remoteFileUrl,
    ]);
  } catch (err) {
    errorDetail = err && err.message ? String(err.message) : "WebDAV 网络上传异常";
  }

  const ok = httpCode === 200 || httpCode === 201 || httpCode === 204;
  const nowIso = now.toISOString();
  const message = ok
    ? "SQLite 备份已上传至 WebDAV（HTTP " + httpCode + "）"
    : errorDetail ||
      (httpCode === 401 || httpCode === 403
        ? "WebDAV 鉴权失败（HTTP " + httpCode + "），请检查用户名或应用专用密码"
        : httpCode === 404 || httpCode === 409
        ? "WebDAV 远程目录不存在（HTTP " + httpCode + "），请先在网盘创建对应根目录"
        : "WebDAV 上传失败（HTTP " + httpCode + "）");

  const history = parseHistory(rec);
  history.unshift({
    fileName,
    sizeBytes,
    remoteUrl: remoteFileUrl,
    at: nowIso,
    ok,
    message,
  });

  rec.set("last_backup_at", nowIso);
  rec.set("last_backup_at_ms", now.getTime());
  rec.set("last_backup_file", fileName);
  rec.set("last_backup_size", sizeBytes);
  rec.set("last_status", ok ? "ok" : "error");
  rec.set("last_message", message);
  rec.set("history", history.slice(0, 20));
  app.save(rec);

  pruneOldLocalBackups(app, os, keepLocalCount);

  return {
    ok,
    httpCode,
    fileName,
    sizeBytes,
    remoteUrl: remoteFileUrl,
    message,
    config: serializeConfig(rec, app, os),
  };
}

/**
 * GET /api/ktab/admin/webdav/config
 */
function handleGetWebdavConfig(e, ctx) {
  if (!requireAdmin(e, ctx)) return;
  const { app, os, RecordCtor } = ctx;
  const rec = getOrCreateConfigRecord(app, RecordCtor);
  return e.json(200, serializeConfig(rec, app, os));
}

/**
 * POST /api/ktab/admin/webdav/config
 */
function handleSaveWebdavConfig(e, ctx) {
  if (!requireAdmin(e, ctx)) return;
  const { app, os, RecordCtor } = ctx;
  const body = (e.requestInfo && e.requestInfo().body) || {};
  const rec = getOrCreateConfigRecord(app, RecordCtor);

  let cleanUrl = "";
  try {
    cleanUrl = normalizeWebdavUrl(body.url);
  } catch (err) {
    return e.json(400, { message: err.message || "WebDAV 地址格式无效" });
  }

  const enabled = Boolean(body.enabled);
  if (enabled && !cleanUrl) {
    return e.json(400, { message: "启用 WebDAV 备份前请先填写有效的服务地址" });
  }

  const interval = Math.max(0, Math.min(720, Number(body.autoIntervalHours || 0)));
  const keepCount = Math.max(1, Math.min(30, Number(body.keepLocalCount || 5)));

  rec.set("enabled", enabled);
  rec.set("url", cleanUrl);
  rec.set("username", String(body.username || "").trim());
  if (typeof body.password === "string" && body.password.length > 0) {
    rec.set("password", body.password);
  } else if (body.clearPassword === true) {
    rec.set("password", "");
  }
  rec.set("remote_dir", normalizeRemoteDir(body.remoteDir));
  rec.set("auto_interval_hours", interval);
  rec.set("keep_local_count", keepCount);
  app.save(rec);

  return e.json(200, {
    saved: true,
    message: "WebDAV SQLite 备份配置已保存",
    config: serializeConfig(rec, app, os),
  });
}

/**
 * POST /api/ktab/admin/webdav/test
 */
function handleTestWebdav(e, ctx) {
  if (!requireAdmin(e, ctx)) return;
  const { app, os, RecordCtor } = ctx;
  const body = (e.requestInfo && e.requestInfo().body) || {};
  const rec = getOrCreateConfigRecord(app, RecordCtor);

  let baseUrl = "";
  try {
    baseUrl = encodeUrlForCurl(
      typeof body.url === "string" && body.url.trim()
        ? body.url
        : rec.getString("url")
    );
  } catch (err) {
    return e.json(400, { ok: false, message: err.message });
  }
  if (!baseUrl) {
    return e.json(400, { ok: false, message: "请先输入 WebDAV 地址" });
  }

  const username =
    typeof body.username === "string" ? body.username.trim() : rec.getString("username");
  const password =
    typeof body.password === "string" && body.password.length > 0
      ? body.password
      : rec.getString("password");
  const authArgs = buildAuthArgs(username, password, ctx);

  let httpCode = 0;
  try {
    httpCode = runCurlHttpCode(os, [
      "-sS",
      "--max-time",
      "15",
      "-o",
      "/dev/null",
      "-w",
      "%{http_code}",
      "-X",
      "PROPFIND",
      "-H",
      "Depth: 0",
      ...authArgs,
      baseUrl + "/",
    ]);
    if (httpCode === 405 || httpCode === 501 || httpCode === 0) {
      httpCode = runCurlHttpCode(os, [
        "-sS",
        "--max-time",
        "15",
        "-o",
        "/dev/null",
        "-w",
        "%{http_code}",
        "-X",
        "OPTIONS",
        ...authArgs,
        baseUrl + "/",
      ]);
    }
  } catch (err) {
    return e.json(200, {
      ok: false,
      httpCode: 0,
      message: "无法连接到 WebDAV 服务器，请检查地址与容器网络连通性",
    });
  }

  if (httpCode === 200 || httpCode === 204 || httpCode === 207) {
    return e.json(200, {
      ok: true,
      httpCode,
      message: "WebDAV 连接成功（HTTP " + httpCode + "），可以开始备份 SQLite 数据库",
    });
  }
  if (httpCode === 401 || httpCode === 403) {
    return e.json(200, {
      ok: false,
      httpCode,
      message: "WebDAV 鉴权失败（HTTP " + httpCode + "），请检查账号或应用专用密码",
    });
  }
  if (httpCode === 404) {
    return e.json(200, {
      ok: false,
      httpCode,
      message: "WebDAV 根路径不存在（HTTP 404），请先在网盘确认根路径",
    });
  }
  return e.json(200, {
    ok: false,
    httpCode,
    message: "WebDAV 响应状态异常（HTTP " + httpCode + "）",
  });
}

/**
 * POST /api/ktab/admin/webdav/backup
 */
function handleRunWebdavBackup(e, ctx) {
  if (!requireAdmin(e, ctx)) return;
  const { app, os, RecordCtor } = ctx;
  if (!acquireWebdavBackupLock(app)) {
    return resolveLib(ctx).jsonError(
      e,
      409,
      "已有 SQLite 备份任务正在执行中，请稍候再试",
      { ok: false }
    );
  }

  try {
    const rec = getOrCreateConfigRecord(app, RecordCtor);
    const result = executeWebdavBackup(app, os, rec, resolveGoContext(e, app), ctx);
    return e.json(result.ok ? 200 : 502, result);
  } catch (err) {
    return e.json(400, {
      ok: false,
      message: err && err.message ? String(err.message) : "执行 SQLite WebDAV 备份失败",
    });
  } finally {
    releaseWebdavBackupLock(app);
  }
}

/**
 * POST /api/ktab/admin/sqlite/download
 * 即时生成原子 SQLite 备份 ZIP 并流式返回下载
 */
function handleDownloadSqliteBackup(e, ctx) {
  if (!requireAdmin(e, ctx)) return;
  const { app, os, RecordCtor } = ctx;
  if (!acquireWebdavBackupLock(app)) {
    return resolveLib(ctx).jsonError(
      e,
      409,
      "已有 SQLite 备份任务正在执行中，请稍候再试"
    );
  }

  try {
    const rec = getOrCreateConfigRecord(app, RecordCtor);
    const keepLocalCount = rec ? Math.max(1, Number(rec.getInt("keep_local_count") || 5)) : 5;
    const fileName = "ktab-sqlite-" + formatBackupTimestamp(new Date()) + ".zip";
    const backupsDir = app.dataDir() + "/backups";
    const backupCtx = resolveGoContext(e, app);
    if (!backupCtx) {
      throw new Error("无法获取 PocketBase 运行上下文");
    }
    app.createBackup(backupCtx, fileName);
    e.response
      .header()
      .set("Content-Disposition", 'attachment; filename="' + fileName + '"');
    e.response.header().set("Content-Type", "application/zip");
    const res = e.fileFS(os.dirFS(backupsDir), fileName);
    pruneOldLocalBackups(app, os, keepLocalCount);
    return res;
  } catch (err) {
    return e.json(500, {
      message: err && err.message ? String(err.message) : "生成 SQLite 备份下载失败",
    });
  } finally {
    releaseWebdavBackupLock(app);
  }
}

/**
 * Hourly cron job: runs automatic SQLite -> WebDAV backup when enabled and interval elapsed
 */
function runScheduledWebdavBackup(ctx) {
  const { app, os } = ctx;
  try {
    const list = app.findRecordsByFilter("system_webdav", "enabled = true", "-created", 1, 0);
    if (!list || list.length === 0) return;
    const rec = list[0];
    const intervalHours = Number(rec.getInt("auto_interval_hours") || 0);
    if (intervalHours <= 0 || !rec.getString("url")) return;

    const lastMs = Number(rec.getFloat("last_backup_at_ms") || 0);
    const dueMs = intervalHours * 3600 * 1000;
    if (Date.now() - lastMs < dueMs) return;

    if (!acquireWebdavBackupLock(app)) return;
    try {
      executeWebdavBackup(app, os, rec, resolveGoContext(null, app), ctx);
    } finally {
      releaseWebdavBackupLock(app);
    }
  } catch (_) {
    // Never crash PocketBase cron loop
  }
}

module.exports = {
  handleGetWebdavConfig,
  handleSaveWebdavConfig,
  handleTestWebdav,
  handleRunWebdavBackup,
  handleDownloadSqliteBackup,
  runScheduledWebdavBackup,
};
