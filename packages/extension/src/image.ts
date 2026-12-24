import {
  MAX_SVG_ICON_BYTES,
  extractHtmlMeta,
  extractManifestIconCandidates,
  extractOrigin,
  isHttpUrl,
  isPrivateOrIntranetUrl,
  parseBase64DataUrl,
  toErrorMessage,
} from '@ktab/shared';

export interface CapturedFaviconResult {
  ok: boolean;
  dataUrl?: string;
  blob?: Blob;
  title?: string;
  sourceTag: 'L2 扩展缓存' | 'L2 内网抓包' | 'L4 首字徽章';
  error?: string;
}

const MAX_HTML_SNIPPET_BYTES = 120_000;
const MAX_MANIFEST_BYTES = 65_536;
const MAX_DATA_URI_CHARS = 512_000;
const HIGH_RES_MIN_DIM = 128;
const DEFAULT_TARGET_MAX_SIZE = 256;
const DEFAULT_WEBP_QUALITY = 0.92;
/** 总网络探测截止预算（严格小于前端 4500ms 桥接超时，留足余量做 WebP 压缩与跨帧通信） */
const CAPTURE_TOTAL_BUDGET_MS = 3400;
const CHROME_FAVICON_SENTINEL_URL = 'https://ktab-nonexistent-favicon-sentinel.invalid/';

// Per-size memoized byte signature of Chrome's built-in fallback grey wireframe globe PNG
const defaultGlobeBytesCache = new Map<number, Promise<Uint8Array | null>>();

export function isDataImageUri(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 20 &&
    value.length <= MAX_DATA_URI_CHARS &&
    /^data:image\/[a-z0-9.+-]+[,;]/i.test(value.trim())
  );
}

/**
 * Decodes both base64 (`data:image/png;base64,...` — e.g. Discourse `<canvas>` dynamic favicons on linux.do)
 * and URL-encoded / UTF-8 (`data:image/svg+xml,<svg...>`) Data URIs into a typed `Blob`.
 */
export function dataImageUriToBlob(rawUri: string): Blob | null {
  const trimmed = rawUri.trim();
  if (!isDataImageUri(trimmed)) return null;

  const headerMatch = /^data:(image\/[a-z0-9.+-]+)((?:;[^,]*)?),([\s\S]+)$/i.exec(trimmed);
  if (!headerMatch) return null;

  const declaredMime = headerMatch[1]!.toLowerCase();
  const params = (headerMatch[2] || '').toLowerCase();
  const payload = headerMatch[3] || '';
  if (!payload) return null;

  if (params.includes(';base64')) {
    const parsed = parseBase64DataUrl(`data:${declaredMime};base64,${payload}`);
    if (!parsed || parsed.bytes.byteLength < 16) return null;
    const sniffed = sniffImageMimeFromBytes(parsed.bytes, declaredMime);
    if (!sniffed) return null;
    if (sniffed === 'image/svg+xml' && parsed.bytes.byteLength > MAX_SVG_ICON_BYTES) {
      return null;
    }
    const copy = new Uint8Array(parsed.bytes.byteLength);
    copy.set(parsed.bytes);
    return new Blob([copy], { type: sniffed });
  }

  try {
    const decodedText = payload.includes('%') ? decodeURIComponent(payload) : payload;
    const bytes = new TextEncoder().encode(decodedText);
    if (bytes.byteLength < 16) return null;
    const sniffed = sniffImageMimeFromBytes(bytes, declaredMime);
    if (!sniffed) return null;
    if (sniffed === 'image/svg+xml' && bytes.byteLength > MAX_SVG_ICON_BYTES) {
      return null;
    }
    return new Blob([bytes], { type: sniffed });
  } catch {
    return null;
  }
}

/**
 * Sniffs magic bytes to normalize misconfigured intranet MIME headers (e.g. Tomcat/Nginx serving `.ico`
 * as `application/octet-stream` or `text/plain`) while strictly rejecting HTML login/Cloudflare 403 pages.
 */
