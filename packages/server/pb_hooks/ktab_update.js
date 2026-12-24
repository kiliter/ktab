// ktab 容器内免 docker.sock 在线热更新与回滚引擎（仅系统管理员 role === "admin" 可访问）
// 注意：文件名不以 .pb.js 结尾，遵循 Goja JSVM 池无闭包污染规范。
"use strict";

const DEFAULT_REPO = "kiliter/ktab";
const MAX_OTA_ARCHIVE_BYTES = 67108864; // 64 MB
const MAX_REDIRECT_HOPS = 5;
const UPDATE_LOCK_KEY = "ktab_ota_updating_lock";
const UPDATE_LOCK_TTL_MS = 5 * 60 * 1000;
const BOOT_ID_STORE_KEY = "ktab_process_boot_id";

function resolveLib(ctx) {
  return (ctx && ctx.lib) || require(__hooks + "/ktab_lib.js");
}

function requireAdmin(e, ctx) {
  return resolveLib(ctx).requireAdmin(e, "仅系统管理员可管理系统在线更新");
}

function bytesToStr(val, lib) {
  if (val === null || val === undefined) return "";
  if (typeof val === "string") return val;
  if (typeof toString === "function" && Array.isArray(val)) {
    return toString(val);
  }
  if (Array.isArray(val) && lib && typeof lib.bytesToUtf8 === "function") {
    return lib.bytesToUtf8(val);
  }
  return String(val);
}

function cleanVersion(raw) {
  const s = String(raw || "")
    .trim()
    .replace(/^[vV]/, "")
    .replace(/\+.*$/, "");
  return s;
}

function isValidSemver(raw) {
  const s = cleanVersion(raw);
  return /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(s);
}

/**
 * SemVer 2.0.0 严格比较：返回 1 (a > b) / 0 (a === b) / -1 (a < b)
 */
function compareSemver(rawA, rawB) {
  const a = cleanVersion(rawA) || "0.0.0";
  const b = cleanVersion(rawB) || "0.0.0";
  if (a === b) return 0;

  const dashA = a.indexOf("-");
  const dashB = b.indexOf("-");
  const coreA = (dashA >= 0 ? a.slice(0, dashA) : a).split(".");
  const coreB = (dashB >= 0 ? b.slice(0, dashB) : b).split(".");

  for (let i = 0; i < 3; i++) {
    const na = parseInt(coreA[i] || "0", 10) || 0;
    const nb = parseInt(coreB[i] || "0", 10) || 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }

  const preA = dashA >= 0 ? a.slice(dashA + 1) : "";
  const preB = dashB >= 0 ? b.slice(dashB + 1) : "";
  if (!preA && !preB) return 0;
  if (!preA && preB) return 1; // 正式版高于同号预发布版
  if (preA && !preB) return -1;

  const segA = preA.split(".");
  const segB = preB.split(".");
  const len = Math.max(segA.length, segB.length);
  for (let i = 0; i < len; i++) {
    if (i >= segA.length) return -1;
    if (i >= segB.length) return 1;
    const sa = segA[i];
    const sb = segB[i];
    if (sa === sb) continue;
    const da = /^\d+$/.test(sa);
    const db = /^\d+$/.test(sb);
    if (da && db) {
      const ia = parseInt(sa, 10);
      const ib = parseInt(sb, 10);
      if (ia > ib) return 1;
      if (ia < ib) return -1;
    } else if (da && !db) {
      return -1;
    } else if (!da && db) {
      return 1;
    } else {
      return sa > sb ? 1 : -1;
    }
  }
  return 0;
}

function normalizeRepo(rawRepo) {
  const s = String(rawRepo || "").trim().replace(/^\/+|\/+$/g, "");
  if (!s) return DEFAULT_REPO;
  if (
    !/^[A-Za-z0-9_.-]{1,64}\/[A-Za-z0-9_.-]{1,64}$/.test(s) ||
    s.indexOf("..") >= 0
  ) {
    throw new Error("GitHub 仓库格式不合法，应为 owner/repo（例如 kiliter/ktab）");
  }
  return s;
}

function normalizeChannel(rawChannel) {
  return String(rawChannel || "").trim().toLowerCase() === "beta"
    ? "beta"
    : "stable";
}

function normalizeGithubProxy(rawProxy, lib) {
  const s = String(rawProxy || "").trim();
  if (!s) return "";
  if (/[\r\n\t\s]/.test(s)) {
    throw new Error("GitHub 加速代理地址不能包含空白或控制字符");
  }
  const check = lib.validateSafeUrl(s);
  if (!check || !check.ok || !check.parsed) {
    throw new Error(
      (check && check.reason) ||
        "GitHub 加速代理必须为合法公网 http(s) 地址（禁止指向内网或本机）"
    );
  }
  return check.parsed.href.replace(/\/+$/, "");
}

function sanitizeToken(rawToken) {
  const s = String(rawToken || "").trim();
  if (!s) return "";
  if (/[\r\n\0]/.test(s) || s.length > 400) {
    throw new Error("GitHub Token 格式不合法");
  }
  return s;
}

function buildProxiedUrl(githubProxy, targetUrl) {
  const cleanTarget = String(targetUrl || "").trim();
  if (!githubProxy || !cleanTarget) return cleanTarget;
  const prefix = githubProxy.replace(/\/+$/, "");
  if (cleanTarget.indexOf(prefix + "/") === 0) return cleanTarget;
  return prefix + "/" + cleanTarget;
}

function resolveGoContext(e, app) {
  try {
    if (e && e.request && typeof e.request.context === "function") {
      const reqCtx = e.request.context();
      if (reqCtx) return reqCtx;
    }
  } catch (_) {}
  try {
    if (app && app.rootCmd && typeof app.rootCmd.context === "function") {
      const rootCtx = app.rootCmd.context();
      if (rootCtx) return rootCtx;
    }
  } catch (_) {}
  return null;
}

