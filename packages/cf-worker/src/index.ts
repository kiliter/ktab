/**
 * ktab Cloudflare Worker — 海外站点 L3 元数据与 Favicon 抓取兜底服务
 * - 强制校验 X-Ktab-Secret 共享密钥（常量时间比对）
 * - 严格 SSRF 防护（拒绝内网、回环、链路本地、IPv6 私有地址及非 http/https 协议）
 * - 逐跳手动重定向校验（redirect: "manual"，最多 3 跳，每跳严格校验 SSRF 拦截内网跳转）
 * - 提取页面 <title> / og:title 与最佳高分 Favicon，并可选转为 Base64 Data URI
 */

export interface Env {
  KTAB_CF_WORKER_SECRET: string;
}

const MAX_ICON_BYTES = 262_144; // 256KB
const FETCH_TIMEOUT_MS = 6_000;
const MAX_REDIRECTS = 3;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

class SsrfRedirectError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SsrfRedirectError";
  }
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function isBlockedIpv4(host: string): boolean {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return /^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host);
  const [a, b, c, d] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if ([a, b, c, d].some((n) => n > 255)) return true;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && (b === 168 || b === 0)) return true;
  return a === 198 && (b === 18 || b === 19);
}

function validateSafeUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;

  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.+$/, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa")
  ) {
    return null;
  }
  if (host.includes(":")) {
    if (
      host === "::1" ||
      host === "::" ||
      /^f[cd][0-9a-f]{2}:/i.test(host) ||
      /^fe[89ab][0-9a-f]:/i.test(host) ||
      host.includes("::ffff:")
    ) {
      return null;
    }
    return url;
  }
  if (isBlockedIpv4(host) || !host.includes(".")) return null;
  return url;
}

/**
 * 带逐跳 SSRF 防护的手动重定向抓取（最多 MAX_REDIRECTS 跳），严防 30x 跳转到内网/云元数据地址
 */
async function safeFetchWithRedirects(
  initialUrl: URL,
  headers: Record<string, string>,
  timeoutMs: number
): Promise<{ response: Response; finalUrl: URL }> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(currentUrl.href, {
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!REDIRECT_STATUSES.has(res.status)) {
      return { response: res, finalUrl: currentUrl };
    }

    const location = res.headers.get("location");
    if (!location) {
      return { response: res, finalUrl: currentUrl };
    }
    if (hop === MAX_REDIRECTS) {
      throw new SsrfRedirectError("Too many redirects");
    }

    let resolvedNext: string;
    try {
      resolvedNext = new URL(location, currentUrl).href;
    } catch {
      throw new SsrfRedirectError("Blocked or invalid redirect URL");
    }

    const safeNext = validateSafeUrl(resolvedNext);
    if (!safeNext) {
      throw new SsrfRedirectError("Blocked redirect to private or invalid URL");
    }
    currentUrl = safeNext;
  }

  throw new SsrfRedirectError("Too many redirects");
}

function extractMeta(html: string, base: URL): { title: string; iconUrl: string } {
  const snippet = html.slice(0, 200_000);
  const rawTitle =
    snippet.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ||
    snippet.match(/<meta[^>]+(?:property|name)=["'](?:og:title|twitter:title)["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
    base.hostname;
  const title = rawTitle
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();

  const candidates: Array<{ url: string; score: number }> = [];
  const linkRe = /<link\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(snippet)) !== null) {
    const tag = m[0];
    const rel = tag.match(/\brel=["']([^"']+)["']/i)?.[1]?.toLowerCase() || "";
    const href = tag.match(/\bhref=["']([^"']+)["']/i)?.[1] || "";
    if (!href || (!rel.includes("icon") && !rel.includes("apple-touch-icon"))) continue;
    try {
      const resolved = new URL(href, base).href;
      let score = rel.includes("apple-touch-icon") ? 80 : 50;
      if (/\.svg(\?|$)/i.test(resolved) || tag.toLowerCase().includes("image/svg")) score += 95;
      else if (/\.png(\?|$)/i.test(resolved)) score += 15;
      candidates.push({ url: resolved, score });
    } catch {
      // ignore invalid href
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return {
    title: title || base.hostname,
    iconUrl: candidates[0]?.url || `${base.origin}/favicon.ico`,
  };
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== "POST") {
      return jsonResponse({ error: "Method Not Allowed" }, 405);
    }

    const secret = request.headers.get("X-Ktab-Secret") || "";
    if (!env.KTAB_CF_WORKER_SECRET || !timingSafeEqual(secret, env.KTAB_CF_WORKER_SECRET)) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    let body: { url?: string };
    try {
      body = (await request.json()) as { url?: string };
    } catch {
      return jsonResponse({ error: "Invalid JSON body" }, 400);
    }

    const safeUrl = validateSafeUrl(String(body.url || "").trim());
    if (!safeUrl) {
      return jsonResponse({ error: "Blocked or invalid URL" }, 400);
    }

    try {
      const { response: res, finalUrl } = await safeFetchWithRedirects(
        safeUrl,
        {
          "User-Agent": "Mozilla/5.0 (compatible; ktab-meta-worker/1.0)",
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        },
        FETCH_TIMEOUT_MS
      );

      const html = await res.text();
      const { title, iconUrl } = extractMeta(html, finalUrl);

      let iconDataUrl = "";
      const safeIconUrl = validateSafeUrl(iconUrl);
      if (safeIconUrl) {
        try {
          const { response: iconRes } = await safeFetchWithRedirects(
            safeIconUrl,
            { "User-Agent": "ktab-icon-fetcher/1.0", Accept: "image/*,*/*;q=0.8" },
            4_000
          );
          if (iconRes.ok) {
            const buf = await iconRes.arrayBuffer();
            if (buf.byteLength > 0 && buf.byteLength <= MAX_ICON_BYTES) {
              const rawCt = iconRes.headers.get("content-type") || "";
              const mime = rawCt.split(";")[0].trim().toLowerCase();
              const safeMime = mime.startsWith("image/") ? mime : "image/x-icon";
              iconDataUrl = `data:${safeMime};base64,${arrayBufferToBase64(buf)}`;
            }
          }
        } catch {
          // 图标抓取失败或重定向命中内网地址时安全跳过，不影响返回标题
        }
      }

      return jsonResponse({
        title,
        iconUrl,
        iconDataUrl,
        finalUrl: finalUrl.href,
        source: "cf-worker",
      });
    } catch (err) {
      if (err instanceof SsrfRedirectError) {
        return jsonResponse({ error: err.message }, 400);
      }
      return jsonResponse(
        {
          error: "Upstream fetch failed",
          detail: err instanceof Error ? err.message : String(err),
          title: safeUrl.hostname,
          iconUrl: `${safeUrl.origin}/favicon.ico`,
        },
        504
      );
    }
  },
};