export function sniffImageMimeFromBytes(
  bytes: Uint8Array,
  declaredMime = ''
): string | null {
  if (!bytes || bytes.byteLength < 16) return null;

  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }

  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return 'image/gif';
  }

  if (
    bytes[0] === 0x00 &&
    bytes[1] === 0x00 &&
    (bytes[2] === 0x01 || bytes[2] === 0x02) &&
    bytes[3] === 0x00
  ) {
    const count = bytes[4]! | (bytes[5]! << 8);
    if (count >= 1 && count <= 64) {
      return 'image/x-icon';
    }
  }

  if (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70 &&
    bytes[8] === 0x61 &&
    bytes[9] === 0x76 &&
    bytes[10] === 0x69
  ) {
    return 'image/avif';
  }

  const headSlice = bytes.subarray(0, Math.min(bytes.byteLength, 1024));
  const headText = new TextDecoder('utf-8', { fatal: false })
    .decode(headSlice)
    .trimStart()
    .toLowerCase();

  if (
    headText.startsWith('<!doctype html') ||
    headText.startsWith('<html') ||
    headText.startsWith('<head') ||
    headText.startsWith('<body') ||
    headText.startsWith('<script')
  ) {
    return null;
  }

  if (headText.includes('<svg')) {
    return 'image/svg+xml';
  }

  const cleanMime = declaredMime.split(';')[0]!.trim().toLowerCase();
  if (cleanMime.startsWith('image/')) {
    return cleanMime;
  }
  return null;
}

export function areBytesIdentical(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function buildChromeFaviconUrl(pageUrl: string, size = 128): string {
  const url = new URL(chrome.runtime.getURL('/_favicon/'));
  url.searchParams.set('pageUrl', pageUrl);
  url.searchParams.set('size', String(size));
  return url.toString();
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode blob as DataURL'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Measures the real decoded pixel dimension (`Math.min(width, height)`) of an icon Blob.
 * Vector SVGs return `1024` (infinite crispness); undecodable specialized `.ico` returns `48`.
 */
async function measureImageBlobMinDim(blob: Blob): Promise<number> {
  if (blob.type === 'image/svg+xml') {
    return 1024;
  }
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob);
      const dim = Math.min(bmp.width || 0, bmp.height || 0);
      bmp.close();
      if (dim > 0) return dim;
    } catch {
      // e.g. multi-entry .ico in OffscreenCanvas environment
    }
  }
  if (typeof document !== 'undefined' && typeof Image !== 'undefined') {
    const objUrl = URL.createObjectURL(blob);
    try {
      const dim = await new Promise<number>((resolve) => {
        const img = new Image();
        img.onload = () => resolve(Math.min(img.naturalWidth || 32, img.naturalHeight || 32));
        img.onerror = () => resolve(32);
        img.src = objUrl;
      });
      return dim;
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  }
  return 48;
}

