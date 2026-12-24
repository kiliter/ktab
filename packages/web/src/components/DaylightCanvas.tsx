import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import type { AppearanceConfig } from '../types';

// 仅在无图片壁纸时按需加载 3D 程序化棱镜画布，默认图片壁纸工作台 0 字节开销
const LazyLiquidPrismCanvas = lazy(() =>
  import('./LiquidPrismCanvas').then((m) => ({ default: m.LiquidPrismCanvas }))
);

interface Props {
  config: AppearanceConfig;
  activeWallpaperUrl: string | null;
  /** Deduplicated wallpaper pool kept mounted as persistent GPU layers for 0ms stutter-free tab switching */
  wallpaperPool?: string[];
  radarPulseKey: number;
  /** +1 = switching right (sweep right->left), -1 = switching left (sweep left->right) */
  switchDirection?: 1 | -1;
}

function areStringArraysEqual(a?: string[], b?: string[]): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export const DaylightCanvas: React.FC<Props> = React.memo(
  ({
    config,
    activeWallpaperUrl,
    wallpaperPool = [],
    radarPulseKey,
    switchDirection = 1,
  }) => {
    const { wallpaperPreset, wallpaperBlur, wallpaperScrim, showGridOverlay } = config;

    // Build stable deduplicated persistent layer pool (always includes activeWallpaperUrl if present)
    const poolUrls = useMemo(() => {
      const set = new Set<string>();
      for (const u of wallpaperPool) {
        if (u) set.add(u);
      }
      if (activeWallpaperUrl) set.add(activeWallpaperUrl);
      return Array.from(set);
    }, [wallpaperPool, activeWallpaperUrl]);

    // Trigger lightweight pure-GPU optical amber beam on wallpaper change & keep outgoing layer GPU-promoted during crossfade
    const prevUrlRef = useRef<string | null>(activeWallpaperUrl);
    const [transitioningOutUrl, setTransitioningOutUrl] = useState<string | null>(null);
    const [beamState, setBeamState] = useState<{ id: number; dir: 1 | -1 } | null>(null);
    const beamTimerRef = useRef<number | null>(null);

    useEffect(() => {
      if (activeWallpaperUrl === prevUrlRef.current) return;
      const outgoing = prevUrlRef.current;
      prevUrlRef.current = activeWallpaperUrl;

      if (!activeWallpaperUrl) return;
      if (beamTimerRef.current) window.clearTimeout(beamTimerRef.current);

      setTransitioningOutUrl(outgoing);
      setBeamState((prev) => ({
        id: (prev?.id ?? 0) + 1,
        dir: switchDirection,
      }));
      beamTimerRef.current = window.setTimeout(() => {
        beamTimerRef.current = null;
        setBeamState(null);
        setTransitioningOutUrl(null);
      }, 380);
    }, [activeWallpaperUrl, switchDirection]);

    useEffect(() => {
      return () => {
        if (beamTimerRef.current) window.clearTimeout(beamTimerRef.current);
      };
    }, []);

    const showImage = Boolean(activeWallpaperUrl);
    const blurFilter = wallpaperBlur > 0 ? `blur(${wallpaperBlur}px)` : undefined;

    return (
      <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none bg-[#eef4fb]">
        {showImage ? (
          <>
            {/* Persistent Wallpaper Pool: only promote active & outgoing layers to GPU VRAM */}
            {poolUrls.map((url) => {
              const isActive = url === activeWallpaperUrl;
              const isTransitioning = isActive || url === transitioningOutUrl;
              const inactiveShift = switchDirection === 1 ? '-1.6%' : '1.6%';
              return (
                <img
                  key={url}
                  src={url}
                  alt=""
                  decoding="async"
                  loading="eager"
                  aria-hidden={!isActive}
                  style={{
                    filter: isActive ? blurFilter : undefined,
                    opacity: isActive ? 1 : 0,
                    transform: isActive
                      ? 'translate3d(0, 0, 0) scale(1.01)'
                      : `translate3d(${inactiveShift}, 0, 0) scale(1.035)`,
                    willChange: isTransitioning ? 'opacity, transform' : undefined,
                    zIndex: isActive ? 2 : 1,
                  }}
                  className="wp-pool-layer absolute inset-0 w-full h-full object-cover"
                />
              );
            })}

            {/* Pure GPU semi-transparent amber optical beam (zero mix-blend-mode readback) */}
            {beamState && (
              <div
                key={`beam-${beamState.id}`}
                aria-hidden="true"
                className={`absolute inset-y-[-10%] w-[24vw] max-w-[320px] z-[3] pointer-events-none ${
                  beamState.dir === 1 ? 'wp-laser-from-right' : 'wp-laser-from-left'
                }`}
              />
            )}

            {/* Subtle readability veil */}
            <div
              className="absolute inset-0 z-[4] transition-opacity duration-300"
              style={{
                background: `linear-gradient(180deg, rgba(255,255,255,${Math.min(
                  0.55,
                  wallpaperScrim + 0.05
                )}) 0%, rgba(255,255,255,${wallpaperScrim}) 48%, rgba(255,255,255,${Math.min(
                  0.5,
                  wallpaperScrim + 0.04
                )}) 100%)`,
              }}
            />
          </>
        ) : (
          <Suspense fallback={null}>
            <LazyLiquidPrismCanvas
              preset={wallpaperPreset === 'custom' ? 'pure-prism' : wallpaperPreset}
              radarPulseKey={radarPulseKey}
            />
          </Suspense>
        )}

        {showGridOverlay && <div className="absolute inset-0 z-[5] daylight-grid-pattern" />}
      </div>
    );
  },
  (prev, next) =>
    prev.activeWallpaperUrl === next.activeWallpaperUrl &&
    prev.radarPulseKey === next.radarPulseKey &&
    prev.switchDirection === next.switchDirection &&
    prev.config.wallpaperPreset === next.config.wallpaperPreset &&
    prev.config.wallpaperBlur === next.config.wallpaperBlur &&
    prev.config.wallpaperScrim === next.config.wallpaperScrim &&
    prev.config.showGridOverlay === next.config.showGridOverlay &&
    areStringArraysEqual(prev.wallpaperPool, next.wallpaperPool)
);

DaylightCanvas.displayName = 'DaylightCanvas';
