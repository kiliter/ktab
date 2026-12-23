import { decodeHtmlEntities } from '@ktab/shared';
import { isHttpUrl, toErrorMessage } from './storage.js';

export interface CapturedFaviconResult {
  ok: boolean;
  dataUrl?: string;
  blob?: Blob;
  title?: string;
  sourceTag: 'L2 扩展缓存' | 'L2 内网抓包' | 'L4 首字徽章';
  error?: string;
}

function buildChromeFaviconUrl(pageUrl: string, size = 64): string {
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
 * Compress an image Blob to WebP (<= maxSize px square) using OffscreenCanvas
 * (compatible with MV3 Service Worker & DOM contexts). Falls back safely if
 * decoding or WebP encoding is unavailable (e.g. SVG).
 */
async function compressBlobToWebp(
  inputBlob: Blob,
  maxSize = 128,
  quality = 0.86,
): Promise<{ blob: Blob; dataUrl: string }> {
  if (!inputBlob || inputBlob.size === 0) {
    throw new Error('Empty image blob');
  }

  // Keep tiny crisp SVGs directly if bitmap decoding isn't desirable, or attempt OffscreenCanvas
  const isSvg = inputBlob.type === 'image/svg+xml';

  if (!isSvg && typeof createImageBitmap === 'function' && typeof OffscreenCanvas === 'function') {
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
          const dataUrl = await blobToDataUrl(webpBlob);
          return { blob: webpBlob, dataUrl };
        }
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall through to HTML canvas or raw blob fallback
    }
  }

  // DOM fallback (popup / newtab) if OffscreenCanvas wasn't available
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
            canvas.toBlob((b) => resolve(b), 'image/webp', quality),
          );
          if (webpBlob) {
            const dataUrl = await blobToDataUrl(webpBlob);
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

  const dataUrl = await blobToDataUrl(inputBlob);
  return { blob: inputBlob, dataUrl };
}

function extractTitleFromHtml(html: string): string | undefined {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match?.[1]) return undefined;
  const cleaned = decodeHtmlEntities(match[1]);
  return cleaned || undefined;
}

function extractBestIconUrlFromHtml(html: string, baseUrl: string): string | undefined {
  const linkRegex = /<link\b[^>]*>/gi;
  const candidates: Array<{ href: string; score: number }> = [];
  let match: RegExpExecArray | null;

  while ((match = linkRegex.exec(html)) !== null) {
    const tag = match[0];
    const relMatch = tag.match(/\brel\s*=\s*["']([^"']+)["']/i);
    const hrefMatch = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (!relMatch || !hrefMatch) continue;

    const rel = relMatch[1].toLowerCase();
    const href = hrefMatch[1].trim();
    if (!href) continue;

    let score = 0;
    if (rel.includes('apple-touch-icon')) score = 100;
    else if (rel.includes('icon')) score = 60;
    else if (rel.includes('mask-icon')) score = 40;
    else continue;

    const sizesMatch = tag.match(/\bsizes\s*=\s*["'](\d+)x\d+["']/i);
    if (sizesMatch) {
      const dim = Number(sizesMatch[1]);
      if (dim >= 64 && dim <= 256) score += 25;
      else if (dim >= 32) score += 10;
    }
    if (href.endsWith('.svg') || href.endsWith('.png') || href.endsWith('.webp')) {
      score += 8;
    }

    try {
      const resolved = new URL(href, baseUrl).toString();
      candidates.push({ href: resolved, score });
    } catch {
      // Ignore malformed URLs
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  if (candidates.length > 0) return candidates[0].href;

  try {
    return new URL('/favicon.ico', baseUrl).toString();
  } catch {
    return undefined;
  }
}

async function fetchImageBlob(url: string, includeCredentials: boolean): Promise<Blob | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      credentials: includeCredentials ? 'include' : 'omit',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob || blob.size < 32) return null;
    if (blob.type && !blob.type.startsWith('image/') && blob.type !== 'application/octet-stream') {
      return null;
    }
    return blob;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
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
 * L2 Favicon capture pipeline:
 * 1. Chrome built-in `/_favicon/?pageUrl=...&size=64` (zero network, reads Chrome's local favicon DB).
 * 2. Direct `tab.favIconUrl` if provided.
 * 3. Optional `<all_urls>` host-permission cookie-bearing fetch for intranet/SSO pages to grab `<title>` & high-res favicon.
 */
export async function captureFaviconL2(
  pageUrl: string,
  options: {
    size?: number;
    maxSize?: number;
    fallbackFavIconUrl?: string;
    allowHostFetch?: boolean;
  } = {},
): Promise<CapturedFaviconResult> {
  const size = options.size ?? 64;
  const maxSize = options.maxSize ?? 128;

  if (!isHttpUrl(pageUrl)) {
    return { ok: false, sourceTag: 'L4 首字徽章', error: '仅支持 http/https 页面' };
  }

  let capturedTitle: string | undefined;
  let capturedBlob: Blob | null = null;
  let sourceTag: 'L2 扩展缓存' | 'L2 内网抓包' = 'L2 扩展缓存';

  // Step 1: Optional intranet/SSO cookie-bearing fetch when requested and permitted
  if (options.allowHostFetch && (await hasHostPermissionForUrl(pageUrl))) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const pageRes = await fetch(pageUrl, {
        credentials: 'include',
        signal: controller.signal,
      });
      if (pageRes.ok) {
        const contentType = pageRes.headers.get('content-type') || '';
        if (contentType.includes('text/html')) {
          const html = (await pageRes.text()).slice(0, 120_000);
          capturedTitle = extractTitleFromHtml(html);
          const iconHref = extractBestIconUrlFromHtml(html, pageRes.url || pageUrl);
          if (iconHref) {
            const iconBlob = await fetchImageBlob(iconHref, true);
            if (iconBlob) {
              capturedBlob = iconBlob;
              sourceTag = 'L2 内网抓包';
            }
          }
        }
      }
    } catch {
      // Ignore intranet fetch failure and fall back to Chrome /_favicon/
    } finally {
      clearTimeout(timer);
    }
  }

  // Step 2: Chrome built-in /_favicon/ cache
  if (!capturedBlob) {
    const chromeFavUrl = buildChromeFaviconUrl(pageUrl, size);
    const favBlob = await fetchImageBlob(chromeFavUrl, false);
    if (favBlob) {
      capturedBlob = favBlob;
      sourceTag = 'L2 扩展缓存';
    }
  }

  // Step 3: Direct tab.favIconUrl fallback (when popup/context-menu passes it)
  if (!capturedBlob && options.fallbackFavIconUrl && isHttpUrl(options.fallbackFavIconUrl)) {
    const directBlob = await fetchImageBlob(options.fallbackFavIconUrl, false);
    if (directBlob) {
      capturedBlob = directBlob;
      sourceTag = 'L2 扩展缓存';
    }
  }

  if (!capturedBlob) {
    return {
      ok: false,
      title: capturedTitle,
      sourceTag: 'L4 首字徽章',
      error: '未命中本地 favicon 缓存',
    };
  }

  try {
    const compressed = await compressBlobToWebp(capturedBlob, maxSize, 0.86);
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