async function readHtmlHeadStream(
  res: Response,
  maxBytes = MAX_HTML_SNIPPET_BYTES,
  deadlineAt?: number
): Promise<string> {
  if (!res.body) {
    return (await res.text()).slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let html = '';

  try {
    while (received < maxBytes) {
      if (deadlineAt !== undefined && Date.now() >= deadlineAt) {
        await reader.cancel().catch(() => {});
        break;
      }
      const { done, value } = await reader.read();
      if (done || !value) break;
      received += value.byteLength;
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

/**
 * Compress a bitmap Blob to crisp Retina WebP (<= maxSize px, default 256px @ 0.92 quality; NEVER upscales smaller bitmaps,
 * and NEVER rasterizes lossless vector `image/svg+xml`).
 */
async function compressBlobToWebp(
  inputBlob: Blob,
  maxSize = DEFAULT_TARGET_MAX_SIZE,
  quality = DEFAULT_WEBP_QUALITY,
  encodeDataUrl = true
): Promise<{ blob: Blob; dataUrl?: string }> {
  if (!inputBlob || inputBlob.size === 0) {
    throw new Error('Empty image blob');
  }

  const isSvg = inputBlob.type === 'image/svg+xml';
  if (isSvg && inputBlob.size > MAX_SVG_ICON_BYTES) {
    throw new Error('SVG 图标超过 256KB 上限');
  }

  if (
    !isSvg &&
    typeof createImageBitmap === 'function' &&
    typeof OffscreenCanvas === 'function'
  ) {
    try {
      const bitmap = await createImageBitmap(inputBlob);
      try {
        const srcW = bitmap.width || maxSize;
        const srcH = bitmap.height || maxSize;
        const scale = Math.min(1, maxSize / Math.max(srcW, srcH));
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));

        const canvas = new OffscreenCanvas(targetW, targetH);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.clearRect(0, 0, targetW, targetH);
          ctx.drawImage(bitmap, 0, 0, targetW, targetH);

          const webpBlob = await canvas.convertToBlob({ type: 'image/webp', quality });
          const dataUrl = encodeDataUrl ? await blobToDataUrl(webpBlob) : undefined;
          return { blob: webpBlob, dataUrl };
        }
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall through to HTML canvas or raw normalized image blob fallback
    }
  }

  if (!isSvg && typeof document !== 'undefined' && typeof Image !== 'undefined') {
    try {
      const rawUrl = URL.createObjectURL(inputBlob);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Image decode failed'));
          el.src = rawUrl;
        });
        const srcW = img.naturalWidth || maxSize;
        const srcH = img.naturalHeight || maxSize;
        const scale = Math.min(1, maxSize / Math.max(srcW, srcH));
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const webpBlob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((b) => resolve(b), 'image/webp', quality)
          );
          if (webpBlob) {
            const dataUrl = encodeDataUrl ? await blobToDataUrl(webpBlob) : undefined;
            return { blob: webpBlob, dataUrl };
          }
        }
      } finally {
        URL.revokeObjectURL(rawUrl);
      }
    } catch {
      // Fall through to raw blob
    }
  }

  const dataUrl = encodeDataUrl ? await blobToDataUrl(inputBlob) : undefined;
  return { blob: inputBlob, dataUrl };
}