function readJsonFileOrNull(os, lib, filePath) {
  try {
    const raw = bytesToStr(os.readFile(filePath), lib).trim();
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch (_) {
    return null;
  }
}

function fileExists(os, filePath) {
  try {
    os.readFile(filePath);
    return true;
  } catch (_) {
    return false;
  }
}

function dirHasEntries(os, dirPath) {
  try {
    const list = os.readDir(dirPath);
    return Boolean(list && list.length >= 0);
  } catch (_) {
    return false;
  }
}

function isValidExtractedRelease(os, dirPath) {
  return (
    fileExists(os, dirPath + "/pb_public/index.html") &&
    fileExists(os, dirPath + "/pb_hooks/main.pb.js") &&
    dirHasEntries(os, dirPath + "/pb_migrations")
  );
}

function resolveProcessBootId(app, os) {
  const envBootId = String(os.getenv("KTAB_BOOT_ID") || "").trim();
  if (envBootId) return envBootId;
  const store = app.store();
  const cached = store.get(BOOT_ID_STORE_KEY);
  if (cached) return String(cached);
  const generated =
    "boot-" + Date.now() + "-" + Math.floor(Math.random() * 1000000);
  store.set(BOOT_ID_STORE_KEY, generated);
  return generated;
}

function readRuntimeInfo(app, os, lib) {
  const supervised = String(os.getenv("KTAB_SUPERVISED") || "") === "1";
  const bootId = resolveProcessBootId(app, os);
  const activeDirEnv = String(os.getenv("KTAB_ACTIVE_DIR") || "").trim();
  const hooksParent =
    typeof __hooks === "string" && __hooks
      ? __hooks.replace(/\/pb_hooks\/?$/, "")
      : "";

  const versionCandidates = [];
  if (activeDirEnv) versionCandidates.push(activeDirEnv + "/version.json");
  if (hooksParent) versionCandidates.push(hooksParent + "/version.json");
  versionCandidates.push("/pb/defaults/version.json");

  let versionMeta = null;
  for (let i = 0; i < versionCandidates.length; i++) {
    versionMeta = readJsonFileOrNull(os, lib, versionCandidates[i]);
    if (versionMeta && versionMeta.version) break;
  }

  const envActiveVer = cleanVersion(os.getenv("KTAB_ACTIVE_VERSION"));
  const currentVersion =
    envActiveVer ||
    cleanVersion(versionMeta && versionMeta.version) ||
    "1.2.8";

  const defaultVerMeta = readJsonFileOrNull(os, lib, "/pb/defaults/version.json");
  const imageVersion =
    cleanVersion(os.getenv("KTAB_IMAGE_VERSION")) ||
    cleanVersion(defaultVerMeta && defaultVerMeta.version) ||
    currentVersion;

  const otaDir = app.dataDir() + "/ota";
  const stateMeta = readJsonFileOrNull(os, lib, otaDir + "/state.json") || {};
  const previousVersion = cleanVersion(stateMeta.previousVersion || "");

  let canRollback = false;
  if (
    supervised &&
    previousVersion &&
    isValidSemver(previousVersion) &&
    previousVersion !== currentVersion
  ) {
    if (previousVersion === imageVersion) {
      canRollback = true;
    } else if (
      isValidExtractedRelease(os, otaDir + "/releases/" + previousVersion)
    ) {
      canRollback = true;
    }
  }

  return {
    bootId,
    supervised,
    currentVersion,
    imageVersion,
    builtAt: (versionMeta && versionMeta.builtAt) || "",
    commit: (versionMeta && versionMeta.commit) || "",
    activeSource:
      String(os.getenv("KTAB_ACTIVE_SOURCE") || "") ||
      String(stateMeta.source || "image"),
    previousVersion: canRollback ? previousVersion : "",
    canRollback,
    lastResult: String(stateMeta.lastResult || "ok"),
    failedVersion: String(stateMeta.failedVersion || ""),
    lastError: String(stateMeta.lastError || ""),
    lastSwitchAt: String(stateMeta.updatedAt || ""),
    lastBackupFile: String(stateMeta.backupFile || ""),
  };
}

function getEnvDefaults(os, lib) {
  let repo = DEFAULT_REPO;
  try {
    repo = normalizeRepo(os.getenv("KTAB_UPDATE_REPO") || DEFAULT_REPO);
  } catch (_) {
    repo = DEFAULT_REPO;
  }
  let proxy = "";
  try {
    proxy = normalizeGithubProxy(os.getenv("KTAB_GITHUB_PROXY") || "", lib);
  } catch (_) {
    proxy = "";
  }
  const rawAuto = String(os.getenv("KTAB_AUTO_CHECK_UPDATE") || "true")
    .trim()
    .toLowerCase();
  const autoCheck = rawAuto !== "false" && rawAuto !== "0" && rawAuto !== "off";
  const channel = normalizeChannel(os.getenv("KTAB_UPDATE_CHANNEL") || "stable");
  let token = "";
  try {
    token = sanitizeToken(os.getenv("KTAB_GITHUB_TOKEN") || "");
  } catch (_) {
    token = "";
  }
  return { repo, proxy, autoCheck, channel, token };
}

function getOrCreateUpdateRecord(app, os, RecordCtor, lib) {
  try {
    const list = app.findRecordsByFilter(
      "system_update",
      "id != ''",
      "-created",
      1,
      0
    );
    if (list && list.length > 0) return list[0];
  } catch (_) {}

  if (!RecordCtor) return null;
  const defaults = getEnvDefaults(os, lib);
  const col = app.findCollectionByNameOrId("system_update");
  const rec = new RecordCtor(col);
  rec.set("repo", defaults.repo);
  rec.set("channel", defaults.channel);
  rec.set("auto_check", defaults.autoCheck);
  rec.set("github_proxy", defaults.proxy);
  rec.set("github_token", defaults.token);
  rec.set("last_status", "idle");
  rec.set("last_message", "");
  rec.set("history", []);
  app.save(rec);
  return rec;
}

function parseHistory(rec) {
  try {
    // PocketBase Goja JSON 字段必须使用 getString() 读取，严禁直接 get()（PIT-24）
    const rawStr = String(rec.getString("history") || "").trim();
    if (!rawStr) return [];
    const parsed = JSON.parse(rawStr);
    if (!Array.isArray(parsed)) return [];
    const out = [];
    for (let i = 0; i < parsed.length; i++) {
      const item = parsed[i];
      if (item && typeof item === "object" && typeof item.version === "string") {
        out.push(item);
      }
    }
    return out;
  } catch (_) {
    return [];
  }
}

function resolveEffectiveToken(rec, os) {
  const dbToken = rec ? rec.getString("github_token") : "";
  if (dbToken) return dbToken;
  try {
    return sanitizeToken(os.getenv("KTAB_GITHUB_TOKEN") || "");
  } catch (_) {
    return "";
  }
}

function resolveEffectiveProxy(rec, os, lib) {
  const dbProxy = rec ? rec.getString("github_proxy") : "";
  if (dbProxy) return dbProxy;
  try {
    return normalizeGithubProxy(os.getenv("KTAB_GITHUB_PROXY") || "", lib);
  } catch (_) {
    return "";
  }
}

function serializeUpdateStatus(rec, app, os, lib) {
  const runtime = readRuntimeInfo(app, os, lib);
  const envDefaults = getEnvDefaults(os, lib);

  const repo = (rec && rec.getString("repo")) || envDefaults.repo;
  const channel = normalizeChannel(
    (rec && rec.getString("channel")) || envDefaults.channel
  );
  const autoCheck = rec ? Boolean(rec.getBool("auto_check")) : envDefaults.autoCheck;
  const githubProxy = resolveEffectiveProxy(rec, os, lib);
  const hasGithubToken = Boolean(resolveEffectiveToken(rec, os));

  const latestVersion = cleanVersion(rec && rec.getString("latest_version"));
  const hasUpdate = Boolean(
    latestVersion &&
      isValidSemver(latestVersion) &&
      compareSemver(latestVersion, runtime.currentVersion) > 0
  );

  return {
    bootId: runtime.bootId,
    supervised: runtime.supervised,
    currentVersion: runtime.currentVersion,
    imageVersion: runtime.imageVersion,
    builtAt: runtime.builtAt,
    commit: runtime.commit,
    activeSource: runtime.activeSource,
    canRollback: runtime.canRollback,
    previousVersion: runtime.previousVersion,
    lastSwitchResult: runtime.lastResult,
    failedVersion: runtime.failedVersion,
    lastSwitchError: runtime.lastError,
    lastSwitchAt: runtime.lastSwitchAt,
    lastBackupFile: runtime.lastBackupFile,
    hasUpdate,
    config: {
      repo,
      channel,
      autoCheck,
      githubProxy,
      hasGithubToken,
    },
    latest: latestVersion
      ? {
          version: latestVersion,
          tag: (rec && rec.getString("latest_tag")) || "v" + latestVersion,
          publishedAt: (rec && rec.getString("latest_published_at")) || "",
          notes: (rec && rec.getString("latest_notes")) || "",
          htmlUrl: (rec && rec.getString("latest_html_url")) || "",
          assetUrl: (rec && rec.getString("latest_asset_url")) || "",
          assetSize: Number((rec && rec.getInt("latest_asset_size")) || 0),
          sha256: (rec && rec.getString("latest_sha256")) || "",
        }
      : null,
    lastCheckedAt: (rec && rec.getString("last_checked_at")) || "",
    lastCheckedAtMs: Number((rec && rec.getFloat("last_checked_at_ms")) || 0),
    lastStatus: (rec && rec.getString("last_status")) || "idle",
    lastMessage: (rec && rec.getString("last_message")) || "",
    history: rec ? parseHistory(rec).slice(0, 20) : [],
  };
}

function parseLocationHeader(rawHeaders) {
  const lines = String(rawHeaders || "").split(/\r?\n/);
  let loc = "";
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^location\s*:\s*(.+)$/i);
    if (m) loc = m[1].trim();
  }
  return loc;
}

