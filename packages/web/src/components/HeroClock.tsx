import React, { useEffect, useState } from 'react';
import type { WallpaperTone } from '../utils/wallpaperTone';

interface Props {
  showSeconds: boolean;
  wallpaperTone: WallpaperTone;
}

/**
 * Isolated monumental clock component: ticks every second without re-rendering App or the bookmark grid.
 * Zero idle infinite CSS animations & zero offscreen filter: drop-shadow layers (uses lightweight text-shadow).
 */
export const HeroClock: React.FC<Props> = React.memo(({ showSeconds, wallpaperTone }) => {
  const [clock, setClock] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const isDarkWp = wallpaperTone === 'dark';
  const hours = String(clock.getHours()).padStart(2, '0');
  const minutes = String(clock.getMinutes()).padStart(2, '0');
  const seconds = clock.getSeconds();

  return (
    <section className="w-full flex items-center justify-center mb-4 select-none">
      <div className="text-center">
        <div className="inline-flex items-baseline justify-center font-display font-extrabold text-[62px] sm:text-[74px] leading-none tabular-nums">
          <span className="prism-clock-text tracking-[-0.045em]">{hours}</span>
          <span
            className={`mx-0.5 ${
              isDarkWp
                ? 'text-[#D5BC8B] [text-shadow:0_2px_12px_rgba(0,0,0,0.65)]'
                : 'text-[#B5975F] [text-shadow:0_1px_0_rgba(255,255,255,0.95)]'
            }`}
          >
            :
          </span>
          <span className="prism-clock-text tracking-[-0.045em]">{minutes}</span>
          {showSeconds && (
            <span
              className={`ml-2.5 font-mono-tech text-[15px] font-bold tracking-[0.06em] tabular-nums self-end mb-2 transition-colors ${
                isDarkWp
                  ? 'text-[#E8D5B0] [text-shadow:0_1px_8px_rgba(0,0,0,0.7)]'
                  : 'text-[#7C643C] [text-shadow:0_1px_0_rgba(255,255,255,0.95)]'
              }`}
            >
              {String(seconds).padStart(2, '0')}
            </span>
          )}
        </div>
        {showSeconds && (
          <div
            className={`w-36 h-[2px] mx-auto mt-2 rounded-full overflow-hidden ${
              isDarkWp ? 'bg-[#DFCFAF]/20' : 'bg-[#B89A62]/20'
            }`}
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#D9C7A3] via-[#B89A62] to-[#8E7347] transition-all duration-700"
              style={{ width: `${Math.max(4, (seconds / 59) * 100)}%` }}
            />
          </div>
        )}
      </div>
    </section>
  );
});

HeroClock.displayName = 'HeroClock';
