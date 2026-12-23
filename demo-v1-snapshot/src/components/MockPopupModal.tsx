import React, { useState } from 'react';
import { CheckCircle2, Chrome, CloudUpload, Sparkles, X } from 'lucide-react';
import { MOCK_BROWSER_TABS } from '../data/seedData';
import type { BookmarkItem, GroupItem } from '../types';
import { BookmarkIcon } from './BookmarkIcon';

interface Props {
  open: boolean;
  groups: GroupItem[];
  onClose: () => void;
  onCaptureBookmark: (item: BookmarkItem) => void;
}

export const MockPopupModal: React.FC<Props> = ({
  open,
  groups,
  onClose,
  onCaptureBookmark,
}) => {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [targetGroup, setTargetGroup] = useState(MOCK_BROWSER_TABS[0].suggestedGroup);
  const [phase, setPhase] = useState<'idle' | 'capturing' | 'done'>('idle');

  if (!open) return null;

  const mockTab = MOCK_BROWSER_TABS[selectedIdx];

  const handleSelectTab = (idx: number) => {
    setSelectedIdx(idx);
    setTargetGroup(MOCK_BROWSER_TABS[idx].suggestedGroup);
    setPhase('idle');
  };

  const handleCapture = () => {
    setPhase('capturing');
    setTimeout(() => {
      onCaptureBookmark({
        id: `bm-cap-${Date.now()}`,
        groupId: targetGroup,
        title: mockTab.title.split(' - ')[0].split(' · ')[0],
        url: mockTab.url,
        iconType: 'brand',
        iconValue: mockTab.brandSlug,
        accentColor: mockTab.accentColor,
        sourceTag: 'L2 内网抓包',
        subtitle: '插件一键抓取 · 已持久化',
      });
      setPhase('done');
      setTimeout(() => {
        setPhase('idle');
        onClose();
      }, 950);
    }, 650);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/15 backdrop-blur-xs flex items-start justify-end p-5 pt-16"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-[360px] glass-popover rounded-3xl p-4 animate-card-enter"
      >
        {/* Fake Chrome Extension Popup Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-200/70">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-gradient-to-tr from-sky-500 to-indigo-500 flex items-center justify-center text-white">
              <Chrome className="w-3.5 h-3.5" />
            </div>
            <div>
              <div className="text-xs font-bold text-slate-900">
                ktab 扩展弹窗 · 一键收藏模拟
              </div>
              <div className="text-[10px] text-slate-500">
                自动复用新标签页登录态，免二次登录
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full hover:bg-slate-200/60 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Choose a simulated currently-open browser tab */}
        <div className="mt-3">
          <div className="text-[11px] font-medium text-slate-500 mb-1.5">
            切换模拟当前浏览的标签页：
          </div>
          <div className="flex gap-1.5">
            {['公司内网财务', '局域网 Portainer', '海外 Raycast'].map(
              (label, idx) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => handleSelectTab(idx)}
                  className={`flex-1 py-1.5 px-2 rounded-xl text-[11px] font-medium transition-all cursor-pointer ${
                    selectedIdx === idx
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-white/75 text-slate-600 hover:bg-white'
                  }`}
                >
                  {label}
                </button>
              )
            )}
          </div>
        </div>

        {/* Captured Tab Preview Card */}
        <div className="mt-3 p-3 rounded-2xl bg-white/85 border border-white shadow-xs flex items-start gap-3">
          <BookmarkIcon
            iconType="brand"
            iconValue={mockTab.brandSlug}
            accentColor={mockTab.accentColor}
            size="md"
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-slate-900 truncate">
              {mockTab.title}
            </div>
            <div className="font-mono-tech text-[10.5px] text-slate-500 truncate mt-0.5">
              {mockTab.url}
            </div>
            <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 text-[10px] font-medium">
              <Sparkles className="w-2.5 h-2.5" />
              {mockTab.note}
            </div>
          </div>
        </div>

        {/* Target Group Picker */}
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-600">保存到分组</span>
          <select
            value={targetGroup}
            onChange={(e) => setTargetGroup(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-800 outline-none"
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>

        {/* Capture CTA */}
        <button
          type="button"
          disabled={phase !== 'idle'}
          onClick={handleCapture}
          className={`mt-4 w-full py-2.5 rounded-2xl text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
            phase === 'done'
              ? 'bg-emerald-500 text-white'
              : 'bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white shadow-md shadow-sky-500/20'
          }`}
        >
          {phase === 'idle' && (
            <>
              <CloudUpload className="w-4 h-4" />
              抓图标转 WebP 并同步到 ktab
            </>
          )}
          {phase === 'capturing' && (
            <>
              <span className="w-3.5 h-3.5 rounded-full border-2 border-white/40 border-t-white animate-spin" />
              正在上传 WebP 到云服务器并推送 SSE...
            </>
          )}
          {phase === 'done' && (
            <>
              <CheckCircle2 className="w-4 h-4" />
              已推送到全部设备！
            </>
          )}
        </button>
      </div>
    </div>
  );
};