/**
 * 逐跳防 SSRF 安全 HTTP 请求（不启用 curl -L，每跳校验公网地址，且仅对 GitHub 官方域附带 Token，
 * 杜绝 302 跳转至 objects.githubusercontent.com / S3 时因重复 Authorization 头触发 HTTP 400 或泄漏凭据）。
 */
function curlFetchSafe(os, lib, initialUrl, opts) {
  const maxTimeSec = String((opts && opts.maxTimeSec) || 20);
  const maxBytes = String((opts && opts.maxBytes) || MAX_OTA_ARCHIVE_BYTES);
  const githubToken = (opts && opts.githubToken) || "";
  const acceptHeader = (opts && opts.accept) || "";
  const destFile = (opts && opts.destFile) || "";
  const stopOnRedirectMatch = (opts && opts.stopOnRedirectMatch) || null;

  const tempBase =
    os.tempDir() +
    "/ktab-ota-http-" +
    Date.now() +
    "-" +
    Math.floor(Math.random() * 1000000);
  const hdrFile = tempBase + ".hdr";
  const bodyFile = destFile || tempBase + ".body";

  const initialCheck = lib.validateSafeUrl(initialUrl);
  if (!initialCheck || !initialCheck.ok || !initialCheck.parsed) {
    throw new Error(
      ((initialCheck && initialCheck.reason) || "目标请求地址未通过安全校验") +
        "：" +
        initialUrl
    );
  }
  let currentParsed = initialCheck.parsed;
  let currentUrl = currentParsed.href;

  try {
    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
      const parsed = currentParsed;

      const args = [
        "--globoff",
        "-sS",
        "--max-time",
        maxTimeSec,
        "--max-filesize",
        maxBytes,
        "-D",
        hdrFile,
        "-o",
        bodyFile,
        "-w",
        "%{http_code}",
        "-H",
        "User-Agent: ktab-updater/1.2",
      ];

      if (acceptHeader) {
        args.push("-H", "Accept: " + acceptHeader);
      }
      if (
        githubToken &&
        (parsed.hostname === "api.github.com" || parsed.hostname === "github.com")
      ) {
        args.push("-H", "Authorization: Bearer " + githubToken);
      }
      args.push(currentUrl);

      let statusOut = "";
      try {
        statusOut = bytesToStr(os.cmd("curl", ...args).output(), lib).trim();
      } catch (err) {
        throw new Error(
          "网络请求失败 (" + parsed.hostname + "): " + String((err && err.message) || err)
        );
      }

      const httpCode = Number(statusOut.slice(-3)) || 0;
      const rawHeaders = fileExists(os, hdrFile)
        ? bytesToStr(os.readFile(hdrFile), lib)
        : "";

      if (
        httpCode === 301 ||
        httpCode === 302 ||
        httpCode === 303 ||
        httpCode === 307 ||
        httpCode === 308
      ) {
        const loc = parseLocationHeader(rawHeaders);
        if (!loc) {
          throw new Error("远端返回重定向 (" + httpCode + ") 但缺少 Location 响应头");
        }
        const resolved = lib.resolveRelativeUrl(parsed, loc);
        const nextCheck = resolved ? lib.validateSafeUrl(resolved) : null;
        if (!nextCheck || !nextCheck.ok || !nextCheck.parsed) {
          throw new Error(
            (nextCheck && nextCheck.reason) || "拦截到不安全的重定向目标地址"
          );
        }
        const safeNext = nextCheck.parsed.href;
        if (stopOnRedirectMatch && stopOnRedirectMatch.test(safeNext)) {
          return {
            httpCode,
            finalUrl: safeNext,
            redirectLocation: safeNext,
            bodyText: "",
          };
        }
        currentParsed = nextCheck.parsed;
        currentUrl = safeNext;
        continue;
      }

      const bodyText = destFile
        ? ""
        : fileExists(os, bodyFile)
          ? bytesToStr(os.readFile(bodyFile), lib)
          : "";

      return {
        httpCode,
        finalUrl: currentUrl,
        redirectLocation: "",
        bodyText,
      };
    }
    throw new Error("重定向次数超过安全上限 (" + MAX_REDIRECT_HOPS + ")");
  } finally {
    try {
      os.remove(hdrFile);
    } catch (_) {}
    if (!destFile) {
      try {
        os.remove(bodyFile);
      } catch (_) {}
    }
  }
}

