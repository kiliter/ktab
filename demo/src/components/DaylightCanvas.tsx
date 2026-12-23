import React, { useEffect, useRef, useState } from 'react';
import type { AppearanceConfig } from '../types';
import { LiquidPrismCanvas } from './LiquidPrismCanvas';

interface Props {
  config: AppearanceConfig;
  activeWallpaperUrl: string | null;
  radarPulseKey: number;
  /** +1 = switching right (wipe right→left), -1 = switching left (wipe left→right) */
  switchDirection?: 1 | -1;
}

export const DaylightCanvas: React.FC<Props> = ({
  config,
  activeWallpaperUrl,
  radarPulseKey,
  switchDirection = 1,
}) => {
  const { wallpaperPreset, wallpaperBlur, wallpaperScrim, showGridOverlay } = config;

  const [displayedUrl, setDisplayedUrl] = useState<string | null>(activeWallpaperUrl);
  const [prevUrl, setPrevUrl] = useState<string | null>(null);
  const [transitionId, setTransitionId] = useState(0);
  const [warpDir, setWarpDir] = useState<1 | -1>(switchDirection);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (activeWallpaperUrl === displayedUrl) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);

    let cancelled = false;
    const commitTransition = () => {
      if (cancelled) return;
      setPrevUrl(displayedUrl);
      setDisplayedUrl(activeWallpaperUrl);
      setWarpDir(switchDirection);
      setTransitionId((n) => n + 1);
      timerRef.current = window.setTimeout(() => {
        setPrevUrl(null);
      }, 560);
    };

    // Wait for off-main-thread decode before triggering GPU wipe so zero frames drop
    if (activeWallpaperUrl) {
      const pre = new Image();
      pre.src = activeWallpaperUrl;
      if (typeof pre.decode === 'function') {
        pre.decode().then(commitTransition).catch(commitTransition);
      } else {
        commitTransition();
      }
    } else {
      commitTransition();
    }

    return () => {
      cancelled = true;
    };
  }, [activeWallpaperUrl, displayedUrl, switchDirection]);

  const showImage = Boolean(displayedUrl);
  const isWarping = Boolean(prevUrl && transitionId > 0);
  const blurFilter = wallpaperBlur > 0 ? `blur(${wallpaperBlur}px)` : undefined;

  return (
    <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none bg-[#eef4fb]">
      {showImage ? (
        <>
          {/* Outgoing Wallpaper (GPU-receding depth layer) */}
          {prevUrl && (
            <img
              src={prevUrl}
              alt=""
              decoding="async"
              style={{ filter: blurFilter }}
              className={`absolute inset-0 w-full h-full object-cover ${
                warpDir === 1 ? 'wp-exit-left' : 'wp-exit-right'
              }`}
            />
          )}

          {/* Active Tab Wallpaper (GPU Diagonal Optical Wipe + Subtle Depth Settle) */}
          <img
            key={`${displayedUrl}-${transitionId}`}
            src={displayedUrl!}
            alt=""
            decoding="async"
            style={{ filter: blurFilter }}
            className={`absolute inset-0 w-full h-full object-cover ${
              isWarping
                ? warpDir === 1
                  ? 'wp-wipe-from-right'
                  : 'wp-wipe-from-left'
                : 'scale-[1.01]'
            }`}
          />

          {/* Kinetic Electric-Amber + White Laser Seam riding across the diagonal cut */}
          {isWarping && (
            <div
              key={`beam-${transitionId}`}
              aria-hidden="true"
              className={`absolute inset-y-[-10%] w-[26vw] max-w-[340px] pointer-events-none ${
                warpDir === 1 ? 'wp-laser-from-right' : 'wp-laser-from-left'
              }`}
            />
          )}

          {/* Subtle readability veil */}
          <div
            className="absolute inset-0 transition-opacity duration-300"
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

      {showGridOverlay && <div className="absolute inset-0 daylight-grid-pattern" />}
    </div>
  );
};
