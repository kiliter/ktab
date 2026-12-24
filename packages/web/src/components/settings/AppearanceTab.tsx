import React from 'react';
import { Check, ImagePlus, RotateCcw, Trash2, Upload } from 'lucide-react';
import { DEFAULT_APPEARANCE } from '../../data/seedData';
import type {
  AppearanceConfig,
  GroupItem,
  WallpaperGalleryItem,
  WallpaperPresetId,
} from '../../types';
import type { ConfirmDialogState } from '../ConfirmDialog';

interface Props {
  config: AppearanceConfig;
  groups: GroupItem[];
  activeGroupId: string;
  wallpaperGallery: WallpaperGalleryItem[];
  onChangeConfig: (next: AppearanceConfig) => void;
  onSetGroupWallpaper: (groupId: string, url: string | undefined) => void;
  onUploadWallpaper: (file: File, targetGroupId: string | 'global') => void;
  onDeleteGalleryWallpaper: (id: string) => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
}

const PRESETS: Array<{
  id: Exclude<WallpaperPresetId, 'custom'>;
  name: string;
  preview: string;
}> = [
  {
    id: 'pure-prism',
    name: '纯白光学棱镜',
    preview:
      'linear-gradient(125deg, #ffffff 0%, #f8fbff 42%, #dbeafe 52%, #f5d0fe 58%, #ffffff 100%)',
  },
  {
    id: 'clear-sky',
    name: '晴空蔚蓝空气',
    preview: 'linear-gradient(180deg, #bae6fd 0%, #e0f2fe 45%, #ffffff 100%)',
  },
  {
    id: 'titanium-silver',
    name: '航空钛银工业',
    preview: 'linear-gradient(135deg, #e2e8f0 0%, #f8fafc 55%, #ffffff 100%)',
  },
  {
    id: 'arctic-jade',
    name: '冰泉青玉',
    preview:
      'radial-gradient(circle at 80% 20%, #5eead4 0%, transparent 60%), linear-gradient(180deg, #ecfefb 0%, #ffffff 100%)',
  },
  {
    id: 'prism-glacier',
    name: '量子冰川 (v1 记忆版)',
    preview:
      'radial-gradient(circle at 20% 20%, #38bdf8 0%, transparent 55%), radial-gradient(circle at 85% 30%, #818cf8 0%, transparent 55%), #ecf2fc',
  },
];

