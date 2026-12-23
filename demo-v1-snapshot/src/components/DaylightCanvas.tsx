import React from 'react';
import type { AppearanceConfig } from '../types';
import { LiquidPrismCanvas } from './LiquidPrismCanvas';

interface Props {
  config: AppearanceConfig;
  radarPulseKey: number;
}

export const DaylightCanvas: React.FC<Props> = ({ config, radarPulseKey }) => {
  const { wallpaperPreset, customWallpaperUrl, showGridOverlay } = config;

  return (
    <div className="fixed inset-0 -z-10 overflow-hidden pointer-events-none select-none">
      {wallpaperPreset === 'custom' && customWallpaperUrl ? (
        <>
          <img
            src={customWallpaperUrl}
            alt=""
            className="w-full h-full object-cover scale-[1.02] transition-opacity duration-700"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-white/30 via-white/10 to-white/35" />
        </>
      ) : (
        <LiquidPrismCanvas
          preset={wallpaperPreset === 'custom' ? 'prism-glacier' : wallpaperPreset}
          radarPulseKey={radarPulseKey}
        />
      )}

      {/* Extra sculptural mountain horizon layer for sunlit-horizon preset */}
      {wallpaperPreset === 'sunlit-horizon' && (
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMax slice"
          className="absolute inset-0 w-full h-full"
        >
          <defs>
            <linearGradient id="mtn1" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#60A5FA" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#E0F2FE" stopOpacity="0.08" />
            </linearGradient>
            <linearGradient id="mtn2" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#818CF8" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#F8FAFC" stopOpacity="0.35" />
            </linearGradient>
            <linearGradient id="mtn3" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#F1F5F9" stopOpacity="0.88" />
            </linearGradient>
          </defs>
          <path
            d="M0 640 C 260 510, 440 600, 720 530 C 980 465, 1180 560, 1440 490 L 1440 900 L 0 900 Z"
            fill="url(#mtn1)"
          />
          <path
            d="M0 710 C 280 620, 560 700, 860 615 C 1100 550, 1270 630, 1440 590 L 1440 900 L 0 900 Z"
            fill="url(#mtn2)"
          />
          <path
            d="M0 780 C 320 715, 640 790, 960 725 C 1180 685, 1320 740, 1440 715 L 1440 900 L 0 900 Z"
            fill="url(#mtn3)"
          />
        </svg>
      )}

      {/* Subtle architectural prism grid + luminous vignette */}
      {showGridOverlay && <div className="absolute inset-0 daylight-grid-pattern" />}
    </div>
  );
};
