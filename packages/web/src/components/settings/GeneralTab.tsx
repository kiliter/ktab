import React from 'react';
import { Puzzle } from 'lucide-react';
import type { AppearanceConfig } from '../../types';
import { SegmentedControl } from '../ui/SegmentedControl';

interface Props {
  config: AppearanceConfig;
  onChangeConfig: (next: AppearanceConfig) => void;
  onOpenExtensionGuide?: () => void;
}

const TOGGLE_ROWS = [
  { key: 'showBottomDock' as const, label: '显示底部悬浮晶透香槟金 Dock 栏' },
  { key: 'showClock' as const, label: '显示中央科技感日光时钟' },
  { key: 'showSeconds' as const, label: '时钟显示实时秒数与进度光条' },
  { key: 'showCalendar' as const, label: '显示左上角简版节假日日历组件' },
  { key: 'showGridOverlay' as const, label: '显示精密点阵装饰层' },
  { key: 'compactCard' as const, label: '超紧凑图标方砖尺寸（50px）' },
];

export const GeneralTab: React.FC<Props> = ({
  config,
  onChangeConfig,
  onOpenExtensionGuide,
}) => {
  return (
    <>
      <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-3.5">
        <div className="text-xs font-bold text-slate-800">点击与焦点行为</div>

        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-slate-800">链接打开方式</div>
            <div className="text-[11px] text-slate-500">点击磁贴或悬停环境项时的默认跳转行为</div>
          </div>
          <SegmentedControl
            value={config.openInNewTab}
            onChange={(openInNewTab) => onChangeConfig({ ...config, openInNewTab })}
            options={[
              { value: true, label: '新标签页' },
              { value: false, label: '当前页' },
            ]}
          />
        </div>

        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-slate-800">磁贴悬停 3D 动效幅度</div>
            <div className="text-[11px] text-slate-500">控制鼠标滑过时的倾斜角度、抬升高度与光扫强度</div>
          </div>
          <SegmentedControl
            value={config.hoverIntensity}
            onChange={(hoverIntensity) => onChangeConfig({ ...config, hoverIntensity })}
            options={[
              { value: 'vivid', label: '炫酷大幅度', activeClassName: 'bg-white text-sky-700 shadow-xs' },
              { value: 'subtle', label: '克制轻量' },
            ]}
          />
        </div>

        <label className="flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <div className="text-xs font-semibold text-slate-800">新标签页自动聚焦页内搜索框</div>
            <div className="text-[11px] text-slate-500">关闭时保留 Chrome 顶部地址栏默认焦点（推荐）</div>
          </div>
          <input
            type="checkbox"
            checked={config.autoFocusSearch}
            onChange={(e) =>
              onChangeConfig({ ...config, autoFocusSearch: e.target.checked })
            }
            className="w-4 h-4 accent-sky-600 rounded cursor-pointer"
          />
        </label>
      </div>

      <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-3">
        <div className="text-xs font-bold text-slate-800">界面元素与网格密度</div>

        <div className="flex items-center justify-between">
          <span className="text-xs text-slate-700">每行磁贴列数</span>
          <SegmentedControl
            value={config.gridColumns}
            mono
            onChange={(gridColumns) => onChangeConfig({ ...config, gridColumns })}
            options={[
              { value: 10 as const, label: '10 列' },
              { value: 12 as const, label: '12 列' },
              { value: 14 as const, label: '14 列' },
              { value: 16 as const, label: '16 列' },
            ]}
          />
        </div>

        {TOGGLE_ROWS.map((row) => (
          <label
            key={row.key}
            className="flex items-center justify-between text-xs text-slate-700 cursor-pointer"
          >
            <span>{row.label}</span>
            <input
              type="checkbox"
              checked={config[row.key]}
              onChange={(e) =>
                onChangeConfig({ ...config, [row.key]: e.target.checked })
              }
              className="w-4 h-4 accent-amber-600 rounded cursor-pointer"
            />
          </label>
        ))}
      </div>

      {onOpenExtensionGuide && (
        <div className="p-4 rounded-2xl bg-[#FFFDF9] border border-[#C89E42]/30 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#171512] text-[#F5E1A4] ring-1 ring-[#D4AF37]/60 flex items-center justify-center shrink-0">
              <Puzzle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#1C1917]">
                ktab 浏览器扩展（Chrome / Edge）
              </div>
              <div className="text-[11px] text-[#786852] truncate mt-0.5">
                本机服务端直下 ZIP（零 GitHub 依赖）与开发者模式图文安装手册
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenExtensionGuide}
            className="px-3 py-1.5 rounded-xl codex-fast-btn text-xs font-semibold cursor-pointer shrink-0"
          >
            下载与安装引导
          </button>
        </div>
      )}
    </>
  );
};
