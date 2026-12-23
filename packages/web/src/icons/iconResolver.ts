import {
  ACCENT_COLOR_PALETTE,
  deriveFallbackLetters,
  normalizeHttpUrl,
} from '@ktab/shared';
import { requestFaviconFromExtension } from '../bridge/extensionBridge';
import { matchBrandIcon } from '../data/brandIcons';
import type { IconSourceTag, IconType } from '../types';

export interface ResolvedIconMeta {
  title?: string;
  iconType: IconType;
  iconValue: string;
  accentColor: string;
  sourceTag: IconSourceTag;
  stepSummary: string;
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export const normalizeUrl = normalizeHttpUrl;

export function isPrivateOrIntranetUrl(raw: string): boolean {
  try {
    const u = new URL(normalizeUrl(raw));
    const host = u.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.lan') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    );
  } catch {
    return false;
  }
}

export function deriveTitleFromUrl(raw: string): string {
  try {
    const u = new URL(normalizeUrl(raw));
    const host = u.hostname.replace(/^www\./, '');
    const first = host.split('.')[0] || host;
    return first.charAt(0).toUpperCase() + first.slice(1);
  } catch {
    return raw.slice(0, 12) || 'Site';
  }
}

export function deriveDeterministicBadge(
  urlOrTitle: string
): { letters: string; accentColor: string } {
  const clean = urlOrTitle.trim();
  const isUrl = /^https?:\/\//i.test(clean);
  const base = isUrl ? deriveTitleFromUrl(clean) : clean;
  const letters = deriveFallbackLetters(isUrl ? '' : clean, isUrl ? clean : '');
  const accentColor =
    ACCENT_COLOR_PALETTE[hashString(base || 'ktab') % ACCENT_COLOR_PALETTE.length];
  return { letters, accentColor };
}

/**
 * Client-side Canvas WebP compression for icons (<=128px) and wallpapers (<=1920px / 480px thumb / 64px blur).
 */
export function compressImageToWebP(
  source: File | Blob | string,
  options: {
    maxSize: number;
    quality?: number;
    blurPx?: number;
  }
): Promise<string> {
  const { maxSize, quality = 0.85, blurPx = 0 } = options;

  return new Promise((resolve, reject) => {
    const loadImg = (srcUrl: string, revokeAfter: boolean) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const longest = Math.max(img.width, img.height, 1);
          const scale = longest > maxSize ? maxSize / longest : 1;
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            if (revokeAfter) URL.revokeObjectURL(srcUrl);
            resolve(srcUrl);
            return;
          }
          if (blurPx > 0) {
            ctx.filter = `blur(${blurPx}px)`;
          }
          ctx.drawImage(img, 0, 0, w, h);
          let output: string;
          try {
            output = canvas.toDataURL('image/webp', quality);
            if (!output.startsWith('data:image/webp')) {
              output = canvas.toDataURL('image/png');
            }
          } catch {
            output = canvas.toDataURL('image/png');
          }
          if (revokeAfter) URL.revokeObjectURL(srcUrl);
          resolve(output);
        } catch (err) {
          if (revokeAfter) URL.revokeObjectURL(srcUrl);
          reject(err);
        }
      };
      img.onerror = (err) => {
        if (revokeAfter) URL.revokeObjectURL(srcUrl);
        reject(err);
      };
      img.src = srcUrl;
    };

    if (typeof source === 'string') {
      loadImg(source, false);
    } else {
      const objectUrl = URL.createObjectURL(source);
      loadImg(objectUrl, true);
    }
  });
}

/**
 * Generates both full-res (<=1920px WebP) and gallery thumb (<=480px WebP) for wallpaper uploads.
 */
export async function compressWallpaperUpload(
  file: File
): Promise<{ fullDataUrl: string; thumbDataUrl: string }> {
  const [fullDataUrl, thumbDataUrl] = await Promise.all([
    compressImageToWebP(file, { maxSize: 1920, quality: 0.84 }),
    compressImageToWebP(file, { maxSize: 480, quality: 0.72 }),
  ]);
  return { fullDataUrl, thumbDataUrl };
}

/**
 * Generates a tiny 64px blurred WebP thumbnail for 0ms anti-flash extension background painting.
 */
export async function generateAntiFlashBlurThumb(
  wallpaperUrl: string
): Promise<string | null> {
  try {
    return await compressImageToWebP(wallpaperUrl, {
      maxSize: 64,
      quality: 0.55,
      blurPx: 3,
    });
  } catch {
    return null;
  }
}

/**
 * Converts a dataURL into a Blob for multipart PocketBase file uploads.
 */
