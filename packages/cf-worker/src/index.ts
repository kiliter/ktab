/**
 * ktab Cloudflare Worker — 海外站点 L3 元数据与 Favicon 抓取兜底服务
 * - 复用 @ktab/shared 的 SSRF 8×16-bit IPv6/IPv4 校验、单遍实体解码 HTML 提取器与查表 Base64 编码
 * - 强制校验 X-Ktab-Secret 共享密钥（SHA-256 定长归一化常量时间比对）
 * - 逐跳手动重定向校验（redirect: "manual"，最多 3 跳，跳转前释放前序流）
 * - 流式硬限制 HTML（<=120KB，遇 </head> 立即提前断流）与图标（<=256KB）体积，拒绝非 2xx 错误页污染标题
 */
import {
  bytesToBase64,
  extractHtmlMeta,
  extractManifestIconCandidates,
  resolveRelativeHttpUrl,
  validateSafePublicUrl,
  type ParsedHttpUrl,
} from '@ktab/shared';

export interface Env {
  KTAB_CF_WORKER_SECRET: string;
}

const MAX_HTML_BYTES = 120_000;
const MAX_ICON_BYTES = 262_144; // 256KB
const FETCH_TIMEOUT_MS = 6_000;
const MAX_REDIRECTS = 3;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

class SsrfRedirectError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SsrfRedirectError';
  }
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function verifySharedSecret(provided: string, expected: string): Promise<boolean> {
  if (!provided || !expected) return false;
  const encoder = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(provided)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  const a = new Uint8Array(hashA);
  const b = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}

async function safeFetchWithRedirects(
  initialUrl: ParsedHttpUrl,
  headers: Record<string, string>,
  timeoutMs: number
): Promise<{ response: Response; finalUrl: ParsedHttpUrl }> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(currentUrl.href, {
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!REDIRECT_STATUSES.has(res.status)) {
      return { response: res, finalUrl: currentUrl };
    }

    const location = res.headers.get('location');
    if (!location) {
      return { response: res, finalUrl: currentUrl };
    }
    await res.body?.cancel().catch(() => {});

    if (hop === MAX_REDIRECTS) {
      throw new SsrfRedirectError('Too many redirects');
    }

    const resolvedNext = resolveRelativeHttpUrl(currentUrl, location);
    const checkNext = validateSafePublicUrl(resolvedNext);
    if (!checkNext.ok) {
      throw new SsrfRedirectError('Blocked redirect to private or invalid URL');
    }
    currentUrl = checkNext.parsed;
  }

  throw new SsrfRedirectError('Too many redirects');
}

async function readBoundedHtmlHead(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) {
    return (await res.text()).slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let html = '';

  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      total += value.byteLength;
      html += decoder.decode(value, { stream: true });
      if (/<\/head\s*>/i.test(html)) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
    html += decoder.decode();
    return html.slice(0, maxBytes);
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
}

