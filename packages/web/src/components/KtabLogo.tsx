import React from 'react';

interface Props {
  size?: 'sm' | 'lg';
}

/**
 * Bespoke pearl ivory porcelain & 18K champagne gold-foil "K + Diagonal Tab Shards" brand mark for ktab.
 */
export const KtabLogo: React.FC<Props> = ({ size = 'sm' }) => {
  const dim = size === 'lg' ? 'w-12 h-12 rounded-2xl' : 'w-7 h-7 rounded-[9px]';
  const svgDim = size === 'lg' ? 'w-7 h-7' : 'w-4 h-4';
  const gradId = size === 'lg' ? 'ktab-gold-lg' : 'ktab-gold-sm';

  return (
    <div
      className={`${dim} relative bg-gradient-to-br from-[#FFFFFF] via-[#FFFEFC] to-[#F8F3E8] flex items-center justify-center shrink-0 shadow-[0_4px_12px_-4px_rgba(142,115,71,0.2),0_1px_3px_rgba(112,90,52,0.08),inset_0_1px_0_rgba(255,255,255,1)] ring-1 ring-[#C9B082]/60 overflow-hidden`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${svgDim} relative z-10`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="11" y1="10" x2="21" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#DFCFAF" />
            <stop offset="52%" stopColor="#B89A62" />
            <stop offset="100%" stopColor="#8E7347" />
          </linearGradient>
        </defs>
        {/* Left vertical precision tab rail */}
        <rect x="4" y="3.5" width="4.2" height="17" rx="1.4" fill="#221F1C" />
        {/* Upper diagonal folded tab blade */}
        <path
          d="M10.2 11.4L17.2 3.8C17.6 3.35 18.2 3.3 18.7 3.65L20.1 4.65C20.6 5.0 20.65 5.7 20.2 6.18L13.7 13.1L10.2 11.4Z"
          fill="#4A4237"
        />
        {/* Lower brushed champagne-bronze foil precision shard */}
        <path
          d="M11.6 12.1L15.1 10.6L20.3 18.2C20.65 18.75 20.48 19.5 19.9 19.82L18.1 20.75C17.55 21.05 16.86 20.85 16.52 20.32L11.6 12.1Z"
          fill={`url(#${gradId})`}
        />
      </svg>
    </div>
  );
};
