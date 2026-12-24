import React from 'react';
import {
  ClipboardPaste,
  Layers,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { PROJECT_ENV_TONES, formatShortHost } from '@ktab/shared';
import {
  BRAND_ICONS,
  BRAND_ICON_CATEGORIES,
  type BrandIconCategory,
  type BrandIconDef,
} from '../../data/brandIcons';
import { ENV_TONE_STYLES } from '../../data/seedData';
import type { GroupItem, IconType, ProjectEnvItem } from '../../types';
import { BookmarkIcon } from '../BookmarkIcon';

interface Props {
  title: string;
  onChangeTitle: (v: string) => void;
  groupId: string;
  onChangeGroupId: (v: string) => void;
  groups: GroupItem[];
  url: string;
  onChangeUrl: (v: string) => void;
  multiEnvEnabled: boolean;
  onChangeMultiEnvEnabled: (v: boolean) => void;
  environments: ProjectEnvItem[];
  onChangeEnvironments: React.Dispatch<React.SetStateAction<ProjectEnvItem[]>>;
  onAddEnvRow: () => void;
  detecting: boolean;
  onRunWaterfallDetect: () => void;
  waterfallStep: string | null;
  pasteNotice: boolean;
  onFileUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  iconQuery: string;
  onChangeIconQuery: (v: string) => void;
  iconCategory: 'all' | BrandIconCategory;
  onChangeIconCategory: (v: 'all' | BrandIconCategory) => void;
  filteredPickerIcons: BrandIconDef[];
  iconType: IconType;
  iconValue: string;
  onSelectBrandIcon: (brand: BrandIconDef) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const ShortcutCustomForm: React.FC<Props> = ({
  title,
  onChangeTitle,
  groupId,
  onChangeGroupId,
  groups,
  url,
  onChangeUrl,
  multiEnvEnabled,
  onChangeMultiEnvEnabled,
  environments,
  onChangeEnvironments,
  onAddEnvRow,
  detecting,
  onRunWaterfallDetect,
  waterfallStep,
  pasteNotice,
  onFileUpload,
  iconQuery,
  onChangeIconQuery,
  iconCategory,
  onChangeIconCategory,
  filteredPickerIcons,
  iconType,
  iconValue,
  onSelectBrandIcon,
  onSubmit,
}) => {
  return (
    <form id="ktab-shortcut-form" onSubmit={onSubmit} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            名称
          </label>
          <input
            required
            value={title}
            onChange={(e) => onChangeTitle(e.target.value)}
            placeholder="例如：无纸化业务平台 / 群晖 NAS"
            className="w-full px-3.5 py-2 rounded-xl bg-white border border-slate-200/90 text-sm text-slate-900 focus:border-[#B89A62] focus:ring-2 focus:ring-[#B89A62]/15 outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            所属分组
          </label>
          <select
            value={groupId}
            onChange={(e) => onChangeGroupId(e.target.value)}
            className="w-full px-3.5 py-2 rounded-xl bg-white border border-slate-200/90 text-sm text-slate-900 focus:border-[#B89A62] outline-none"
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Primary URL + Multi-Env Switch */}
      <div className="p-3.5 rounded-2xl bg-slate-50/85 border border-slate-200/70 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-sky-600" />
            <span className="text-xs font-semibold text-slate-800">地址与多环境配置</span>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={multiEnvEnabled}
              onChange={(e) => onChangeMultiEnvEnabled(e.target.checked)}
              className="w-3.5 h-3.5 accent-sky-600 rounded cursor-pointer"
            />
            启用同项目多环境（悬停展开）
          </label>
        </div>

        <div className="flex gap-2">
          <input
            value={url}
            onChange={(e) => onChangeUrl(e.target.value)}
            placeholder="点击卡片默认打开的主地址，如 https://npl.corp.example.com"
            className="flex-1 px-3 py-2 rounded-xl bg-white border border-slate-200/90 text-xs font-mono-tech text-slate-800 focus:border-[#B89A62] outline-none"
          />
          <button
            type="button"
            disabled={detecting}
            onClick={onRunWaterfallDetect}
            className="px-3 py-2 rounded-xl bg-sky-500/12 hover:bg-sky-500/20 disabled:opacity-55 text-sky-700 text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Wand2 className={`w-3.5 h-3.5 ${detecting ? 'animate-spin' : ''}`} />
            {detecting ? '解析中...' : '匹配原版图标'}
          </button>
        </div>

        {multiEnvEnabled && (
          <div className="space-y-2 pt-1">
            {environments.map((env, idx) => {
              const tone = ENV_TONE_STYLES[env.tone];
              return (
                <div
                  key={env.id}
                  className="flex items-center gap-2 p-2 rounded-xl bg-white border border-slate-200/80"
                >
                  <button
                    type="button"
                    onClick={() => {
                      const nextTone =
                        PROJECT_ENV_TONES[
                          (PROJECT_ENV_TONES.indexOf(env.tone) + 1) % PROJECT_ENV_TONES.length
                        ]!;
                      onChangeEnvironments((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, tone: nextTone } : p))
                      );
                    }}
                    title="点击切换颜色"
                    className="w-4 h-4 rounded-full shrink-0 ring-2 ring-white shadow-xs cursor-pointer"
                    style={{ backgroundColor: tone.dot }}
                  />
                  <input
                    value={env.label}
                    onChange={(e) =>
                      onChangeEnvironments((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, label: e.target.value } : p))
                      )
                    }
                    placeholder="环境名"
                    className="w-20 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 outline-none"
                  />
                  <input
                    value={env.url}
                    onChange={(e) =>
                      onChangeEnvironments((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, url: e.target.value } : p))
                      )
                    }
                    placeholder="https://... 或 http://10.20..."
                    className="flex-1 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-mono-tech text-slate-700 outline-none"
                  />
                  <input
                    value={env.note ?? ''}
                    onChange={(e) =>
                      onChangeEnvironments((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, note: e.target.value } : p))
                      )
                    }
                    placeholder="备注"
                    className="w-16 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 outline-none hidden sm:block"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onChangeEnvironments((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={onAddEnvRow}
              className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:text-sky-700 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              新增环境 / 内外网通道
            </button>
          </div>
        )}

        {waterfallStep && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-sky-50 border border-sky-200/70 text-xs text-sky-800">
            <Sparkles className="w-3.5 h-3.5 text-sky-500 shrink-0" />
            <span>{waterfallStep}</span>
          </div>
        )}
      </div>

      {/* Categorized + Searchable Official Brand Icons Picker + Ctrl+V Paste */}
      <div className="p-3.5 rounded-2xl bg-slate-50/85 border border-slate-200/70 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-800">
            纯原版图标库（{BRAND_ICONS.length}）/ 粘贴原站图标
          </span>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] text-slate-600">
              <ClipboardPaste className="w-3 h-3 text-sky-600" />
              {pasteNotice ? '已压缩 WebP 粘贴！' : '支持 Ctrl+V 贴图'}
            </span>
            <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-sky-300 text-xs font-medium text-slate-700 cursor-pointer">
              <Upload className="w-3 h-3" />
              上传原图
              <input
                type="file"
                accept="image/*"
                onChange={onFileUpload}
                className="hidden"
              />
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[160px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={iconQuery}
              onChange={(e) => onChangeIconQuery(e.target.value)}
              placeholder="搜索图标..."
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs outline-none focus:border-[#B89A62]"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {BRAND_ICON_CATEGORIES.map((cat) => {
              const active = iconCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onChangeIconCategory(cat.id)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#171512] text-[#F5E1A4]'
                      : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200/80'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-6 sm:grid-cols-10 gap-1.5 max-h-44 overflow-y-auto ktab-scroll p-1 [contain:layout_style]">
          {filteredPickerIcons.map((b) => {
            const selected = iconType === 'brand' && iconValue === b.slug;
            return (
              <button
                key={b.slug}
                type="button"
                onClick={() => onSelectBrandIcon(b)}
                title={`${b.name} (${formatShortHost(b.defaultUrl)})`}
                className={`group p-2 rounded-xl flex items-center justify-center border transition-colors duration-150 cursor-pointer [content-visibility:auto] [contain-intrinsic-size:44px] ${
                  selected
                    ? 'border-[#B89A62] ring-2 ring-[#C9AE7C]/60 bg-[#FFFDF9] shadow-[0_6px_14px_-6px_rgba(142,115,71,0.34)]'
                    : 'border-transparent bg-white/75 hover:bg-[#FFFDF9] hover:border-[#C9AE7C] hover:ring-1 hover:ring-[#DFC695]/65 hover:-translate-y-0.5 hover:shadow-[0_8px_16px_-8px_rgba(142,115,71,0.3)]'
                }`}
              >
                <BookmarkIcon
                  iconType="brand"
                  iconValue={b.slug}
                  accentColor={b.accent}
                  size="sm"
                />
              </button>
            );
          })}
        </div>
      </div>
    </form>
  );
};