function parseSha256Text(raw) {
  const m = String(raw || "")
    .trim()
    .match(/\b([a-fA-F0-9]{64})\b/);
  return m ? m[1].toLowerCase() : "";
}

function fetchSha256FromUrl(os, lib, shaUrl, githubProxy, githubToken) {
  const candidates = [];
  if (githubProxy) candidates.push(buildProxiedUrl(githubProxy, shaUrl));
  candidates.push(shaUrl);

  for (let i = 0; i < candidates.length; i++) {
    try {
      const res = curlFetchSafe(os, lib, candidates[i], {
        maxTimeSec: 15,
        maxBytes: 16384,
        githubToken,
      });
      if (res.httpCode >= 200 && res.httpCode < 300) {
        const digest = parseSha256Text(res.bodyText);
        if (digest) return digest;
      }
    } catch (_) {}
  }
  return "";
}

/**
 * 查询最新可用 Release：
 *  1. 优先调用 GitHub Releases REST API（支持稳定版 / 预览版通道、Release Notes 与原生 digest）；
 *  2. 若国内无 Token 触发 API 403 限流或 api.github.com 超时，在稳定版通道自动降级探测
 *     github.com/<repo>/releases/latest 重定向与 .sha256 校验文件，确保仅配 GITHUB_PROXY 也能发现更新。
 */