export function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const [header, base64] = dataUrl.split(',');
    if (!header || !base64) return null;
    const mimeMatch = header.match(/data:([^;]+);base64/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/webp';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

/**
 * Production 4-Tier Favicon & Title Waterfall:
 * L1: Offline curated official brand icon matcher (0ms)
 * L2: Chrome Extension Bridge /_favicon/ & optional intranet cookie-bearing capture
 * L3: Self-hosted PocketBase POST /api/ktab/fetch-meta (with CF Worker fallback on server)
 * L4: Deterministic high-contrast letter badge
 */
export async function resolveSiteMetaAndIcon(
  rawUrl: string,
  options: {
    currentTitle?: string;
    serverUrl?: string;
    authToken?: string;
    onStep?: (stepText: string) => void;
  } = {}
): Promise<ResolvedIconMeta> {
  const { currentTitle = '', serverUrl, authToken, onStep } = options;
  const fullUrl = normalizeUrl(rawUrl);

  // L1: Offline brand icon matcher (0ms, zero network)
  onStep?.('L1 检索官方原版品牌图标库...');
  const matchedBrand = matchBrandIcon(`${fullUrl} ${currentTitle}`);
  if (matchedBrand) {
    return {
      title: currentTitle || matchedBrand.name,
      iconType: 'brand',
      iconValue: matchedBrand.slug,
      accentColor: matchedBrand.accent,
      sourceTag: 'L1 品牌库',
      stepSummary: `命中 L1 官方原版图标：${matchedBrand.name}（0ms 零外网请求）`,
    };
  }

  const isPrivate = isPrivateOrIntranetUrl(fullUrl);
  const { letters, accentColor } = deriveDeterministicBadge(currentTitle || fullUrl);

  // L2: Chrome Extension Bridge (/_favicon/ + optional intranet host fetch)
  onStep?.(
    isPrivate
      ? 'L2 正在通过扩展 /_favicon/ 缓存抓取原版内网图标...'
      : 'L2 查询扩展本地 /_favicon/ 缓存...'
  );
  const extRes = await requestFaviconFromExtension(fullUrl);
  if (extRes?.dataUrl) {
    let compressed = extRes.dataUrl;
    try {
      compressed = await compressImageToWebP(extRes.dataUrl, { maxSize: 128, quality: 0.88 });
    } catch {
      // keep original dataUrl
    }
    const sourceTag: IconSourceTag = isPrivate ? 'L2 内网抓包' : 'L2 扩展缓存';
    return {
      title: currentTitle || extRes.title || deriveTitleFromUrl(fullUrl),
      iconType: 'uploaded',
      iconValue: compressed,
      accentColor,
      sourceTag,
      stepSummary: `命中 ${sourceTag}（已转 WebP <=128px 准备云端持久化）`,
    };
  }

  // L3: PocketBase Server /api/ktab/fetch-meta (skip for private LAN IPs which server cannot reach)
  if (!isPrivate && serverUrl) {
    onStep?.('L2 未命中 → 转调 L3 云端 /api/ktab/fetch-meta（含海外 CF Worker 兜底）...');
    try {
      const endpoint = `${serverUrl.replace(/\/+$/, '')}/api/ktab/fetch-meta`;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (authToken) {
        headers.Authorization = authToken;
      }

      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 5000);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({ url: fullUrl }),
        signal: controller.signal,
      });
      window.clearTimeout(timeout);

      if (res.ok) {
        const data = (await res.json()) as {
          title?: string;
          iconDataUrl?: string;
          iconUrl?: string;
        };
        const resolvedTitle = currentTitle || data.title || deriveTitleFromUrl(fullUrl);
        const rawIcon = data.iconDataUrl || data.iconUrl;
        if (rawIcon) {
          let finalIcon = rawIcon;
          if (rawIcon.startsWith('data:')) {
            try {
              finalIcon = await compressImageToWebP(rawIcon, { maxSize: 128, quality: 0.88 });
            } catch {
              // keep dataUrl
            }
          }
          return {
            title: resolvedTitle,
            iconType: 'uploaded',
            iconValue: finalIcon,
            accentColor,
            sourceTag: 'L3 云端兜底',
            stepSummary: '命中 L3 云端元数据与原版图标',
          };
        }
        return {
          title: resolvedTitle,
          iconType: 'letter',
          iconValue: deriveDeterministicBadge(resolvedTitle).letters,
          accentColor,
          sourceTag: 'L4 首字徽章',
          stepSummary: '已抓取站点标题，未发现有效图标，已回退 L4 首字徽章（支持 Ctrl+V 贴图）',
        };
      }
    } catch {
      // Fall through cleanly to L4
    }
  }

  // L4: Deterministic Letter Badge
  const fallbackTitle = currentTitle || deriveTitleFromUrl(fullUrl);
  const badge = deriveDeterministicBadge(fallbackTitle);
  return {
    title: fallbackTitle,
    iconType: 'letter',
    iconValue: badge.letters || letters,
    accentColor: badge.accentColor,
    sourceTag: 'L4 首字徽章',
    stepSummary: isPrivate
      ? '内网站点暂未命中扩展缓存，已生成 L4 首字徽章（可直接 Ctrl+V 粘贴截图/图标）'
      : '已回退 L4 确定性首字徽章（可从下方品牌库选择或直接 Ctrl+V 贴图）',
  };
}
