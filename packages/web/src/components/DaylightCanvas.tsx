import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { AppearanceConfig } from '../types';
import { LiquidPrismCanvas } from './LiquidPrismCanvas';

interface Props {
  config: AppearanceConfig;
  activeWallpaperUrl: string | null;
  /** Deduplicated wallpaper pool kept mounted as persistent GPU layers for 0ms stutter-free tab switching */
  wallpaperPool?: string[];
  radarPulseKey: number;
  /** +1 = switching right (sweep right->left), -1 = switching left (sweep left->right) */
  switchDirection?: 1 | -1;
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

    // Trigger lightweight pure-GPU optical amber beam on wallpaper change (no mix-blend-mode, no clip-path)
    const prevUrlRef = useRef<string | null>(activeWallpaperUrl);
    const [beamState, setBeamState] = useState<{ id: number; dir: 1 | -1 } | null>(null);
    const beamTimerRef = useRef<number | null>(null);

    useEffect(() => {
      if (activeWallpaperUrl === prevUrlRef.current) return;
      prevUrlRef.current = activeWallpaperUrl;

      if (!activeWallpaperUrl) return;
      if (beamTimerRef.current) window.clearTimeout(beamTimerRef.current);

      setBeamState((prev) => ({
        id: (prev?.id ?? 0) + 1,
        dir: switchDirection,
      }));
      beamTimerRef.current = window.setTimeout(() => {
        setBeamState(null);
      }, 300);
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
            {/* Persistent GPU Wallpaper Layer Pool: zero DOM destroy/recreate, native interruptible opacity + transform */}
            {poolUrls.map((url) => {
              const isActive = url === activeWallpaperUrl;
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
          <LiquidPrismCanvas
            preset={wallpaperPreset === 'custom' ? 'pure-prism' : wallpaperPreset}
            radarPulseKey={radarPulseKey}
          />
        )}

        {showGridOverlay && <div className="absolute inset-0 z-[5] daylight-grid-pattern" />}
      </div>
    );
  }
);

DaylightCanvas.displayName = 'DaylightCanvas';