async function readBoundedBytes(res: Response, maxBytes: number): Promise<Uint8Array | null> {
  const cl = Number(res.headers.get('content-length') || '0');
  if (cl > maxBytes) {
    await res.body?.cancel().catch(() => {});
    return null;
  }
  if (!res.body) {
    const buf = await res.arrayBuffer();
    return buf.byteLength > 0 && buf.byteLength <= maxBytes ? new Uint8Array(buf) : null;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }

  if (total === 0) return null;
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return merged;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method Not Allowed' }, 405);
    }

    const secret = request.headers.get('X-Ktab-Secret') || '';
    if (!(await verifySharedSecret(secret, env.KTAB_CF_WORKER_SECRET || ''))) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    let body: { url?: string };
    try {
      body = (await request.json()) as { url?: string };
    } catch {
      return jsonResponse({ error: 'Invalid JSON body' }, 400);
    }

    const urlCheck = validateSafePublicUrl(String(body.url || '').trim());
    if (!urlCheck.ok) {
      return jsonResponse({ error: urlCheck.reason }, 400);
    }
    const safeUrl = urlCheck.parsed;

    try {
      const { response: res, finalUrl } = await safeFetchWithRedirects(
        safeUrl,
        {
          'User-Agent': 'Mozilla/5.0 (compatible; ktab-meta-worker/1.0)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        },
        FETCH_TIMEOUT_MS
      );

      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        return jsonResponse(
          {
            error: `Upstream HTTP ${res.status}`,
            upstreamStatus: res.status,
            title: finalUrl.hostname,
            iconUrl: `${finalUrl.origin}/favicon.ico`,
          },
          502
        );
      }

      const ct = (res.headers.get('content-type') || '').toLowerCase();
      let html = '';
      if (!ct || ct.includes('text/html') || ct.includes('application/xhtml')) {
        html = await readBoundedHtmlHead(res, MAX_HTML_BYTES);
      } else {
        await res.body?.cancel().catch(() => {});
      }
      const meta = extractHtmlMeta(html, finalUrl);
      const { title } = meta;
      let candidateUrls = meta.iconCandidates.length > 0 ? [...meta.iconCandidates] : [meta.iconUrl];

      if (meta.manifestUrl && !/\.svg(?:[?#]|$)/i.test(candidateUrls[0] || '')) {
        const mfCheck = validateSafePublicUrl(meta.manifestUrl);
        if (mfCheck.ok) {
          try {
            const { response: mfRes, finalUrl: mfFinal } = await safeFetchWithRedirects(
              mfCheck.parsed,
              { Accept: 'application/manifest+json,application/json,*/*' },
              3_500
            );
            if (mfRes.ok) {
              const mfText = await readBoundedHtmlHead(mfRes, 65_536);
              const mfIcons = extractManifestIconCandidates(mfText, mfFinal);
              if (mfIcons.length > 0) {
                const seen = new Set<string>();
                const merged: string[] = [];
                for (const item of mfIcons) {
                  if (!seen.has(item.url)) {
                    seen.add(item.url);
                    merged.push(item.url);
                  }
                }
                for (const u of candidateUrls) {
                  if (u && !seen.has(u)) {
                    seen.add(u);
                    merged.push(u);
                  }
                }
                candidateUrls = merged;
              }
            } else {
              await mfRes.body?.cancel().catch(() => {});
            }
          } catch {
            // ignore manifest fetch errors
          }
        }
      }

      let iconDataUrl = '';
      let chosenIconUrl = meta.iconUrl;
      for (const candidateUrl of candidateUrls.slice(0, 3)) {
        const iconCheck = validateSafePublicUrl(candidateUrl);
        if (!iconCheck.ok) continue;
        try {
          const { response: iconRes } = await safeFetchWithRedirects(
            iconCheck.parsed,
            { 'User-Agent': 'ktab-icon-fetcher/1.0', Accept: 'image/*,*/*;q=0.8' },
            4_000
          );
          if (iconRes.ok) {
            const rawCt = iconRes.headers.get('content-type') || '';
            const mime = rawCt.split(';')[0]!.trim().toLowerCase();
            if (mime === 'text/html' || mime === 'application/xhtml+xml') {
              await iconRes.body?.cancel().catch(() => {});
              continue;
            }
            const bytes = await readBoundedBytes(iconRes, MAX_ICON_BYTES);
            if (bytes) {
              const headText = new TextDecoder('utf-8', { fatal: false })
                .decode(bytes.subarray(0, Math.min(bytes.byteLength, 1024)))
                .trimStart()
                .toLowerCase();
              if (
                headText.startsWith('<!doctype html') ||
                headText.startsWith('<html') ||
                headText.startsWith('<head') ||
                headText.startsWith('<body')
              ) {
                continue;
              }
              const safeMime = mime.startsWith('image/')
                ? mime
                : headText.includes('<svg') || /\.svg(?:[?#]|$)/i.test(candidateUrl)
                ? 'image/svg+xml'
                : /\.png(?:[?#]|$)/i.test(candidateUrl)
                ? 'image/png'
                : /\.webp(?:[?#]|$)/i.test(candidateUrl)
                ? 'image/webp'
                : 'image/x-icon';
              iconDataUrl = `data:${safeMime};base64,${bytesToBase64(bytes)}`;
              chosenIconUrl = candidateUrl;
              break;
            }
          } else {
            await iconRes.body?.cancel().catch(() => {});
          }
        } catch {
          // 图标抓取失败或重定向命中内网地址时安全跳过并尝试下一候选
        }
      }

      return jsonResponse({
        title,
        iconUrl: chosenIconUrl,
        iconDataUrl,
        finalUrl: finalUrl.href,
        source: 'cf-worker',
      });
    } catch (err) {
      if (err instanceof SsrfRedirectError) {
        return jsonResponse({ error: err.message }, 400);
      }
      return jsonResponse(
        {
          error: 'Upstream fetch failed',
          detail: err instanceof Error ? err.message : String(err),
          title: safeUrl.hostname,
          iconUrl: `${safeUrl.origin}/favicon.ico`,
        },
        504
      );
    }
  },
};
