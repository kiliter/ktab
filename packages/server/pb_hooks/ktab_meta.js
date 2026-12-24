// ktab L3 站点元数据与 Favicon 抓取处理器（含逐跳手动重定向 SSRF 拦截、响应体积硬上限与 Cloudflare Worker 兜底）
// 文件名不以 .pb.js 结尾，由 main.pb.js 在路由回调中通过 require(__hooks + "/ktab_meta.js") 加载。
"use strict";

const MAX_REDIRECT_HOPS = 3;
const MAX_HTML_BYTES = 204800; // 200KB
const MAX_ICON_BYTES = 262144; // 256KB

class SsrfRedirectError extends Error {
  constructor(message) {
    super(message);
    this.name = "SsrfRedirectError";
  }
}

function parseCurlResponseHeaders(rawHeaderBlock) {
  const lines = String(rawHeaderBlock || "").split(/\r?\n/);
  const statusMatch = (lines[0] || "").match(/^HTTP\/\S+\s+(\d{3})/i);
  const statusCode = statusMatch ? parseInt(statusMatch[1], 10) : 0;
  const headers = {};
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    const idx = line.indexOf(":");
    if (idx > 0) {
      const k = line.slice(0, idx).trim().toLowerCase();
      const v = line.slice(idx + 1).trim();
      headers[k] = v;
    }
  }
  return { statusCode, headers };
}

/**
 * 在支持 getent ahosts 的容器环境下执行 DNS 预解析校验（拦截指向 127.0.0.1 / 169.254.169.254 / 私网的 DNS SSRF）
 * 并返回 curl --resolve 绑定参数彻底阻断 DNS Rebinding；若运行环境无 getent（如 macOS 宿主机或测试 mock），
 * 优雅回退返回空串以继续执行既有 validateSafeUrl + curl 抓取流程。
 */
function resolveAndValidateHostDns(parsedUrl, os, lib) {
  if (!parsedUrl || !parsedUrl.hostname || !os || typeof os.cmd !== "function") {
    return "";
  }
  const host = String(parsedUrl.hostname || "")
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "")
    .toLowerCase();
  if (!host || host.indexOf(":") !== -1 || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    return "";
  }

  let rawOut = "";
  try {
    rawOut = toString(os.cmd("getent", "ahosts", host).output());
  } catch (err) {
    if (err && err.name === "SsrfRedirectError") throw err;
    return "";
  }

  const lines = String(rawOut || "").split(/\r?\n/);
  const seenIps = Object.create(null);
  const validIpv4s = [];
  const validIpv6s = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const ipToken = line.split(/\s+/)[0];
    if (!ipToken || seenIps[ipToken]) continue;
    seenIps[ipToken] = true;

    const isV6 = ipToken.indexOf(":") !== -1;
    const probeUrl = isV6
      ? "http://[" + ipToken + "]/"
      : "http://" + ipToken + "/";
    const ipCheck = lib.validateSafeUrl(probeUrl);
    if (!ipCheck.ok) {
      throw new SsrfRedirectError(
        "目标域名 DNS 解析指向受限的私有或本地网络地址"
      );
    }
    if (isV6) {
      validIpv6s.push(ipToken);
    } else {
      validIpv4s.push(ipToken);
    }
  }

  const pinnedIp =
    validIpv4s.length > 0
      ? validIpv4s[0]
      : validIpv6s.length > 0
      ? "[" + validIpv6s[0] + "]"
      : "";
  if (!pinnedIp) return "";

  const effectivePort =
    parsedUrl.port || (parsedUrl.protocol === "https:" ? "443" : "80");
  return host + ":" + effectivePort + ":" + pinnedIp;
}

/**
 * 使用容器内置 curl（禁用 -L 自动跟随，强制 --proto "=http,https"，开启 --globoff 与 --max-filesize 硬上限）
 * 执行逐跳手动重定向抓取，每跳均强制重新运行 lib.validateSafeUrl() 与可选 getent DNS 锁定，彻底阻断 SSRF / DNS Rebinding 与大文件 OOM。
 */
