// ktab L3 站点元数据与 Favicon 抓取处理器（含严格 SSRF 防护与 Cloudflare Worker 兜底）
// 文件名不以 .pb.js 结尾，由 main.pb.js 在路由回调中通过 require(__hooks + "/ktab_meta.js") 加载。
"use strict";

function fetchIconAsDataUrl(iconUrl, timeoutSec, http, lib) {
  if (!iconUrl) return "";
  const iconCheck = lib.validateSafeUrl(iconUrl);
  if (!iconCheck.ok) return "";

  try {
    const iconRes = http.send({
      url: iconCheck.parsed.href,
      method: "GET",
      headers: {
        "User-Agent": "ktab-icon-fetcher/1.0",
        Accept: "image/*,*/*;q=0.8",
      },
      timeout: Math.min(timeoutSec, 5),
    });

    if (
      iconRes.statusCode < 200 ||
      iconRes.statusCode >= 300 ||
      !iconRes.body ||
      iconRes.body.length === 0 ||
      iconRes.body.length > 262144
    ) {
      return "";
    }

    const rawCt =
      (iconRes.headers &&
        (iconRes.headers["Content-Type"] || iconRes.headers["content-type"])) ||
      "";
    const ct = Array.isArray(rawCt) ? String(rawCt[0] || "") : String(rawCt);
    const mime = ct.split(";")[0].trim().toLowerCase();
    const href = iconCheck.parsed.href;

    if (
      !mime.startsWith("image/") &&
      !/\.(ico|png|svg|webp|jpg|jpeg|gif)(\?|$)/i.test(href)
    ) {
      return "";
    }

    const safeMime = mime.startsWith("image/")
      ? mime
      : /\.svg(\?|$)/i.test(href)
      ? "image/svg+xml"
      : /\.png(\?|$)/i.test(href)
      ? "image/png"
      : /\.webp(\?|$)/i.test(href)
      ? "image/webp"
      : "image/x-icon";

    return "data:" + safeMime + ";base64," + lib.bytesToBase64(iconRes.body);
  } catch (_) {
    return "";
  }
}

function tryCfWorkerFallback(parsedUrl, timeoutSec, reason, ctx) {
  const cfWorkerUrl = String(ctx.os.getenv("KTAB_CF_WORKER_URL") || "").trim();
  const cfWorkerSecret = String(ctx.os.getenv("KTAB_CF_WORKER_SECRET") || "").trim();
  if (!cfWorkerUrl || !cfWorkerSecret) return null;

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
    // Worker 不可达时继续走下方错误兜底
  }
  return null;
}

/**
 * POST /api/ktab/fetch-meta（需登录态）
 */
function handleFetchMeta(e, ctx) {
  const lib = ctx.lib;
  const body = (e.requestInfo && e.requestInfo().body) || {};
  const targetUrl = String(body.url || "").trim();

  const check = lib.validateSafeUrl(targetUrl);
  if (!check.ok) {
    const msg = check.reason || "无效的目标 URL";
    return e.json(400, { error: msg, message: msg });
  }

  const timeoutMs = parseInt(ctx.os.getenv("KTAB_FETCH_TIMEOUT_MS") || "4500", 10);
  const timeoutSec = Math.max(
    2,
    Math.min(15, Math.ceil((timeoutMs || 4500) / 1000))
  );

  try {
    const res = ctx.http.send({
      url: check.parsed.href,
      method: "GET",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 ktab/1.0",
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
      },
      timeout: timeoutSec,
    });

    if (res.statusCode >= 200 && res.statusCode < 400) {
      const meta = lib.extractHtmlMeta(res.raw || "", check.parsed);
      const iconDataUrl = fetchIconAsDataUrl(
        meta.iconUrl,
        timeoutSec,
        ctx.http,
        lib
      );
      return e.json(200, {
        title: meta.title,
        iconUrl: meta.iconUrl,
        iconDataUrl,
        finalUrl: check.parsed.href,
        source: "direct",
      });
    }

    const workerData = tryCfWorkerFallback(
      check.parsed,
      timeoutSec,
      "http-" + res.statusCode,
      ctx
    );
    if (workerData) {
      return e.json(200, workerData);
    }

    const msg = "目标站点返回异常状态码：" + res.statusCode;
    return e.json(502, {
      error: msg,
      message: msg,
      title: check.parsed.hostname,
      iconUrl: check.parsed.origin + "/favicon.ico",
    });
  } catch (err) {
    const workerData = tryCfWorkerFallback(
      check.parsed,
      timeoutSec,
      "timeout-or-network",
      ctx
    );
    if (workerData) {
      return e.json(200, workerData);
    }

    const msg = "目标站点直连超时或不可达";
    return e.json(504, {
      error: msg,
      message: msg,
      detail: String(err && err.message ? err.message : err),
      title: check.parsed.hostname,
      iconUrl: check.parsed.origin + "/favicon.ico",
    });
  }
}

module.exports = {
  handleFetchMeta,
};