function discoverLatestRelease(os, lib, options) {
  const repo = normalizeRepo(options.repo);
  const channel = normalizeChannel(options.channel);
  const githubProxy = normalizeGithubProxy(options.githubProxy || "", lib);
  const githubToken = sanitizeToken(options.githubToken || "");

  let apiError = "";
  try {
    const apiUrl = "https://api.github.com/repos/" + repo + "/releases?per_page=15";
    const apiRes = curlFetchSafe(os, lib, apiUrl, {
      maxTimeSec: 15,
      maxBytes: 2097152,
      githubToken,
      accept: "application/vnd.github+json",
    });

    if (apiRes.httpCode >= 200 && apiRes.httpCode < 300) {
      const releases = JSON.parse(apiRes.bodyText || "[]");
      if (!Array.isArray(releases)) {
        throw new Error("GitHub Releases API 响应格式异常");
      }

      let best = null;
      for (let i = 0; i < releases.length; i++) {
        const rel = releases[i];
        if (!rel || rel.draft) continue;
        const tagName = String(rel.tag_name || "").trim();
        if (!tagName || /^ext-v/i.test(tagName)) continue; // 跳过纯 Chrome 扩展独立标签
        const ver = cleanVersion(tagName);
        if (!isValidSemver(ver)) continue;
        const isPre = Boolean(rel.prerelease) || ver.indexOf("-") >= 0;
        if (channel === "stable" && isPre) continue;

        const assets = Array.isArray(rel.assets) ? rel.assets : [];
        let tarAsset = null;
        let shaAsset = null;
        for (let j = 0; j < assets.length; j++) {
          const a = assets[j];
          const name = String((a && a.name) || "");
          if (/^ktab-ota-.*\.tar\.gz$/i.test(name)) tarAsset = a;
          else if (/^ktab-ota-.*\.tar\.gz\.sha256$/i.test(name)) shaAsset = a;
        }
        // 仅选取已附带 ktab-ota 在线更新包的 Release
        if (!tarAsset || !tarAsset.browser_download_url) continue;

        if (!best || compareSemver(ver, best.version) > 0) {
          let sha256 = "";
          if (typeof tarAsset.digest === "string" && tarAsset.digest.indexOf("sha256:") === 0) {
            sha256 = parseSha256Text(tarAsset.digest.slice(7));
          }
          best = {
            version: ver,
            tag: tagName,
            publishedAt: String(rel.published_at || ""),
            notes: String(rel.body || "").slice(0, 30000),
            htmlUrl:
              String(rel.html_url || "") ||
              "https://github.com/" + repo + "/releases/tag/" + tagName,
            assetUrl: String(tarAsset.browser_download_url),
            assetSize: Number(tarAsset.size || 0),
            sha256Url: shaAsset ? String(shaAsset.browser_download_url || "") : "",
            sha256,
          };
        }
      }

      if (!best) {
        return null;
      }

      if (!best.sha256 && best.sha256Url) {
        best.sha256 = fetchSha256FromUrl(
          os,
          lib,
          best.sha256Url,
          githubProxy,
          githubToken
        );
      }
      return best;
    }

    apiError = "GitHub API 返回 HTTP " + apiRes.httpCode;
    if (apiRes.httpCode === 403 || apiRes.httpCode === 429) {
      apiError += "（触发匿名访问频率限制，可配置 GITHUB_TOKEN 或 GITHUB_PROXY）";
    }
  } catch (err) {
    apiError = String((err && err.message) || err);
  }

  // Fallback：当 api.github.com 受限或超时，尝试通过 releases/latest 重定向探测最新稳定版
  if (channel === "stable") {
    const latestPageUrl = "https://github.com/" + repo + "/releases/latest";
    const probeUrls = githubProxy
      ? [buildProxiedUrl(githubProxy, latestPageUrl), latestPageUrl]
      : [latestPageUrl];

    for (let i = 0; i < probeUrls.length; i++) {
      try {
        const probe = curlFetchSafe(os, lib, probeUrls[i], {
          maxTimeSec: 12,
          maxBytes: 65536,
          stopOnRedirectMatch: /\/releases\/tag\/v?\d+\.\d+\.\d+/i,
        });
        const target = probe.redirectLocation || probe.finalUrl || "";
        const m = target.match(/\/releases\/tag\/(v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/i);
        if (m) {
          const tag = m[1];
          const ver = cleanVersion(tag);
          const assetUrl =
            "https://github.com/" +
            repo +
            "/releases/download/" +
            tag +
            "/ktab-ota-v" +
            ver +
            ".tar.gz";
          const sha256Url = assetUrl + ".sha256";
          const sha256 = fetchSha256FromUrl(
            os,
            lib,
            sha256Url,
            githubProxy,
            githubToken
          );
          if (sha256) {
            return {
              version: ver,
              tag,
              publishedAt: "",
              notes: "通过 GitHub Release 页面重定向检测到的最新稳定版（详情请点击查看 Release 页面）。",
              htmlUrl: "https://github.com/" + repo + "/releases/tag/" + tag,
              assetUrl,
              assetSize: 0,
              sha256Url,
              sha256,
            };
          }
        }
      } catch (_) {}
    }
  }

  throw new Error(apiError || "无法连接 GitHub 获取版本信息，请检查网络或配置 GITHUB_PROXY");
}

function computeFileSha256(os, lib, filePath) {
  try {
    const out = bytesToStr(os.cmd("sha256sum", filePath).output(), lib);
    const hash = parseSha256Text(out);
    if (hash) return hash;
  } catch (_) {}
  try {
    const out = bytesToStr(os.cmd("shasum", "-a", "256", filePath).output(), lib);
    const hash = parseSha256Text(out);
    if (hash) return hash;
  } catch (_) {}
  throw new Error("当前运行环境无法计算文件 SHA-256 校验值");
}

function verifyAndExtractArchive(os, lib, archivePath, extractDir) {
  let listOut = "";
  try {
    listOut = bytesToStr(os.cmd("tar", "-tzf", archivePath).output(), lib);
  } catch (err) {
    throw new Error("更新包 tar.gz 损坏或无法读取：" + String((err && err.message) || err));
  }

  const entries = listOut
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (entries.length === 0) {
    throw new Error("更新包内容为空");
  }

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (
      entry.charAt(0) === "/" ||
      entry.indexOf("\\") >= 0 ||
      /(^|\/)\.\.(\/|$)/.test(entry)
    ) {
      throw new Error("安全拦截：更新包包含非法路径条目 (" + entry + ")");
    }
  }

  os.mkdirAll(extractDir, 0o755);
  os.cmd("tar", "-xzf", archivePath, "-C", extractDir).output();

  // 禁止包含任何软硬符号链接逃逸目录
  try {
    const symlinks = bytesToStr(
      os.cmd("find", extractDir, "-type", "l").output(),
      lib
    ).trim();
    if (symlinks) {
      throw new Error("安全拦截：更新包中禁止包含符号链接");
    }
  } catch (err) {
    if (String(err).indexOf("安全拦截") >= 0) throw err;
  }

  if (!isValidExtractedRelease(os, extractDir)) {
    throw new Error(
      "更新包结构不完整（必须包含 pb_public/index.html、pb_hooks/main.pb.js 与 pb_migrations/）"
    );
  }
}

