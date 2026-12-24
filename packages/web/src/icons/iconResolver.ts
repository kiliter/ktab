import {
  deriveDeterministicBadge,
  deriveTitleFromUrl,
  isPrivateOrIntranetUrl,
  normalizeHttpUrl,
  parseBase64DataUrl,
} from '@ktab/shared';
import { ktabFetchJson } from '../api/ktabHttpClient';
import { requestFaviconFromExtension } from '../bridge/extensionBridge';
import { matchBrandIcon } from '../data/brandIcons';
import type { IconSourceTag, IconType } from '../types';

export { deriveDeterministicBadge, deriveTitleFromUrl, isPrivateOrIntranetUrl };

export interface ResolvedIconMeta {
  title?: string;
  iconType: IconType;
  iconValue: string;
  accentColor: string;
  sourceTag: IconSourceTag;
  stepSummary: string;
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

const ICON_TARGET_MAX_SIZE = 256;
const ICON_WEBP_QUALITY = 0.92;

function isSvgDataUrl(value: string): boolean {
  return /^data:image\/svg\+xml[,;]/i.test(value.trim());
}

/**
 * Compresses an uploaded or pasted icon image to <=256px Retina WebP (preserving lossless vector SVGs intact),
 * falling back cleanly to FileReader DataURL if canvas decoding fails (e.g. specialized ICO/SVG).
 */
export async function compressIconFileToDataUrl(
  file: File,
  maxSize = ICON_TARGET_MAX_SIZE
): Promise<string> {
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('读取 SVG 图标失败'));
      };
      reader.onerror = () => reject(reader.error ?? new Error('读取 SVG 图标失败'));
      reader.readAsDataURL(file);
    });
  }
  try {
    return await compressImageToWebP(file, { maxSize, quality: ICON_WEBP_QUALITY });
  } catch {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('读取图标失败'));
      };
      reader.onerror = () => reject(reader.error ?? new Error('读取图标失败'));
      reader.readAsDataURL(file);
    });
  }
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
 * Converts a dataURL into a Blob for multipart PocketBase file uploads using @ktab/shared lookup decoder.
 */
export function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const parsed = parseBase64DataUrl(dataUrl);
    if (!parsed) return null;
    const copy = new Uint8Array(parsed.bytes.byteLength);
    copy.set(parsed.bytes);
    return new Blob([copy], { type: parsed.mime || 'image/webp' });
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
    preCapturedFaviconUrl?: string;
    onStep?: (stepText: string) => void;
  } = {}
): Promise<ResolvedIconMeta> {
  const {
    currentTitle = '',
    serverUrl,
    authToken,
    preCapturedFaviconUrl,
    onStep,
  } = options;
  const fullUrl = normalizeHttpUrl(rawUrl);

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
  const trimmedPreCaptured = preCapturedFaviconUrl?.trim();

  // L2: Chrome Extension Bridge — upgrades 16x16 / 32x32 tab favicons to HD SVG / 180x180 apple-touch-icon / 256px WebP!
  onStep?.(
    isPrivate
      ? 'L2 正在通过扩展抓取原版高清内网图标...'
      : 'L2 正在通过扩展抓取原版高清大图（SVG / 180×180+）...'
  );
  const extRes = await requestFaviconFromExtension(fullUrl, {
    size: 128,
    fallbackFavIconUrl: trimmedPreCaptured,
    allowIntranetFetch: true,
    timeoutMs: 4500,
  });
  if (extRes?.dataUrl) {
    let compressed = extRes.dataUrl;
    if (!isSvgDataUrl(compressed)) {
      try {
        compressed = await compressImageToWebP(extRes.dataUrl, {
          maxSize: ICON_TARGET_MAX_SIZE,
          quality: ICON_WEBP_QUALITY,
        });
      } catch {
        // keep original dataUrl
      }
    }
    const sourceTag: IconSourceTag = isPrivate ? 'L2 内网抓包' : 'L2 扩展缓存';
    return {
      title: currentTitle || extRes.title || deriveTitleFromUrl(fullUrl),
      iconType: 'uploaded',
      iconValue: compressed,
      accentColor,
      sourceTag,
      stepSummary: `命中 ${sourceTag}（已保留矢量 SVG 或高清 <=256px WebP）`,
    };
  }

  // Fallback to pre-captured open-tab data:image/... if extension bridge timed out
  if (trimmedPreCaptured && /^data:image\/[a-z0-9.+-]+[,;]/i.test(trimmedPreCaptured)) {
    let compressed = trimmedPreCaptured;
    if (!isSvgDataUrl(compressed)) {
      try {
        compressed = await compressImageToWebP(trimmedPreCaptured, {
          maxSize: ICON_TARGET_MAX_SIZE,
          quality: ICON_WEBP_QUALITY,
        });
      } catch {
        // keep original data:image/...
      }
    }
    const sourceTag: IconSourceTag = isPrivate ? 'L2 内网抓包' : 'L2 扩展缓存';
    return {
      title: currentTitle || deriveTitleFromUrl(fullUrl),
      iconType: 'uploaded',
      iconValue: compressed,
      accentColor,
      sourceTag,
      stepSummary: `命中 ${sourceTag}（复用当前标签页图标）`,
    };
  }

  // L3: PocketBase Server /api/ktab/fetch-meta (skip for private LAN/Tailscale IPs which server cannot reach)
  if (!isPrivate && serverUrl && fullUrl) {
    onStep?.('L2 未命中 → 转调 L3 云端 /api/ktab/fetch-meta（优先抓取高清 SVG / 180px+ 图标）...');
    try {
      const { ok, data } = await ktabFetchJson<{
        title?: string;
        iconDataUrl?: string;
        iconUrl?: string;
      }>(serverUrl, '/api/ktab/fetch-meta', {
        method: 'POST',
        token: authToken,
        body: { url: fullUrl },
        timeoutMs: 6500,
      });

      if (ok && data) {
        const resolvedTitle = currentTitle || data.title || deriveTitleFromUrl(fullUrl);
        const rawIcon = data.iconDataUrl || data.iconUrl;
        if (rawIcon) {
          let finalIcon = rawIcon;
          if (rawIcon.startsWith('data:') && !isSvgDataUrl(rawIcon)) {
            try {
              finalIcon = await compressImageToWebP(rawIcon, {
                maxSize: ICON_TARGET_MAX_SIZE,
                quality: ICON_WEBP_QUALITY,
              });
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
  const fallbackTitle = currentTitle || deriveTitleFromUrl(fullUrl || rawUrl);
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
