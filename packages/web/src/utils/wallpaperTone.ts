import { useEffect, useState } from 'react';

export type WallpaperTone = 'light' | 'dark';

const SAMPLE_W = 32;
const SAMPLE_H = 18;
const toneCache = new Map<string, WallpaperTone>();
const pendingToneMap = new Map<string, Promise<WallpaperTone>>();
const decodedCache = new Set<string>();
let sharedSampleCtx: CanvasRenderingContext2D | null = null;

function getSampleContext(): CanvasRenderingContext2D | null {
  if (sharedSampleCtx) return sharedSampleCtx;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = SAMPLE_W;
  canvas.height = SAMPLE_H;
  sharedSampleCtx = canvas.getContext('2d', { willReadFrequently: true });
  return sharedSampleCtx;
}

function sampleLoadedImageTone(img: HTMLImageElement): WallpaperTone {
  try {
    const ctx = getSampleContext();
    if (!ctx) return 'light';
    ctx.clearRect(0, 0, SAMPLE_W, SAMPLE_H);
    ctx.drawImage(img, 0, 0, SAMPLE_W, SAMPLE_H);
    const { data } = ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H);

    let weightedSum = 0;
    let weightTotal = 0;
    for (let y = 0; y < SAMPLE_H; y++) {
      const rowWeight = y < 6 ? 1.5 : y < 14 ? 1.2 : 0.8;
      for (let x = 0; x < SAMPLE_W; x++) {
        const idx = (y * SAMPLE_W + x) * 4;
        const lum =
          (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255;
        weightedSum += lum * rowWeight;
        weightTotal += rowWeight;
      }
    }
    const avgLum = weightTotal > 0 ? weightedSum / weightTotal : 0.7;
    return avgLum < 0.54 ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

/**
 * Seeds already-persisted dominantTone values from the wallpaper gallery directly into
 * memory cache so startup skips redundant image decode & pixel readback.
 */
export function seedWallpaperTones(
  entries: ReadonlyArray<{ url?: string | null; dominantTone?: WallpaperTone }>
): void {
  for (const entry of entries) {
    if (entry.url && entry.dominantTone && !toneCache.has(entry.url)) {
      toneCache.set(entry.url, entry.dominantTone);
    }
  }
}

/**
 * Preloads & decodes wallpaper images off the critical render path and warms
 * the luminance tone cache using a single Image instance (zero duplicate decode).
 */
export function preloadWallpapers(urls: Array<string | null | undefined>): void {
  for (const url of urls) {
    if (!url || decodedCache.has(url)) continue;
    decodedCache.add(url);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';

    const sampleOnceReady = () => {
      if (!toneCache.has(url)) {
        toneCache.set(url, sampleLoadedImageTone(img));
      }
    };

    img.onload = sampleOnceReady;
    img.src = url;
    if (typeof img.decode === 'function') {
      img
        .decode()
        .then(sampleOnceReady)
        .catch(() => {});
    }
  }
}

/**
 * Samples an image URL on a tiny reusable offscreen canvas to determine whether the wallpaper
 * is visually bright ('light') or dark/deep ('dark'). Deduplicates concurrent requests per URL.
 */
export function detectImageTone(url: string): Promise<WallpaperTone> {
  const cached = toneCache.get(url);
  if (cached) return Promise.resolve(cached);

  const pending = pendingToneMap.get(url);
  if (pending) return pending;

  const task = new Promise<WallpaperTone>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const tone = sampleLoadedImageTone(img);
      toneCache.set(url, tone);
      pendingToneMap.delete(url);
      resolve(tone);
    };
    img.onerror = () => {
      pendingToneMap.delete(url);
      resolve('light');
    };
    img.src = url;
  });

  pendingToneMap.set(url, task);
  return task;
}

export function useWallpaperTone(wallpaperUrl: string | null): WallpaperTone {
  const cachedTone = wallpaperUrl ? toneCache.get(wallpaperUrl) : 'light';
  const [asyncTone, setAsyncTone] = useState<{ url: string | null; tone: WallpaperTone }>({
    url: wallpaperUrl,
    tone: cachedTone ?? 'light',
  });

  useEffect(() => {
    if (!wallpaperUrl || toneCache.has(wallpaperUrl)) {
      return;
    }
    let cancelled = false;
    void detectImageTone(wallpaperUrl).then((result) => {
      if (!cancelled) {
        setAsyncTone({ url: wallpaperUrl, tone: result });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [wallpaperUrl]);

  if (!wallpaperUrl) return 'light';
  if (cachedTone) return cachedTone;
  return asyncTone.url === wallpaperUrl ? asyncTone.tone : 'light';
}
