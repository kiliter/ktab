import React, { useState } from 'react';
import { deriveFallbackLetters } from '@ktab/shared';
import { getBrandIconBySlug } from '../data/brandIcons';
import type { IconType } from '../types';

interface Props {
  iconType: IconType;
  iconValue: string;
  accentColor: string;
  size?: 'sm' | 'md' | 'tile' | 'lg';
}

function resolveBrokenFallbackLabel(iconType: IconType, iconValue: string): string {
  const trimmed = (iconValue || '').trim();
  if (!trimmed) return 'KT';
  if (iconType === 'letter') {
    return Array.from(trimmed).slice(0, 2).join('') || 'KT';
  }
  if (iconType === 'brand') {
    return deriveFallbackLetters(trimmed, '');
  }
  if (/^https?:\/\//i.test(trimmed) && !trimmed.includes('/api/files/')) {
    return deriveFallbackLetters('', trimmed);
  }
  return 'KT';
}

export const BookmarkIcon: React.FC<Props> = React.memo(
  ({ iconType, iconValue, accentColor, size = 'md' }) => {
    // Track the exact iconValue that failed to load; automatically resets on the exact render frame iconValue changes
    const [failedSrc, setFailedSrc] = useState<string | null>(null);
    const isUploadedBroken = failedSrc !== null && failedSrc === iconValue;

    const sizeClass =
      size === 'sm'
        ? 'w-6 h-6 text-[11px]'
        : size === 'tile'
        ? 'w-[34px] h-[34px] text-[13px]'
        : size === 'lg'
        ? 'w-10 h-10 text-base'
        : 'w-7 h-7 text-xs';

    // Pure original uploaded/pasted favicon/logo — falls back cleanly to L4 letter badge on load error
    if (iconType === 'uploaded' && iconValue && !isUploadedBroken) {
      return (
        <div
          className={`${sizeClass} relative flex items-center justify-center shrink-0 select-none`}
        >
          <img
            src={iconValue}
            alt=""
            loading="lazy"
            decoding="async"
            className="w-full h-full object-contain rounded-lg"
            draggable={false}
            onError={() => setFailedSrc(iconValue)}
          />
        </div>
      );
    }

    // Pure original untouched official brand icon (O(1) Map lookup, zero animation overhead)
    if (iconType === 'brand') {
      const def = getBrandIconBySlug(iconValue);
      if (def) {
        return (
          <div
            className={`${sizeClass} relative flex items-center justify-center shrink-0 select-none`}
          >
            <img
              src={def.src}
              alt={def.name}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-contain"
              draggable={false}
            />
          </div>
        );
      }
    }

    // Fallback when a website has no favicon or uploaded image failed to decode/load
    const label = resolveBrokenFallbackLabel(iconType, iconValue);
    return (
      <div
        className={`${sizeClass} rounded-xl relative flex items-center justify-center shrink-0 font-display font-bold tracking-tight text-white select-none shadow-sm`}
        style={{ backgroundColor: accentColor }}
      >
        <span>{label}</span>
      </div>
    );
  }
);

BookmarkIcon.displayName = 'BookmarkIcon';
