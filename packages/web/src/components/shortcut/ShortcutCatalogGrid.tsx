import React from 'react';
import { Check, Plus } from 'lucide-react';
import { formatShortHost } from '@ktab/shared';
import type { BrandIconDef } from '../../data/brandIcons';
import { BookmarkIcon } from '../BookmarkIcon';

interface Props {
  items: BrandIconDef[];
  query: string;
  addedSlugs: ReadonlySet<string>;
  onSwitchToCustomWithTitle: (title: string) => void;
  onCustomizePreset: (preset: BrandIconDef) => void;
  onQuickAddPreset: (preset: BrandIconDef) => void;
}

export const ShortcutCatalogGrid: React.FC<Props> = React.memo(
  ({
    items,
    query,
    addedSlugs,
    onSwitchToCustomWithTitle,
    onCustomizePreset,
    onQuickAddPreset,
  }) => {
    if (items.length === 0) {
      return (
        <div className="py-10 text-center space-y-2.5">
          <div className="text-xs text-[#786852]">未在预置库中找到「{query}」</div>
          <button
            type="button"
            onClick={() => onSwitchToCustomWithTitle(query.trim())}
            className="px-3.5 py-1.5 rounded-xl bg-white border border-[#D8C7A6] hover:bg-[#FAF6EC] text-xs font-semibold text-[#7A5B22] cursor-pointer"
          >
            转为自定义新增「{query.trim()}」→
          </button>
        </div>
      );
    }

    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 [contain:layout_style]">
        {items.map((preset) => {
          const isAdded = addedSlugs.has(preset.slug);
          return (
            <div
              key={preset.slug}
              className="group flex items-center justify-between gap-2.5 p-2.5 rounded-2xl bg-white/85 hover:bg-[#FFFDF9] border border-[#E7DEC9] hover:border-[#C2A46D] hover:-translate-y-0.5 transition-[transform,border-color,background-color] duration-150 [content-visibility:auto] [contain-intrinsic-size:58px]"
            >
              <button
                type="button"
                onClick={() => onCustomizePreset(preset)}
                title="点击自定义链接或配置多环境"
                className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
              >
                <div className="w-9 h-9 rounded-xl bg-[#FCFBF7] border border-[#EFE6D4] flex items-center justify-center shrink-0">
                  <BookmarkIcon
                    iconType="brand"
                    iconValue={preset.slug}
                    accentColor={preset.accent}
                    size="sm"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[#1E1B18] truncate group-hover:text-[#7A5B22] transition-colors">
                    {preset.name}
                  </div>
                  <div className="font-mono-tech text-[10px] text-[#8C7A5E] truncate">
                    {formatShortHost(preset.defaultUrl)}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onQuickAddPreset(preset)}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 transition-all cursor-pointer ${
                  isAdded
                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                    : 'bg-[#FAF6EC] hover:bg-[#171512] border border-[#DFD2B8] hover:border-[#171512] text-[#7A5B22] hover:text-[#F5E1A4]'
                }`}
              >
                {isAdded ? (
                  <>
                    <Check className="w-3 h-3" />
                    <span>已添加</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3 h-3" />
                    <span>添加</span>
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>
    );
  }
);

ShortcutCatalogGrid.displayName = 'ShortcutCatalogGrid';