export const AppearanceTab: React.FC<Props> = ({
  config,
  groups,
  activeGroupId,
  wallpaperGallery,
  onChangeConfig,
  onSetGroupWallpaper,
  onUploadWallpaper,
  onDeleteGalleryWallpaper,
  onRequestConfirm,
}) => {
  const handleUploadGlobal = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onUploadWallpaper(file, 'global');
    e.target.value = '';
  };

  const handleUploadGroup = (groupId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onUploadWallpaper(file, groupId);
    e.target.value = '';
  };

  const activeGroup = groups.find((g) => g.id === activeGroupId);

  return (
    <>
      {/* 1. Uploaded Wallpaper Gallery */}
      <div className="p-4 rounded-2xl bg-[#FFFDF9]/90 border border-[#C89E42]/28 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-[#1C1917]">
              我的壁纸库（支持自定义上传）
            </span>
            <div className="text-[11px] text-[#786852]">
              点图片快速设为当前分组「{activeGroup?.name}」背景，或设为全局默认
            </div>
          </div>
          <label className="px-3 py-1.5 rounded-xl codex-fast-btn text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0">
            <ImagePlus className="w-3.5 h-3.5" />
            上传新壁纸
            <input
              type="file"
              accept="image/*"
              onChange={handleUploadGlobal}
              className="hidden"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {wallpaperGallery.map((wp) => {
            const isCurrentTabWp = activeGroup?.wallpaperUrl === wp.url;
            const isGlobalWp =
              config.wallpaperPreset === 'custom' &&
              config.customWallpaperUrl === wp.url;
            return (
              <div
                key={wp.id}
                className={`group relative rounded-2xl overflow-hidden border transition-all bg-[#FFFDF9] ${
                  isCurrentTabWp
                    ? 'border-[#D4AF37] ring-2 ring-[#D4AF37]/30 shadow-sm'
                    : 'border-[#C89E42]/28 hover:border-[#D4AF37]/70'
                }`}
              >
                <div className="h-20 w-full relative overflow-hidden bg-[#F5ECDB]">
                  <img
                    src={wp.url}
                    alt={wp.name}
                    className="w-full h-full object-cover"
                  />
                  {isCurrentTabWp && (
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-[#171512]/90 text-[#F5E1A4] ring-1 ring-[#D4AF37]/50 text-[9.5px] font-semibold">
                      当前分组
                    </span>
                  )}
                  {wallpaperGallery.length > 1 && !wp.url.startsWith('/wallpapers/') && (
                    <button
                      type="button"
                      onClick={() =>
                        onRequestConfirm({
                          title: `删除壁纸「${wp.name}」？`,
                          description: '删除后该图片将从本地与云端壁纸库移除，使用此壁纸的分组将自动回退。',
                          confirmText: '确认删除',
                          onConfirm: () => onDeleteGalleryWallpaper(wp.id),
                        })
                      }
                      title="删除此壁纸"
                      className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-slate-900/65 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <div className="p-2 flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold text-slate-800 truncate">
                    {wp.name}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSetGroupWallpaper(activeGroupId, wp.url)}
                      className="px-1.5 py-0.5 rounded-md bg-[#F5ECDB] hover:bg-[#EFE2C9] text-[#7A5B22] text-[10px] font-semibold cursor-pointer"
                    >
                      用于此分组
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeConfig({
                          ...config,
                          wallpaperPreset: 'custom',
                          customWallpaperUrl: wp.url,
                        })
                      }
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer ${
                        isGlobalWp
                          ? 'bg-[#171512] text-[#F5E1A4]'
                          : 'bg-[#F5ECDB]/70 hover:bg-[#EFE2C9] text-[#5C4E3A]'
                      }`}
                    >
                      全局
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Per-Group Individual Wallpaper Assignment */}
      <div className="p-4 rounded-2xl bg-slate-50/85 border border-slate-200/70 space-y-2.5">
        <div className="text-xs font-bold text-slate-900">
          不同分组独立背景图
        </div>
        <div className="space-y-2">
          {groups.map((g) => {
            const effectiveUrl = g.wallpaperUrl || config.customWallpaperUrl;
            return (
              <div
                key={g.id}
                className="flex flex-wrap items-center justify-between gap-2.5 p-2 rounded-xl bg-white border border-slate-200/80"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-14 h-9 rounded-lg overflow-hidden bg-slate-100 border border-slate-200/70 shrink-0">
                    {effectiveUrl ? (
                      <img
                        src={effectiveUrl}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-sky-100 to-indigo-100" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: g.accent }}
                      />
                      <span className="text-xs font-semibold text-slate-900">
                        {g.name}
                      </span>
                      {g.id === activeGroupId && (
                        <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-sky-50 text-sky-700 font-semibold">
                          当前
                        </span>
                      )}
                    </div>
                    <div className="text-[10.5px] text-slate-400">
                      {g.wallpaperUrl ? '已配置专属背景图' : '跟随全局默认背景'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <select
                    value={g.wallpaperUrl || ''}
                    onChange={(e) =>
                      onSetGroupWallpaper(
                        g.id,
                        e.target.value ? e.target.value : undefined
                      )
                    }
                    className="px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700 outline-none"
                  >
                    <option value="">跟随全局默认</option>
                    {wallpaperGallery.map((wp) => (
                      <option key={wp.id} value={wp.url}>
                        {wp.name}
                      </option>
                    ))}
                  </select>

                  <label className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer">
                    <Upload className="w-3 h-3" />
                    上传
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleUploadGroup(g.id, e)}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Pure Procedural Light Presets Fallback */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-bold text-slate-800">
            纯色/光影预设（不使用图片时）
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {PRESETS.map((p) => {
            const active =
              config.wallpaperPreset === p.id && !config.customWallpaperUrl;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() =>
                  onChangeConfig({
                    ...config,
                    wallpaperPreset: p.id,
                    customWallpaperUrl: null,
                  })
                }
                className={`flex items-center gap-2.5 p-2 rounded-xl border transition-all text-left cursor-pointer ${
                  active
                    ? 'bg-white border-sky-400 shadow-sm'
                    : 'bg-slate-50/80 border-slate-200/70 hover:bg-white'
                }`}
              >
                <div
                  className="w-8 h-7 rounded-lg shrink-0 ring-1 ring-slate-900/5"
                  style={{ background: p.preview }}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-semibold text-slate-900 truncate">
                    {p.name}
                  </div>
                </div>
                {active && <Check className="w-3.5 h-3.5 text-sky-600 shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Wallpaper & 18K Gold-Foil Material Sliders (AppearanceConfig schema keys unchanged) */}
      <div className="p-4 rounded-2xl bg-[#FFFDF9]/90 border border-[#C89E42]/28 space-y-3.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[#1C1917]">
            壁纸景深与 18K 烫金流光微调
          </span>
          <button
            type="button"
            onClick={() =>
              onChangeConfig({
                ...config,
                wallpaperBlur: DEFAULT_APPEARANCE.wallpaperBlur,
                wallpaperScrim: DEFAULT_APPEARANCE.wallpaperScrim,
                glassBlur: DEFAULT_APPEARANCE.glassBlur,
                glassOpacity: DEFAULT_APPEARANCE.glassOpacity,
                haloIntensity: DEFAULT_APPEARANCE.haloIntensity,
              })
            }
            className="text-[11px] font-semibold text-[#786852] hover:text-[#9A7226] inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            恢复默认
          </button>
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-[#5C4E3A]">背景图柔焦景深</span>
            <span className="font-mono-tech text-[#1C1917]">{config.wallpaperBlur}px</span>
          </div>
          <input
            type="range"
            min={0}
            max={12}
            value={config.wallpaperBlur}
            onChange={(e) =>
              onChangeConfig({ ...config, wallpaperBlur: Number(e.target.value) })
            }
            className="w-full accent-[#B68D34] cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-[#5C4E3A]">背景柔光提亮遮罩（保证文字清晰）</span>
            <span className="font-mono-tech text-[#1C1917]">
              {Math.round(config.wallpaperScrim * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={45}
            value={Math.round(config.wallpaperScrim * 100)}
            onChange={(e) =>
              onChangeConfig({
                ...config,
                wallpaperScrim: Number(e.target.value) / 100,
              })
            }
            className="w-full accent-[#B68D34] cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-[#5C4E3A]">卡面珠光柔度系数（兼容配置）</span>
            <span className="font-mono-tech text-[#1C1917]">{config.glassBlur}px</span>
          </div>
          <input
            type="range"
            min={0}
            max={24}
            value={config.glassBlur}
            onChange={(e) =>
              onChangeConfig({ ...config, glassBlur: Number(e.target.value) })
            }
            className="w-full accent-[#B68D34] cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-[#5C4E3A]">珠光素笺温润浓度</span>
            <span className="font-mono-tech text-[#1C1917]">
              {Math.round(config.glassOpacity * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={4}
            max={70}
            value={Math.round(config.glassOpacity * 100)}
            onChange={(e) =>
              onChangeConfig({
                ...config,
                glassOpacity: Number(e.target.value) / 100,
              })
            }
            className="w-full accent-[#B68D34] cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-[#5C4E3A]">18K 烫金丝缎折光强度</span>
            <span className="font-mono-tech text-[#1C1917]">
              {Math.round(config.haloIntensity * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={55}
            value={Math.round(config.haloIntensity * 100)}
            onChange={(e) =>
              onChangeConfig({
                ...config,
                haloIntensity: Number(e.target.value) / 100,
              })
            }
            className="w-full accent-[#B68D34] cursor-pointer"
          />
        </div>
      </div>
    </>
  );
};
