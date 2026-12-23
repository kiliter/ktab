import React from 'react';

interface Props {
  size?: 'sm' | 'lg';
}

/**
 * Light-mode architectural geometric "K + Diagonal Tab Shards" brand mark for ktab.
 * Luminous crystal-white housing + precision slate vertical rail & folded tab + kinetic amber shard.
 */
export const KtabLogo: React.FC<Props> = ({ size = 'sm' }) => {
  const dim = size === 'lg' ? 'w-12 h-12 rounded-2xl' : 'w-7 h-7 rounded-[9px]';
  const svgDim = size === 'lg' ? 'w-7 h-7' : 'w-4 h-4';
  const gradId = size === 'lg' ? 'ktab-amber-lg' : 'ktab-amber-sm';

  return (
    <div
      className={`${dim} relative bg-gradient-to-br from-white via-[#FFFDF8] to-[#FFEDD5]/75 flex items-center justify-center shrink-0 shadow-[0_6px_16px_-4px_rgba(245,158,11,0.22),0_2px_6px_-2px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,1)] ring-1 ring-slate-900/10 overflow-hidden`}
    >
      {/* Crisp top-left optical crystal sheen */}
      <span
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(135deg, rgba(255,255,255,0.9) 0%, rgba(255,255,255,0) 52%, rgba(251,191,36,0.16) 100%)',
        }}
      />
      <svg
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${svgDim} relative z-10`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="11" y1="10" x2="21" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#EA580C" />
          </linearGradient>
        </defs>
        {/* Left vertical precision tab rail */}
        <rect x="4" y="3.5" width="4.2" height="17" rx="1.4" fill="#0F172A" />
        {/* Upper diagonal folded tab blade */}
        <path
          d="M10.2 11.4L17.2 3.8C17.6 3.35 18.2 3.3 18.7 3.65L20.1 4.65C20.6 5.0 20.65 5.7 20.2 6.18L13.7 13.1L10.2 11.4Z"
          fill="#334155"
        />
        {/* Lower kinetic amber precision shard */}
        <path
          d="M11.6 12.1L15.1 10.6L20.3 18.2C20.65 18.75 20.48 19.5 19.9 19.82L18.1 20.75C17.55 21.05 16.86 20.85 16.52 20.32L11.6 12.1Z"
          fill={`url(#${gradId})`}
        />
      </svg>
    </div>
  );
};