function safeFetchViaCurl(initialParsed, options, os, lib) {
  if (!os || typeof os.cmd !== "function" || typeof os.tempDir !== "function") {
    return null;
  }

  let currentParsed = initialParsed;
  const maxBytes = options.maxBytes || MAX_HTML_BYTES;
  const timeoutSec = options.timeoutSec || 5;
  const tmpBase =
    os.tempDir().replace(/\/+$/, "") +
    "/ktab_meta_" +
    Date.now() +
    "_" +
    Math.floor(Math.random() * 100000);

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    const hdrFile = tmpBase + "_" + hop + ".hdr";
    const bodyFile = tmpBase + "_" + hop + ".body";

    try {
      const resolveEntry = resolveAndValidateHostDns(currentParsed, os, lib);
      const args = [
        "--globoff",
        "--proto",
        "=http,https",
        "-sS",
        "--max-time",
        String(timeoutSec),
        "--max-filesize",
        String(maxBytes),
        "-D",
        hdrFile,
        "-o",
        bodyFile,
      ];
      if (resolveEntry) {
        args.push("--resolve", resolveEntry);
      }
      const hdrs = options.headers || {};
      const keys = Object.keys(hdrs);
      for (let i = 0; i < keys.length; i++) {
        args.push("-H", keys[i] + ": " + hdrs[keys[i]]);
      }
      args.push(currentParsed.href);

      try {
        os.cmd("curl", ...args).output();
      } catch (_) {
        // curl 在超 --max-filesize (exit 63) 或超时时抛错，下面通过已落盘的 header/body 判断
      }

      const rawHdr = toString(os.readFile(hdrFile));
      const parsedHdr = parseCurlResponseHeaders(rawHdr);
      if (!parsedHdr.statusCode) {
        throw new Error("Upstream unreachable");
      }

      const code = parsedHdr.statusCode;
      if (code === 301 || code === 302 || code === 303 || code === 307 || code === 308) {
        const location = parsedHdr.headers["location"] || "";
        if (!location) {
          return { statusCode: code, headers: parsedHdr.headers, bodyBytes: [], finalParsed: currentParsed };
        }
        if (hop === MAX_REDIRECT_HOPS) {
          throw new SsrfRedirectError("目标站点重定向次数过多");
        }
        const nextHref = lib.resolveRelativeUrl(currentParsed, location);
        const nextCheck = lib.validateSafeUrl(nextHref);
        if (!nextCheck.ok) {
          throw new SsrfRedirectError(nextCheck.reason || "拦截到指向内网或非法地址的重定向");
        }
        currentParsed = nextCheck.parsed;
        continue;
      }

      let bodyBytes = [];
      try {
        bodyBytes = os.readFile(bodyFile) || [];
      } catch (_) {
        bodyBytes = [];
      }

      return {
        statusCode: code,
        headers: parsedHdr.headers,
        bodyBytes,
        finalParsed: currentParsed,
      };
    } finally {
      try {
        os.remove(hdrFile);
      } catch (_) {}
      try {
        os.remove(bodyFile);
      } catch (_) {}
    }
  }

  throw new SsrfRedirectError("目标站点重定向次数过多");
}

