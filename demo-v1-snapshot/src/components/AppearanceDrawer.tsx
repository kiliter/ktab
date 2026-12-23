import React from 'react';
import { Check, ImagePlus, RotateCcw, Sparkles, X } from 'lucide-react';
import { DEFAULT_APPEARANCE } from '../data/seedData';
import type { AppearanceConfig, WallpaperPresetId } from '../types';

interface Props {
  open: boolean;
  config: AppearanceConfig;
  onChange: (next: AppearanceConfig) => void;
  onClose: () => void;
}

const PRESETS: Array<{
  id: Exclude<WallpaperPresetId, 'custom'>;
  name: string;
  desc: string;
  preview: string;
}> = [
  {
    id: 'prism-glacier',
    name: '量子全息棱镜',
    desc: '铂金冰蓝 + 3D 透视网格与电光青光束',
    preview:
      'radial-gradient(circle at 20% 20%, #38bdf8 0%, transparent 55%), radial-gradient(circle at 85% 30%, #818cf8 0%, transparent 55%), #ecf2fc',
  },
  {
    id: 'morning-peach',
    name: '晨曦钛白光流',
    desc: '暖阳钛金 + 紫红全息能量脉冲',
    preview:
      'radial-gradient(circle at 20% 20%, #fb923c 0%, transparent 55%), radial-gradient(circle at 85% 35%, #c084fc 0%, transparent 55%), #fff3eb',
  },
  {
    id: 'clear-mint',
    name: '极光青瓷矩阵',
    desc: '清新水玉 + 青蓝 3D 空间光网',
    preview:
      'radial-gradient(circle at 20% 25%, #2dd4bf 0%, transparent 55%), radial-gradient(circle at 80% 35%, #38bdf8 0%, transparent 55%), #e6fbf6',
  },
  {
    id: 'sunlit-horizon',
    name: '晴空地平线',
    desc: '层叠矢量日光山海 + 蓝金光学扫描',
    preview: 'linear-gradient(180deg, #dbeafe 0%, #eff6ff 55%, #fff5eb 100%)',
  },
  {
    id: 'pure-porcelain',
    name: '极简铂金实验室',
    desc: '博朗/苹果工业银白 + 精密线框投影',
    preview: 'linear-gradient(135deg, #ffffff 0%, #e8eef7 100%)',
  },
];

export const AppearanceDrawer: React.FC<Props> = ({
  open,
  config,
  onChange,
  onClose,
}) => {
  if (!open) return null;

  const handleUploadWallpaper = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    onChange({
      ...config,
      wallpaperPreset: 'custom',
      customWallpaperUrl: url,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/10 backdrop-blur-[2px] flex justify-end"
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[360px] h-full glass-popover border-l border-white p-5 overflow-y-auto flex flex-col justify-between"
      >
        <div className="space-y-6">
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-200/70">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-sky-600" />
              <h2 className="font-display font-bold text-base text-slate-900">
                亮色光学外观工坊
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full hover:bg-slate-200/60 flex items-center justify-center text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Daylight Presets */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-semibold text-slate-800">
                亮色氛围壁纸
              </span>
              <label className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:text-sky-700 cursor-pointer">
                <ImagePlus className="w-3.5 h-3.5" />
                上传自定义图
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUploadWallpaper}
                  className="hidden"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {PRESETS.map((p) => {
                const active = config.wallpaperPreset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onChange({ ...config, wallpaperPreset: p.id })}
                    className={`flex items-center gap-3 p-2 rounded-2xl border transition-all text-left cursor-pointer ${
                      active
                        ? 'bg-white border-sky-300 shadow-sm'
                        : 'bg-white/55 border-white/80 hover:bg-white/85'
                    }`}
                  >
                    <div
                      className="w-12 h-9 rounded-xl shrink-0 ring-1 ring-slate-900/5"
                      style={{ background: p.preview }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-slate-900">
                        {p.name}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {p.desc}
                      </div>
                    </div>
                    {active && <Check className="w-4 h-4 text-sky-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optical Glass Tuning */}
          <div className="space-y-4 p-3.5 rounded-2xl bg-white/60 border border-white/90">
            <span className="block text-xs font-semibold text-slate-800">
              琉璃光学参数实时调校
            </span>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600">毛玻璃模糊度</span>
                <span className="font-mono-tech text-slate-800">{config.glassBlur}px</span>
              </div>
              <input
                type="range"
                min={8}
                max={34}
                value={config.glassBlur}
                onChange={(e) =>
                  onChange({ ...config, glassBlur: Number(e.target.value) })
                }
                className="w-full accent-sky-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600">玻璃白瓷通透度</span>
                <span className="font-mono-tech text-slate-800">
                  {Math.round(config.glassOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={48}
                max={88}
                value={Math.round(config.glassOpacity * 100)}
                onChange={(e) =>
                  onChange({ ...config, glassOpacity: Number(e.target.value) / 100 })
                }
                className="w-full accent-sky-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600">卡片底部品牌色光晕</span>
                <span className="font-mono-tech text-slate-800">
                  {Math.round(config.haloIntensity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={55}
                value={Math.round(config.haloIntensity * 100)}
                onChange={(e) =>
                  onChange({ ...config, haloIntensity: Number(e.target.value) / 100 })
                }
                className="w-full accent-indigo-600 cursor-pointer"
              />
            </div>
          </div>

          {/* Layout Controls */}
          <div className="space-y-3 p-3.5 rounded-2xl bg-white/60 border border-white/90">
            <span className="block text-xs font-semibold text-slate-800">
              布局与显示
            </span>

            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-600">每行卡片列数</span>
              <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-xs">
                {([6, 7, 8] as const).map((cols) => (
                  <button
                    key={cols}
                    type="button"
                    onClick={() => onChange({ ...config, gridColumns: cols })}
                    className={`px-3 py-1 rounded-lg font-mono-tech font-semibold cursor-pointer ${
                      config.gridColumns === cols
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    {cols}
                  </button>
                ))}
              </div>
            </div>

            {[
              { key: 'showClock' as const, label: '显示极简日光时钟' },
              { key: 'showGridOverlay' as const, label: '显示背景精密建筑网格' },
              { key: 'compactCard' as const, label: '紧凑型卡片高度' },
            ].map((item) => (
              <label
                key={item.key}
                className="flex items-center justify-between text-xs text-slate-700 cursor-pointer"
              >
                <span>{item.label}</span>
                <input
                  type="checkbox"
                  checked={config[item.key]}
                  onChange={(e) =>
                    onChange({ ...config, [item.key]: e.target.checked })
                  }
                  className="w-4 h-4 accent-sky-600 rounded cursor-pointer"
                />
              </label>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onChange(DEFAULT_APPEARANCE)}
          className="mt-6 w-full py-2.5 rounded-xl bg-white/80 hover:bg-white border border-slate-200/80 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          恢复默认光学参数
        </button>
      </aside>
    </div>
  );
};