function formatCompactTs(date) {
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

function createPreSwitchBackup(e, app, os, labelVersion) {
  const backupCtx = resolveGoContext(e, app);
  if (!backupCtx) {
    throw new Error("无法获取 PocketBase 备份上下文");
  }
  const fileName =
    "ktab-pre-update-v" +
    cleanVersion(labelVersion) +
    "-" +
    formatCompactTs(new Date()) +
    ".zip";
  app.createBackup(backupCtx, fileName);

  // 仅清理自动升级产生的 ktab-pre-update-* 快照（保留最近 5 份），不影响用户手动/WebDAV 备份
  try {
    const backupsDir = app.dataDir() + "/backups";
    const entries = os.readDir(backupsDir) || [];
    const autoZips = [];
    for (let i = 0; i < entries.length; i++) {
      const name = entries[i].name();
      if (name && name.indexOf("ktab-pre-update-") === 0 && name.endsWith(".zip")) {
        autoZips.push(name);
      }
    }
    autoZips.sort();
    while (autoZips.length > 5) {
      const oldest = autoZips.shift();
      try {
        os.remove(backupsDir + "/" + oldest);
      } catch (_) {}
      try {
        os.remove(backupsDir + "/" + oldest + ".attrs");
      } catch (_) {}
    }
  } catch (_) {}

  return fileName;
}

function triggerSupervisorHotRestart(os, lib, dataDir) {
  const pidFile =
    String(os.getenv("KTAB_PB_PID_FILE") || "").trim() ||
    dataDir + "/ota/pb.pid";
  let pid = "";
  if (fileExists(os, pidFile)) {
    const raw = bytesToStr(os.readFile(pidFile), lib).trim();
    if (/^\d+$/.test(raw)) pid = raw;
  }

  // 若读取到精确子进程 PID 则向其发送 SIGTERM；否则回退向 sh 的父进程 ($PPID = PocketBase) 发送 SIGTERM
  const script = pid
    ? "sleep 0.8; kill -TERM " + pid + " 2>/dev/null || true"
    : 'PB_TARGET="$PPID"; sleep 0.8; kill -TERM "$PB_TARGET" 2>/dev/null || true';

  const cmd = os.cmd("sh", "-c", script);
  if (typeof cmd.start === "function") {
    cmd.start();
  } else {
    cmd.output();
  }
}

function acquireUpdateLock(app) {
  const store = app.store();
  const now = Date.now();
  const existing = Number(store.get(UPDATE_LOCK_KEY) || 0);
  if (existing > 0 && now - existing < UPDATE_LOCK_TTL_MS) {
    return false;
  }
  store.set(UPDATE_LOCK_KEY, String(now));
  return true;
}

function releaseUpdateLock(app) {
  try {
    app.store().remove(UPDATE_LOCK_KEY);
  } catch (_) {}
}

function appendHistory(rec, entry) {
  const history = parseHistory(rec);
  history.unshift(entry);
  rec.set("history", history.slice(0, 20));
}

// ============================================================================
// HTTP 路由处理器导出
// ============================================================================

function handleGetUpdateStatus(e, ctx) {
  if (!requireAdmin(e, ctx)) return;
  const lib = resolveLib(ctx);
  const rec = getOrCreateUpdateRecord(ctx.app, ctx.os, ctx.RecordCtor, lib);
  return e.json(200, serializeUpdateStatus(rec, ctx.app, ctx.os, lib));
}

function handleSaveUpdateConfig(e, ctx) {
  if (!requireAdmin(e, ctx)) return;
  const lib = resolveLib(ctx);
  const body = lib.readBody(e);

  let repo;
  let githubProxy;
  let githubToken;
  try {
    repo = normalizeRepo(body.repo);
    githubProxy = normalizeGithubProxy(body.githubProxy, lib);
    githubToken =
      typeof body.githubToken === "string" ? sanitizeToken(body.githubToken) : "";
  } catch (err) {
    return lib.jsonError(e, 400, String((err && err.message) || err));
  }

  const channel = normalizeChannel(body.channel);
  const autoCheck = body.autoCheck !== undefined ? Boolean(body.autoCheck) : true;

  const rec = getOrCreateUpdateRecord(ctx.app, ctx.os, ctx.RecordCtor, lib);
  const prevRepo = rec.getString("repo");
  const prevChannel = rec.getString("channel");

  rec.set("repo", repo);
  rec.set("channel", channel);
  rec.set("auto_check", autoCheck);
  rec.set("github_proxy", githubProxy);

  if (body.clearGithubToken === true) {
    rec.set("github_token", "");
  } else if (githubToken) {
    rec.set("github_token", githubToken);
  }

  // 切换仓库或发布通道时清空旧缓存的远端版本，避免展示旧通道残留结果
  if (prevRepo !== repo || prevChannel !== channel) {
    rec.set("latest_version", "");
    rec.set("latest_tag", "");
    rec.set("latest_published_at", "");
    rec.set("latest_notes", "");
    rec.set("latest_html_url", "");
    rec.set("latest_asset_url", "");
    rec.set("latest_asset_size", 0);
    rec.set("latest_sha256_url", "");
    rec.set("latest_sha256", "");
  }

  ctx.app.save(rec);
  return e.json(200, {
    ok: true,
    message: "系统更新配置已保存",
    status: serializeUpdateStatus(rec, ctx.app, ctx.os, lib),
  });
}

function executeReleaseCheck(rec, app, os, lib, draftOverrides) {
  const repo = normalizeRepo(
    (draftOverrides && draftOverrides.repo !== undefined
      ? draftOverrides.repo
      : rec.getString("repo")) || DEFAULT_REPO
  );
  const channel = normalizeChannel(
    (draftOverrides && draftOverrides.channel !== undefined
      ? draftOverrides.channel
      : rec.getString("channel")) || "stable"
  );
  const githubProxy =
    draftOverrides && draftOverrides.githubProxy !== undefined
      ? normalizeGithubProxy(draftOverrides.githubProxy, lib)
      : resolveEffectiveProxy(rec, os, lib);
  const githubToken =
    draftOverrides &&
    typeof draftOverrides.githubToken === "string" &&
    draftOverrides.githubToken.trim()
      ? sanitizeToken(draftOverrides.githubToken)
      : resolveEffectiveToken(rec, os);

  const now = new Date();
  rec.set("last_checked_at", now.toISOString());
  rec.set("last_checked_at_ms", now.getTime());

  try {
    const found = discoverLatestRelease(os, lib, {
      repo,
      channel,
      githubProxy,
      githubToken,
    });
    const runtime = readRuntimeInfo(app, os, lib);

    if (!found) {
      rec.set("latest_version", "");
      rec.set("latest_tag", "");
      rec.set("latest_notes", "");
      rec.set("latest_asset_url", "");
      rec.set("latest_sha256", "");
      rec.set("last_status", "ok");
      rec.set("last_message", "仓库暂无已发布的 OTA 更新包");
      app.save(rec);
      return { found: null, hasUpdate: false };
    }

    rec.set("latest_version", found.version);
    rec.set("latest_tag", found.tag);
    rec.set("latest_published_at", found.publishedAt);
    rec.set("latest_notes", found.notes);
    rec.set("latest_html_url", found.htmlUrl);
    rec.set("latest_asset_url", found.assetUrl);
    rec.set("latest_asset_size", found.assetSize);
    rec.set("latest_sha256_url", found.sha256Url);
    rec.set("latest_sha256", found.sha256);
    rec.set("last_status", "ok");

    const hasUpdate = compareSemver(found.version, runtime.currentVersion) > 0;
    rec.set(
      "last_message",
      hasUpdate
        ? "发现新版本 v" + found.version + " 可供在线升级"
        : "当前已是最新版本 (v" + runtime.currentVersion + ")"
    );
    app.save(rec);
    return { found, hasUpdate };
  } catch (err) {
    const msg = String((err && err.message) || err);
    rec.set("last_status", "error");
    rec.set("last_message", msg);
    app.save(rec);
    throw new Error(msg);
  }
}

function handleCheckUpdate(e, ctx) {
  if (!requireAdmin(e, ctx)) return;
  const lib = resolveLib(ctx);
  const body = lib.readBody(e);
  const rec = getOrCreateUpdateRecord(ctx.app, ctx.os, ctx.RecordCtor, lib);

  try {
    const result = executeReleaseCheck(rec, ctx.app, ctx.os, lib, body);
    const status = serializeUpdateStatus(rec, ctx.app, ctx.os, lib);
    return e.json(200, {
      ok: true,
      hasUpdate: result.hasUpdate,
      message: rec.getString("last_message"),
      status,
    });
  } catch (err) {
    return lib.jsonError(e, 400, String((err && err.message) || err), {
      status: serializeUpdateStatus(rec, ctx.app, ctx.os, lib),
    });
  }
}

function handleApplyUpdate(e, ctx) {
  if (!requireAdmin(e, ctx)) return;
  const lib = resolveLib(ctx);
  const runtime = readRuntimeInfo(ctx.app, ctx.os, lib);

  if (!runtime.supervised) {
    return lib.jsonError(
      e,
      400,
      "当前容器尚未启用内置 OTA 守护入口（entrypoint.sh），请在宿主机执行一次 docker compose up -d --build 升级容器底座后即可永久使用网页一键热更新。"
    );
  }

  if (!acquireUpdateLock(ctx.app)) {
    return lib.jsonError(e, 409, "已有在线更新任务正在执行中，请稍候");
  }

  const rec = getOrCreateUpdateRecord(ctx.app, ctx.os, ctx.RecordCtor, lib);
  const body = lib.readBody(e);
  const otaDir = ctx.app.dataDir() + "/ota";
  const jobStageDir =
    otaDir + "/staging/job-" + Date.now() + "-" + Math.floor(Math.random() * 10000);

  try {
    // 确保拿到最新 Release 下载地址与 SHA-256 摘要
    let targetVer = cleanVersion(rec.getString("latest_version"));
    let assetUrl = rec.getString("latest_asset_url");
    let sha256Url = rec.getString("latest_sha256_url");
    let expectedSha = rec.getString("latest_sha256");

    if (!targetVer || !assetUrl || body.refresh === true) {
      const checked = executeReleaseCheck(rec, ctx.app, ctx.os, lib, null);
      if (!checked.found) {
        throw new Error("未查询到可安装的在线更新包");
      }
      targetVer = checked.found.version;
      assetUrl = checked.found.assetUrl;
      sha256Url = checked.found.sha256Url;
      expectedSha = checked.found.sha256;
    }

    if (!isValidSemver(targetVer)) {
      throw new Error("远端版本号格式不合法：" + targetVer);
    }
    if (
      body.force !== true &&
      compareSemver(targetVer, runtime.currentVersion) <= 0
    ) {
      throw new Error("当前运行版本 v" + runtime.currentVersion + " 已是最新，无需重复升级");
    }

    const githubProxy = resolveEffectiveProxy(rec, ctx.os, lib);
    const githubToken = resolveEffectiveToken(rec, ctx.os);

    if (!expectedSha && sha256Url) {
      expectedSha = fetchSha256FromUrl(
        ctx.os,
        lib,
        sha256Url,
        githubProxy,
        githubToken
      );
    }
    expectedSha = parseSha256Text(expectedSha);
    if (!expectedSha) {
      throw new Error("未获取到官方 Release 的 SHA-256 签名摘要，已拒绝不安全安装");
    }

    ctx.os.mkdirAll(jobStageDir, 0o755);
    const archivePath = jobStageDir + "/release.tar.gz";
    const extractDir = jobStageDir + "/extracted";

    const downloadCandidates = [];
    if (githubProxy) {
      downloadCandidates.push(buildProxiedUrl(githubProxy, assetUrl));
    }
    downloadCandidates.push(assetUrl);

    let downloaded = false;
    let lastDlErr = "";
    for (let i = 0; i < downloadCandidates.length; i++) {
      try {
        const res = curlFetchSafe(ctx.os, lib, downloadCandidates[i], {
          maxTimeSec: 180,
          maxBytes: MAX_OTA_ARCHIVE_BYTES,
          githubToken,
          destFile: archivePath,
        });
        if (res.httpCode >= 200 && res.httpCode < 300) {
          downloaded = true;
          break;
        }
        lastDlErr = "下载返回 HTTP " + res.httpCode;
      } catch (err) {
        lastDlErr = String((err && err.message) || err);
      }
    }

    if (!downloaded) {
      throw new Error(
        "下载更新包失败：" +
          (lastDlErr || "网络超时") +
          (githubProxy ? "" : "（国内网络建议先配置 GITHUB_PROXY 加速地址）")
      );
    }

    // 1. 强制 SHA-256 校验
    const actualSha = computeFileSha256(ctx.os, lib, archivePath);
    if (actualSha !== expectedSha) {
      throw new Error(
        "更新包 SHA-256 校验不一致（期望 " +
          expectedSha.slice(0, 12) +
          "...，实际 " +
          actualSha.slice(0, 12) +
          "...），已拦截安装"
      );
    }

    // 2. 防 Tar-Slip / 符号链接安全解压与目录结构核验
    verifyAndExtractArchive(ctx.os, lib, archivePath, extractDir);

    // 3. 原子落盘至持久化目录 /pb/pb_data/ota/releases/<targetVer>
    const releasesDir = otaDir + "/releases";
    ctx.os.mkdirAll(releasesDir, 0o755);
    const finalReleaseDir = releasesDir + "/" + targetVer;
    try {
      ctx.os.removeAll(finalReleaseDir);
    } catch (_) {}
    ctx.os.rename(extractDir, finalReleaseDir);

    // 4. 切换前自动创建一致性 SQLite 备份快照
    const backupFile = createPreSwitchBackup(e, ctx.app, ctx.os, targetVer);

    // 5. 写入热切换指令 pending.json 并记录升级历史
    const pendingPayload = JSON.stringify(
      {
        targetVersion: targetVer,
        previousVersion: runtime.currentVersion,
        backupFile,
        requestedAt: new Date().toISOString(),
      },
      null,
      2
    );
    ctx.os.writeFile(otaDir + "/pending.json", pendingPayload, 0o644);
    ctx.os.writeFile(otaDir + "/restart.flag", targetVer, 0o644);

    const msg =
      "已准备就绪并校验通过，正在由 v" +
      runtime.currentVersion +
      " 热切换至 v" +
      targetVer;
    rec.set("last_status", "ok");
    rec.set("last_message", msg);
    appendHistory(rec, {
      action: "upgrade",
      fromVersion: runtime.currentVersion,
      version: targetVer,
      backupFile,
      at: new Date().toISOString(),
      ok: true,
      message: msg,
    });
    ctx.app.save(rec);

    // 清理临时下载包，保留 releases/<targetVer>
    try {
      ctx.os.removeAll(jobStageDir);
    } catch (_) {}
    releaseUpdateLock(ctx.app);

    // 6. 异步触发守护进程热重启（延迟 0.8s 确保当前 HTTP 200 JSON 完整刷回客户端）
    triggerSupervisorHotRestart(ctx.os, lib, ctx.app.dataDir());

    return e.json(200, {
      ok: true,
      restarting: true,
      previousBootId: runtime.bootId,
      fromVersion: runtime.currentVersion,
      targetVersion: targetVer,
      backupFile,
      message: msg,
    });
  } catch (err) {
    try {
      ctx.os.removeAll(jobStageDir);
    } catch (_) {}
    releaseUpdateLock(ctx.app);

    const errMsg = String((err && err.message) || err);
    rec.set("last_status", "error");
    rec.set("last_message", errMsg);
    appendHistory(rec, {
      action: "upgrade",
      fromVersion: runtime.currentVersion,
      version: cleanVersion(rec.getString("latest_version")) || "unknown",
      backupFile: "",
      at: new Date().toISOString(),
      ok: false,
      message: errMsg,
    });
    try {
      ctx.app.save(rec);
    } catch (_) {}

    return lib.jsonError(e, 400, errMsg, {
      status: serializeUpdateStatus(rec, ctx.app, ctx.os, lib),
    });
  }
}

function handleRollbackUpdate(e, ctx) {
  if (!requireAdmin(e, ctx)) return;
  const lib = resolveLib(ctx);
  const runtime = readRuntimeInfo(ctx.app, ctx.os, lib);

  if (!runtime.supervised) {
    return lib.jsonError(e, 400, "当前实例未运行在容器守护模式下，不支持在线热回滚");
  }
  if (!runtime.canRollback || !runtime.previousVersion) {
    return lib.jsonError(e, 400, "当前没有可回滚的上一版本记录");
  }
  if (!acquireUpdateLock(ctx.app)) {
    return lib.jsonError(e, 409, "已有更新或回滚任务正在执行中，请稍候");
  }

  const rec = getOrCreateUpdateRecord(ctx.app, ctx.os, ctx.RecordCtor, lib);
  const otaDir = ctx.app.dataDir() + "/ota";

  try {
    const targetVer = runtime.previousVersion;
    const backupFile = createPreSwitchBackup(e, ctx.app, ctx.os, "rollback-" + targetVer);

    const pendingPayload = JSON.stringify(
      {
        targetVersion: targetVer,
        previousVersion: runtime.currentVersion,
        backupFile,
        requestedAt: new Date().toISOString(),
      },
      null,
      2
    );
    ctx.os.mkdirAll(otaDir, 0o755);
    ctx.os.writeFile(otaDir + "/pending.json", pendingPayload, 0o644);
    ctx.os.writeFile(otaDir + "/restart.flag", targetVer, 0o644);

    const msg =
      "已创建回滚前备份，正在由 v" +
      runtime.currentVersion +
      " 回滚至 v" +
      targetVer;
    rec.set("last_status", "ok");
    rec.set("last_message", msg);
    appendHistory(rec, {
      action: "rollback",
      fromVersion: runtime.currentVersion,
      version: targetVer,
      backupFile,
      at: new Date().toISOString(),
      ok: true,
      message: msg,
    });
    ctx.app.save(rec);
    releaseUpdateLock(ctx.app);

    triggerSupervisorHotRestart(ctx.os, lib, ctx.app.dataDir());

    return e.json(200, {
      ok: true,
      restarting: true,
      previousBootId: runtime.bootId,
      fromVersion: runtime.currentVersion,
      targetVersion: targetVer,
      backupFile,
      message: msg,
    });
  } catch (err) {
    releaseUpdateLock(ctx.app);
    return lib.jsonError(e, 400, String((err && err.message) || err));
  }
}

function runScheduledUpdateCheck(ctx) {
  try {
    const lib = resolveLib(ctx);
    const rec = getOrCreateUpdateRecord(ctx.app, ctx.os, ctx.RecordCtor, lib);
    if (!rec || !rec.getBool("auto_check")) return;
    executeReleaseCheck(rec, ctx.app, ctx.os, lib, null);
  } catch (_) {
    // 后台定时检查静默忽略离线或限流异常，绝不影响主服务
  }
}

module.exports = {
  compareSemver,
  cleanVersion,
  isValidSemver,
  normalizeRepo,
  normalizeGithubProxy,
  buildProxiedUrl,
  handleGetUpdateStatus,
  handleSaveUpdateConfig,
  handleCheckUpdate,
  handleApplyUpdate,
  handleRollbackUpdate,
  runScheduledUpdateCheck,
};