function fetchIconAsDataUrl(iconUrl, timeoutSec, ctx) {
  if (!iconUrl) return "";
  const { os, lib } = ctx;
  const iconCheck = lib.validateSafeUrl(iconUrl);
  if (!iconCheck.ok) return "";

  try {
    const curlRes = safeFetchViaCurl(
      iconCheck.parsed,
      {
        timeoutSec: Math.min(timeoutSec, 5),
        maxBytes: MAX_ICON_BYTES,
        headers: {
          "User-Agent": "ktab-icon-fetcher/1.0",
          Accept: "image/*,*/*;q=0.8",
        },
      },
      os,
      lib
    );

    if (!curlRes) {
      return "";
    }

    const statusCode = curlRes.statusCode;
    const ct = String(curlRes.headers["content-type"] || "");
    const bodyBytes = curlRes.bodyBytes;
    const finalHref = curlRes.finalParsed.href;

    if (
      statusCode < 200 ||
      statusCode >= 300 ||
      !bodyBytes ||
      bodyBytes.length === 0 ||
      bodyBytes.length > MAX_ICON_BYTES
    ) {
      return "";
    }

    const mime = ct.split(";")[0].trim().toLowerCase();
    // 严格拒绝 SPA 兜底返回的 200 OK index.html 或 WAF/SSO 登录挑战页（即便 URL 以 .png/.ico 结尾）
    if (mime === "text/html" || mime === "application/xhtml+xml") {
      return "";
    }
    // 头部嗅探窗口扩至 1024B，兼容带长 XML 版权注释头的合法矢量 SVG
    const headBytes = Array.isArray(bodyBytes)
      ? bodyBytes.slice(0, 1024)
      : typeof bodyBytes.subarray === "function"
      ? Array.from(bodyBytes.subarray(0, 1024))
      : [];
    const headStr = lib.bytesToUtf8(headBytes).trim().toLowerCase();
    if (
      headStr.startsWith("<!doctype html") ||
      headStr.startsWith("<html") ||
      headStr.startsWith("<head") ||
      headStr.startsWith("<body") ||
      headStr.startsWith("<script")
    ) {
      return "";
    }
    if (
      !mime.startsWith("image/") &&
      !headStr.includes("<svg") &&
      !/\.(ico|png|svg|webp|jpg|jpeg|gif)([?#]|$)/i.test(finalHref)
    ) {
      return "";
    }

    const safeMime = mime.startsWith("image/")
      ? mime
      : headStr.includes("<svg") || /\.svg([?#]|$)/i.test(finalHref)
      ? "image/svg+xml"
      : /\.png([?#]|$)/i.test(finalHref)
      ? "image/png"
      : /\.webp([?#]|$)/i.test(finalHref)
      ? "image/webp"
      : "image/x-icon";

    return "data:" + safeMime + ";base64," + lib.bytesToBase64(bodyBytes);
  } catch (_) {
    return "";
  }
}

function tryCfWorkerFallback(parsedUrl, timeoutSec, reason, ctx) {
  const cfWorkerUrl = String(ctx.os.getenv("KTAB_CF_WORKER_URL") || "").trim();
  const cfWorkerSecret = String(ctx.os.getenv("KTAB_CF_WORKER_SECRET") || "").trim();
  if (!cfWorkerUrl || !cfWorkerSecret || !ctx.http) return null;

  try {
    const cfRes = ctx.http.send({
      url: cfWorkerUrl,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Ktab-Secret": cfWorkerSecret,
        "User-Agent": "ktab-pocketbase/1.0",
      },
      body: JSON.stringify({ url: parsedUrl.href }),
      timeout: Math.max(timeoutSec, 8),
    });

    if (cfRes.statusCode >= 200 && cfRes.statusCode < 300 && cfRes.json) {
      return {
        title: String(cfRes.json.title || parsedUrl.hostname),
        iconUrl: String(cfRes.json.iconUrl || ""),
        iconDataUrl: String(cfRes.json.iconDataUrl || ""),
        finalUrl: String(cfRes.json.finalUrl || parsedUrl.href),
        source: "cf-worker",
        fallbackReason: reason || "direct-failed",
      };
    }
  } catch (_) {
    // Worker 不可达时走下方错误兜底
  }
  return null;
}

/**
 * POST /api/ktab/fetch-meta（需登录态）
 */
function handleFetchMeta(e, ctx) {
  const lib = ctx.lib;
  const body = lib.readBody(e);
  const targetUrl = String(body.url || "").trim();

  const check = lib.validateSafeUrl(targetUrl);
  if (!check.ok) {
    return lib.jsonError(e, 400, check.reason || "无效的目标 URL");
  }

  const timeoutMs = parseInt(ctx.os.getenv("KTAB_FETCH_TIMEOUT_MS") || "4500", 10);
  const timeoutSec = Math.max(
    2,
    Math.min(15, Math.ceil((timeoutMs || 4500) / 1000))
  );

  try {
    const reqHeaders = {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 ktab/1.0",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    };

    const curlRes = safeFetchViaCurl(
      check.parsed,
      {
        timeoutSec,
        maxBytes: MAX_HTML_BYTES,
        headers: reqHeaders,
      },
      ctx.os,
      lib
    );

    if (!curlRes) {
      throw new Error("Curl runtime unavailable");
    }

    const statusCode = curlRes.statusCode;
    const rawHtml = toString(curlRes.bodyBytes);
    const finalParsed = curlRes.finalParsed;

    if (statusCode >= 200 && statusCode < 300) {
      const meta = lib.extractHtmlMeta(rawHtml, finalParsed);
      let candidateUrls = Array.isArray(meta.iconCandidates)
        ? meta.iconCandidates.slice()
        : [meta.iconUrl];

      // 若存在 Web App Manifest 且首选图标非矢量 SVG，尝试提取 manifest 内的 192x192 / 512x512 高清大图
      if (
        meta.manifestUrl &&
        (!candidateUrls[0] || !/\.svg([?#]|$)/i.test(candidateUrls[0]))
      ) {
        const mfCheck = lib.validateSafeUrl(meta.manifestUrl);
        if (mfCheck.ok) {
          try {
            const mfRes = safeFetchViaCurl(
              mfCheck.parsed,
              {
                timeoutSec: Math.min(timeoutSec, 4),
                maxBytes: 65536,
                headers: { Accept: "application/manifest+json,application/json,*/*" },
              },
              ctx.os,
              lib
            );
            if (mfRes && mfRes.statusCode >= 200 && mfRes.statusCode < 300) {
              const mfRaw = toString(mfRes.bodyBytes);
              const mfFinalParsed = mfRes.finalParsed;
              if (mfRaw) {
                const mfIcons = lib.extractManifestIconCandidates(
                  mfRaw,
                  mfFinalParsed
                );
                if (mfIcons.length > 0) {
                  const merged = [];
                  const seen = Object.create(null);
                  for (let i = 0; i < mfIcons.length; i++) {
                    if (!seen[mfIcons[i].url]) {
                      seen[mfIcons[i].url] = true;
                      merged.push(mfIcons[i].url);
                    }
                  }
                  for (let i = 0; i < candidateUrls.length; i++) {
                    if (!seen[candidateUrls[i]]) {
                      seen[candidateUrls[i]] = true;
                      merged.push(candidateUrls[i]);
                    }
                  }
                  candidateUrls = merged;
                }
              }
            }
          } catch (_) {
            // 忽略 manifest 解析失败，继续使用 HTML <link> 候选
          }
        }
      }

      let iconDataUrl = "";
      let chosenIconUrl = meta.iconUrl;
      const maxProbes = Math.min(candidateUrls.length, 3);
      for (let i = 0; i < maxProbes; i++) {
        const fetched = fetchIconAsDataUrl(candidateUrls[i], timeoutSec, ctx);
        if (fetched) {
          iconDataUrl = fetched;
          chosenIconUrl = candidateUrls[i];
          break;
        }
      }

      return e.json(200, {
        title: meta.title,
        iconUrl: chosenIconUrl,
        iconDataUrl,
        finalUrl: finalParsed.href,
        source: "direct",
      });
    }

    const workerData = tryCfWorkerFallback(
      check.parsed,
      timeoutSec,
      "http-" + statusCode,
      ctx
    );
    if (workerData) {
      return e.json(200, workerData);
    }

    return lib.jsonError(e, 502, "目标站点返回异常状态码：" + statusCode, {
      title: check.parsed.hostname,
      iconUrl: check.parsed.origin + "/favicon.ico",
    });
  } catch (err) {
    if (err && err.name === "SsrfRedirectError") {
      return lib.jsonError(e, 400, err.message);
    }

    const workerData = tryCfWorkerFallback(
      check.parsed,
      timeoutSec,
      "timeout-or-network",
      ctx
    );
    if (workerData) {
      return e.json(200, workerData);
    }

    return lib.jsonError(e, 504, "目标站点直连超时或不可达", {
      detail: String(err && err.message ? err.message : err),
      title: check.parsed.hostname,
      iconUrl: check.parsed.origin + "/favicon.ico",
    });
  }
}

module.exports = {
  handleFetchMeta,
};
