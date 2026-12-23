import React from 'react';

export interface SegmentedOption<T extends string | number | boolean> {
  value: T;
  label: string;
  activeClassName?: string;
}

interface Props<T extends string | number | boolean> {
  value: T;
  options: Array<SegmentedOption<T>>;
  onChange: (value: T) => void;
  mono?: boolean;
}

/**
 * Reusable precision segmented control for settings toggles and grid density selectors.
 */
export function SegmentedControl<T extends string | number | boolean>({
  value,
  options,
  onChange,
  mono = false,
}: Props<T>): React.ReactElement {
  return (
    <div className="inline-flex rounded-xl bg-slate-200/70 p-0.5 text-xs shrink-0">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${
              mono ? 'font-mono-tech' : ''
            } ${
              active
                ? opt.activeClassName || 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