async function fetchRawBytes(
  url: string,
  includeCredentials: boolean,
  timeoutMs = 3500,
  maxBytes = 2 * 1024 * 1024
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  if (timeoutMs <= 0) return null;
  try {
    const res = await fetch(url, {
      credentials: includeCredentials ? 'include' : 'omit',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return null;
    }

    const clHeader = res.headers.get('content-length');
    if (clHeader !== null) {
      const cl = Number(clHeader);
      if (Number.isFinite(cl) && cl > maxBytes) {
        await res.body?.cancel().catch(() => {});
        return null;
      }
    }

    const contentType = res.headers.get('content-type') || '';

    if (!res.body) {
      const buf = await res.arrayBuffer();
      if (!buf || buf.byteLength < 16 || buf.byteLength > maxBytes) return null;
      return {
        bytes: new Uint8Array(buf),
        contentType,
      };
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

    if (total < 16) return null;
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return {
      bytes: merged,
      contentType,
    };
  } catch {
    return null;
  }
}

async function fetchImageBlob(
  url: string,
  includeCredentials: boolean,
  timeoutMs = 3500
): Promise<Blob | null> {
  const fetched = await fetchRawBytes(url, includeCredentials, timeoutMs);
  if (!fetched) return null;
  const mime = sniffImageMimeFromBytes(fetched.bytes, fetched.contentType);
  if (!mime) return null;
  if (mime === 'image/svg+xml' && fetched.bytes.byteLength > MAX_SVG_ICON_BYTES) {
    return null;
  }
  const copy = new Uint8Array(fetched.bytes.byteLength);
  copy.set(fetched.bytes);
  return new Blob([copy], { type: mime });
}

function getDefaultChromeGlobeBytes(size: number): Promise<Uint8Array | null> {
  const cached = defaultGlobeBytesCache.get(size);
  if (cached) return cached;

  const pending = (async () => {
    const raw = await fetchRawBytes(
      buildChromeFaviconUrl(CHROME_FAVICON_SENTINEL_URL, size),
      false,
      1200
    );
    const bytes = raw ? raw.bytes : null;
    if (!bytes) {
      defaultGlobeBytesCache.delete(size);
    }
    return bytes;
  })().catch(() => {
    defaultGlobeBytesCache.delete(size);
    return null;
  });

  defaultGlobeBytesCache.set(size, pending);
  return pending;
}

async function fetchRealChromeCachedFavicon(
  pageUrl: string,
  size: number
): Promise<Blob | null> {
  const [sentinel, exact] = await Promise.all([
    getDefaultChromeGlobeBytes(size),
    fetchRawBytes(buildChromeFaviconUrl(pageUrl, size), false, 1500),
  ]);

  if (exact && (!sentinel || !areBytesIdentical(exact.bytes, sentinel))) {
    const mime = sniffImageMimeFromBytes(exact.bytes, exact.contentType);
    if (mime) {
      const copy = new Uint8Array(exact.bytes.byteLength);
      copy.set(exact.bytes);
      return new Blob([copy], { type: mime });
    }
  }

  const origin = extractOrigin(pageUrl);
  const originRoot = origin ? `${origin}/` : '';
  if (originRoot && originRoot !== pageUrl) {
    const rootRes = await fetchRawBytes(buildChromeFaviconUrl(originRoot, size), false, 1500);
    if (rootRes && (!sentinel || !areBytesIdentical(rootRes.bytes, sentinel))) {
      const mime = sniffImageMimeFromBytes(rootRes.bytes, rootRes.contentType);
      if (mime) {
        const copy = new Uint8Array(rootRes.bytes.byteLength);
        copy.set(rootRes.bytes);
        return new Blob([copy], { type: mime });
      }
    }
  }

  return null;
}

async function hasHostPermissionForUrl(pageUrl: string): Promise<boolean> {
  try {
    const origin = `${new URL(pageUrl).origin}/*`;
    return await chrome.permissions.contains({ origins: [origin] });
  } catch {
    return false;
  }
}

/**
 * Probes the page's `<head>` (`<link rel="icon" type="image/svg+xml">`, `<link rel="apple-touch-icon">` 180×180,
 * `<link rel="icon" sizes="192x192|512x512">`) and `<link rel="manifest">` (`icons` 192×192 / 512×512)
 * using browser cookies to upgrade blurry 16×16 / 32×32 tab favicons to razor-sharp Retina HD icons!
 */
async function probeHighResSiteIcons(
  pageUrl: string,
  currentBestBlob: Blob | null,
  currentBestDim: number,
  deadlineAt: number
): Promise<{ blob: Blob | null; dim: number; title?: string }> {
  let bestBlob = currentBestBlob;
  let bestDim = currentBestDim;
  let capturedTitle: string | undefined;

  const remainingMs = (capMs: number): number =>
    Math.max(0, Math.min(capMs, deadlineAt - Date.now()));

  if (remainingMs(200) < 200) {
    return { blob: bestBlob, dim: bestDim };
  }

  const canFetchHost = await hasHostPermissionForUrl(pageUrl);
  const origin = extractOrigin(pageUrl);
  let candidateUrls: string[] = [];
  let manifestUrl: string | undefined;

  if (canFetchHost) {
    const pageBudget = remainingMs(1800);
    if (pageBudget >= 200) {
      try {
        const pageRes = await fetch(pageUrl, {
          credentials: 'include',
          signal: AbortSignal.timeout(pageBudget),
        });
        if (pageRes.ok) {
          const ct = pageRes.headers.get('content-type') || '';
          if (ct.includes('text/html') || ct.includes('application/xhtml')) {
            const html = await readHtmlHeadStream(pageRes, MAX_HTML_SNIPPET_BYTES, deadlineAt);
            const finalUrl = pageRes.url || pageUrl;
            const meta = extractHtmlMeta(html, finalUrl);
            if (meta.title) capturedTitle = meta.title;
            candidateUrls = [...meta.iconCandidates];
            manifestUrl = meta.manifestUrl;
          } else {
            await pageRes.body?.cancel().catch(() => {});
          }
        } else {
          await pageRes.body?.cancel().catch(() => {});
        }
      } catch {
        // Fall back to direct root high-res paths below
      }
    }

    // Parse Web App Manifest (`manifest.webmanifest`) for 192×192 / 512×512 / SVG app icons
    const mfBudget = remainingMs(1000);
    if (manifestUrl && mfBudget >= 180) {
      try {
        const mfRaw = await fetchRawBytes(manifestUrl, true, mfBudget, MAX_MANIFEST_BYTES);
        if (mfRaw) {
          const mfJson = new TextDecoder('utf-8', { fatal: false }).decode(mfRaw.bytes);
          const mfCandidates = extractManifestIconCandidates(mfJson, manifestUrl);
          if (mfCandidates.length > 0) {
            // Merge high-scoring manifest icons ahead of smaller fallback icons while keeping top SVGs first
            const merged = new Set<string>();
            const nextList: string[] = [];
            for (const u of candidateUrls) {
              if (/\.svg(?:[?#]|$)/i.test(u) && !merged.has(u)) {
                merged.add(u);
                nextList.push(u);
              }
            }
            for (const mc of mfCandidates) {
              if (!merged.has(mc.url)) {
                merged.add(mc.url);
                nextList.push(mc.url);
              }
            }
            for (const u of candidateUrls) {
              if (!merged.has(u)) {
                merged.add(u);
                nextList.push(u);
              }
            }
            candidateUrls = nextList;
          }
        }
      } catch {
        // ignore manifest fetch errors
      }
    }
  }

  // Even without HTML parse (or on SPA shell), probe standard 180×180 `/apple-touch-icon.png` root asset
  if (candidateUrls.length === 0 && origin) {
    candidateUrls = [`${origin}/apple-touch-icon.png`, `${origin}/favicon.svg`];
  }

  const maxProbes = Math.min(candidateUrls.length, 4);
  for (let i = 0; i < maxProbes; i++) {
    const itemBudget = remainingMs(1200);
    if (itemBudget < 160) break;

    const candidateUrl = candidateUrls[i]!;
    const blob = await fetchImageBlob(candidateUrl, canFetchHost, itemBudget);
    if (!blob) continue;

    const dim = await measureImageBlobMinDim(blob);
    if (dim > bestDim) {
      bestBlob = blob;
      bestDim = dim;
    }
    if (bestDim >= HIGH_RES_MIN_DIM) {
      break;
    }
  }

  return { blob: bestBlob, dim: bestDim, title: capturedTitle };
}

/**
 * Two-speed HD Favicon capture pipeline:
 * - Fast Preview Mode (`allowHostFetch: false` — used by `handleListOpenTabs` for 16×16 tab rows):
 *   Resolves live `tab.favIconUrl` (`data:image/...` or `http(s)`) + local Chrome `/_favicon/` cache in <20ms.
 * - High-Res Save Mode (`allowHostFetch: true` — used by Bookmark Save, Popup, Context Menu & URL Resolve):
 *   First secures a 0ms local `/_favicon/` baseline so slow sites never time out empty-handed, then probes `<head>` /
 *   `manifest.webmanifest` under a strict `3400ms` total deadline (`< 4500ms` frontend bridge timeout) and outputs
 *   lossless SVG (`<= 256KB`) or `<= 256px` Retina WebP!
 */
export async function captureFaviconL2(
  pageUrl: string,
  options: {
    size?: number;
    maxSize?: number;
    fallbackFavIconUrl?: string;
    allowHostFetch?: boolean;
    encodeDataUrl?: boolean;
  } = {}
): Promise<CapturedFaviconResult> {
  const size = options.size ?? 128;
  const maxSize = options.maxSize ?? DEFAULT_TARGET_MAX_SIZE;
  const encodeDataUrl = options.encodeDataUrl ?? true;
  const preferHighRes = Boolean(options.allowHostFetch);
  const deadlineAt = Date.now() + CAPTURE_TOTAL_BUDGET_MS;

  if (!isHttpUrl(pageUrl)) {
    return { ok: false, sourceTag: 'L4 首字徽章', error: '仅支持 http/https 页面' };
  }

  const isIntranet = isPrivateOrIntranetUrl(pageUrl);
  let capturedTitle: string | undefined;
  let bestBlob: Blob | null = null;
  let bestDim = 0;
  let sourceTag: 'L2 扩展缓存' | 'L2 内网抓包' = isIntranet ? 'L2 内网抓包' : 'L2 扩展缓存';

  const fb = options.fallbackFavIconUrl?.trim();

  // 1. 0ms synchronous data:image/... baseline (e.g. Discourse dynamic `<canvas>` badge)
  if (fb && isDataImageUri(fb)) {
    const inlineBlob = dataImageUriToBlob(fb);
    if (inlineBlob) {
      bestBlob = inlineBlob;
      bestDim = preferHighRes ? await measureImageBlobMinDim(inlineBlob) : HIGH_RES_MIN_DIM;
    }
  }

  // 2. 0ms local Chrome `/_favicon/` disk cache baseline BEFORE any external network fetches!
  if (!bestBlob || (preferHighRes && bestDim < HIGH_RES_MIN_DIM)) {
    const cachedFav = await fetchRealChromeCachedFavicon(pageUrl, size);
    if (cachedFav) {
      const cachedDim = preferHighRes
        ? await measureImageBlobMinDim(cachedFav)
        : HIGH_RES_MIN_DIM;
      if (!bestBlob || cachedDim > bestDim) {
        bestBlob = cachedFav;
        bestDim = cachedDim;
        sourceTag = 'L2 扩展缓存';
      }
    }
  }

  // 3. Optional live HTTP tab `favIconUrl` check within bounded budget
  if (fb && isHttpUrl(fb) && (!bestBlob || (preferHighRes && bestDim < HIGH_RES_MIN_DIM))) {
    const fbBudget = Math.max(0, Math.min(1200, deadlineAt - Date.now()));
    if (fbBudget >= 150) {
      const canIncludeCookies = await hasHostPermissionForUrl(fb);
      const fbBlob = await fetchImageBlob(fb, canIncludeCookies, fbBudget);
      if (fbBlob) {
        const fbDim = preferHighRes ? await measureImageBlobMinDim(fbBlob) : HIGH_RES_MIN_DIM;
        if (!bestBlob || fbDim > bestDim) {
          bestBlob = fbBlob;
          bestDim = fbDim;
          sourceTag = isIntranet ? 'L2 内网抓包' : 'L2 扩展缓存';
        }
      }
    }
  }

  // 4. High-Res Upgrade (`SVG` / `180×180 apple-touch-icon` / `192×192~512×512 manifest`) constrained by 3400ms total deadline
  if (preferHighRes && bestDim < HIGH_RES_MIN_DIM && deadlineAt - Date.now() >= 200) {
    const upgraded = await probeHighResSiteIcons(pageUrl, bestBlob, bestDim, deadlineAt);
    if (upgraded.title) capturedTitle = upgraded.title;
    if (upgraded.blob && (!bestBlob || upgraded.dim > bestDim)) {
      bestBlob = upgraded.blob;
      bestDim = upgraded.dim;
      sourceTag = isIntranet ? 'L2 内网抓包' : 'L2 扩展缓存';
    }
  }

  if (!bestBlob) {
    return {
      ok: false,
      title: capturedTitle,
      sourceTag: 'L4 首字徽章',
      error: '未命中本地 favicon 缓存',
    };
  }

  try {
    const compressed = await compressBlobToWebp(
      bestBlob,
      maxSize,
      DEFAULT_WEBP_QUALITY,
      encodeDataUrl
    );
    return {
      ok: true,
      blob: compressed.blob,
      dataUrl: compressed.dataUrl,
      title: capturedTitle,
      sourceTag,
    };
  } catch (err) {
    return {
      ok: false,
      title: capturedTitle,
      sourceTag: 'L4 首字徽章',
      error: toErrorMessage(err, '图标压缩失败'),
    };
  }
}
