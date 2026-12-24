import React from 'react';
import { getBrandIconBySlug } from '../data/brandIcons';
import type { IconType } from '../types';

interface Props {
  iconType: IconType;
  iconValue: string;
  accentColor: string;
  size?: 'sm' | 'md' | 'tile' | 'lg';
}

export const BookmarkIcon: React.FC<Props> = React.memo(
  ({ iconType, iconValue, accentColor, size = 'md' }) => {
    const sizeClass =
      size === 'sm'
        ? 'w-6 h-6 text-[11px]'
        : size === 'tile'
        ? 'w-[34px] h-[34px] text-[13px]'
        : size === 'lg'
        ? 'w-10 h-10 text-base'
        : 'w-7 h-7 text-xs';

    // Pure original uploaded/pasted favicon/logo — no artificial background or recoloring
    if (iconType === 'uploaded' && iconValue) {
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

    // Fallback only when a website truly has no favicon at all
    const label = (iconValue || 'KT').slice(0, 2);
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
