import { extractHtmlMeta } from '@ktab/shared';
import { isHttpUrl, toErrorMessage } from './storage.js';

export interface CapturedFaviconResult {
  ok: boolean;
  dataUrl?: string;
  blob?: Blob;
  title?: string;
  sourceTag: 'L2 扩展缓存' | 'L2 内网抓包' | 'L4 首字徽章';
  error?: string;
}

const MAX_HTML_SNIPPET_BYTES = 120_000;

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
 * Streams up to `maxBytes` of HTML and cancels immediately once `</head>` is reached,
 * avoiding buffering multi-MB intranet HTML responses in the MV3 Service Worker.
 */
async function readHtmlHeadStream(res: Response, maxBytes = MAX_HTML_SNIPPET_BYTES): Promise<string> {
  if (!res.body) {
    return (await res.text()).slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let html = '';

  try {
    while (received < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      received += value.byteLength;
      html += decoder.decode(value, { stream: true });
      if (/<\/head\s*>/i.test(html)) {
        await reader.cancel();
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
 * Compress an image Blob to WebP (<= maxSize px square) using OffscreenCanvas
 * (compatible with MV3 Service Worker & DOM contexts). Skips FileReader Base64 encoding
 * when `encodeDataUrl` is false (e.g. direct multipart file upload from context menu).
 */
async function compressBlobToWebp(
  inputBlob: Blob,
  maxSize = 128,
  quality = 0.86,
  encodeDataUrl = true
): Promise<{ blob: Blob; dataUrl?: string }> {
  if (!inputBlob || inputBlob.size === 0) {
    throw new Error('Empty image blob');
  }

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
          const dataUrl = encodeDataUrl ? await blobToDataUrl(webpBlob) : undefined;
          return { blob: webpBlob, dataUrl };
        }
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall through to HTML canvas or raw blob fallback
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

async function fetchImageBlob(url: string, includeCredentials: boolean): Promise<Blob | null> {
  try {
    const res = await fetch(url, {
      credentials: includeCredentials ? 'include' : 'omit',
      signal: AbortSignal.timeout(5000),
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
 * L2 Favicon capture pipeline (reuses @ktab/shared `extractHtmlMeta`):
 * 1. Optional `<all_urls>` cookie-bearing intranet fetch (streams up to `</head>`).
 * 2. Chrome built-in `/_favicon/?pageUrl=...&size=64` (zero network).
 * 3. Direct `tab.favIconUrl` fallback.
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
  const size = options.size ?? 64;
  const maxSize = options.maxSize ?? 128;
  const encodeDataUrl = options.encodeDataUrl ?? true;

  if (!isHttpUrl(pageUrl)) {
    return { ok: false, sourceTag: 'L4 首字徽章', error: '仅支持 http/https 页面' };
  }

  let capturedTitle: string | undefined;
  let capturedBlob: Blob | null = null;
  let sourceTag: 'L2 扩展缓存' | 'L2 内网抓包' = 'L2 扩展缓存';

  if (options.allowHostFetch && (await hasHostPermissionForUrl(pageUrl))) {
    try {
      const pageRes = await fetch(pageUrl, {
        credentials: 'include',
        signal: AbortSignal.timeout(5000),
      });
      if (pageRes.ok) {
        const contentType = pageRes.headers.get('content-type') || '';
        if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
          const html = await readHtmlHeadStream(pageRes);
          const meta = extractHtmlMeta(html, pageRes.url || pageUrl);
          if (meta.title) capturedTitle = meta.title;
          if (meta.iconUrl) {
            const iconBlob = await fetchImageBlob(meta.iconUrl, true);
            if (iconBlob) {
              capturedBlob = iconBlob;
              sourceTag = 'L2 内网抓包';
            }
          }
        }
      }
    } catch {
      // Fall back to Chrome /_favicon/
    }
  }

  if (!capturedBlob) {
    const chromeFavUrl = buildChromeFaviconUrl(pageUrl, size);
    const favBlob = await fetchImageBlob(chromeFavUrl, false);
    if (favBlob) {
      capturedBlob = favBlob;
      sourceTag = 'L2 扩展缓存';
    }
  }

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
    const compressed = await compressBlobToWebp(capturedBlob, maxSize, 0.86, encodeDataUrl);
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
