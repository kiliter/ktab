import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Layers,
  LayoutGrid,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  PROJECT_ENV_TONES,
  formatShortHost,
  generatePbId,
} from '@ktab/shared';
import {
  BRAND_ICONS,
  BRAND_ICON_CATEGORIES,
  searchBrandIcons,
  type BrandIconCategory,
  type BrandIconDef,
} from '../data/brandIcons';
import { ENV_TONE_STYLES } from '../data/seedData';
import { compressImageToWebP, resolveSiteMetaAndIcon } from '../icons/iconResolver';
import type {
  BookmarkItem,
  GroupItem,
  IconSourceTag,
  IconType,
  ProjectEnvItem,
  UserSession,
} from '../types';
import { BookmarkIcon } from './BookmarkIcon';
import { ModalShell } from './ui/ModalShell';

interface Props {
  open: boolean;
  editingItem: BookmarkItem | null;
  groups: GroupItem[];
  defaultGroupId: string;
  userSession: UserSession | null;
  onClose: () => void;
  onSave: (item: BookmarkItem) => void;
  onDelete?: (id: string) => void;
}

type ModalMode = 'catalog' | 'custom';

export const ShortcutModal: React.FC<Props> = ({
  open,
  editingItem,
  groups,
  defaultGroupId,
  userSession,
  onClose,
  onSave,
  onDelete,
}) => {
  const [mode, setMode] = useState<ModalMode>('catalog');
  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogCategory, setCatalogCategory] = useState<'all' | BrandIconCategory>('all');
  const [addedSlugs, setAddedSlugs] = useState<Set<string>>(new Set());

  const [iconQuery, setIconQuery] = useState('');
  const [iconCategory, setIconCategory] = useState<'all' | BrandIconCategory>('all');

  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [groupId, setGroupId] = useState(defaultGroupId);
  const [iconType, setIconType] = useState<IconType>('brand');
  const [iconValue, setIconValue] = useState('github');
  const [accentColor, setAccentColor] = useState('#2563EB');
  const [sourceTag, setSourceTag] = useState<IconSourceTag>('L1 品牌库');
  const [multiEnvEnabled, setMultiEnvEnabled] = useState(false);
  const [environments, setEnvironments] = useState<ProjectEnvItem[]>([]);

  const [waterfallStep, setWaterfallStep] = useState<string | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [pasteNotice, setPasteNotice] = useState(false);
  const pasteTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (pasteTimerRef.current) window.clearTimeout(pasteTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setCatalogQuery('');
    setCatalogCategory('all');
    setAddedSlugs(new Set());
    setIconQuery('');
    setIconCategory('all');

    if (editingItem) {
      setMode('custom');
      setTitle(editingItem.title);
      setUrl(editingItem.url);
      setSubtitle(editingItem.subtitle ?? '');
      setGroupId(editingItem.groupId);
      setIconType(editingItem.iconType);
      setIconValue(editingItem.iconValue);
      setAccentColor(editingItem.accentColor);
      setSourceTag(editingItem.sourceTag);
      setMultiEnvEnabled(Boolean(editingItem.environments?.length));
      setEnvironments(editingItem.environments ?? []);
    } else {
      setMode('catalog');
      setTitle('');
      setUrl('');
      setSubtitle('');
      setGroupId(defaultGroupId);
      setIconType('brand');
      setIconValue('github');
      setAccentColor('#181717');
      setSourceTag('L1 品牌库');
      setMultiEnvEnabled(false);
      setEnvironments([
        { id: `env-${Date.now()}-1`, label: '本地', tone: 'cyan', url: 'http://localhost:3000', note: 'Local' },
        { id: `env-${Date.now()}-2`, label: '测试', tone: 'amber', url: 'http://10.20.1.10:8080', note: '内网' },
        { id: `env-${Date.now()}-3`, label: '生产', tone: 'emerald', url: 'https://app.yourdomain.com', note: '正式' },
      ]);
    }
    setWaterfallStep(null);
    setDetecting(false);
  }, [open, editingItem, defaultGroupId]);

  // Real Ctrl+V clipboard image paste support with <=128px WebP compression
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          e.preventDefault();
          const file = item.getAsFile();
          if (!file) continue;
          const flashPasteNotice = () => {
            setPasteNotice(true);
            if (pasteTimerRef.current) window.clearTimeout(pasteTimerRef.current);
            pasteTimerRef.current = window.setTimeout(() => {
              pasteTimerRef.current = null;
              setPasteNotice(false);
            }, 2200);
          };
          compressImageToWebP(file, { maxSize: 128, quality: 0.88 })
            .then((webpUrl) => {
              setMode('custom');
              setIconType('uploaded');
              setIconValue(webpUrl);
              setSourceTag('Ctrl+V 贴图');
              flashPasteNotice();
            })
            .catch(() => {
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === 'string') {
                  setMode('custom');
                  setIconType('uploaded');
                  setIconValue(reader.result);
                  setSourceTag('Ctrl+V 贴图');
                  flashPasteNotice();
                }
              };
              reader.readAsDataURL(file);
            });
          return;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [open]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: BRAND_ICONS.length };
    for (const item of BRAND_ICONS) {
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }
    return counts;
  }, []);

  const filteredCatalog = useMemo(
    () => searchBrandIcons(catalogQuery, catalogCategory),
    [catalogQuery, catalogCategory]
  );

  const filteredPickerIcons = useMemo(
    () => searchBrandIcons(iconQuery, iconCategory),
    [iconQuery, iconCategory]
  );

  if (!open) return null;

  const handleQuickAddPreset = (preset: BrandIconDef) => {
    onSave({
      id: generatePbId(),
      groupId,
      title: preset.name,
      url: preset.defaultUrl,
      iconType: 'brand',
      iconValue: preset.slug,
      accentColor: preset.accent,
      sourceTag: 'L1 品牌库',
      subtitle: formatShortHost(preset.defaultUrl),
      updatedAtMs: Date.now(),
    });
    setAddedSlugs((prev) => {
      const next = new Set(prev);
      next.add(preset.slug);
      return next;
    });
  };

  const handleCustomizePreset = (preset: BrandIconDef) => {
    setTitle(preset.name);
    setUrl(preset.defaultUrl);
    setIconType('brand');
    setIconValue(preset.slug);
    setAccentColor(preset.accent);
    setSourceTag('L1 品牌库');
    setMode('custom');
  };

  const runWaterfallDetect = async () => {
    const raw = (url || environments[0]?.url || '').trim();
    if (!raw || detecting) return;
    setDetecting(true);
    try {
      const resolved = await resolveSiteMetaAndIcon(raw, {
        currentTitle: title.trim(),
        serverUrl: userSession?.serverUrl,
        authToken: userSession?.token,
        onStep: (step) => setWaterfallStep(step),
      });
      if (!title.trim() && resolved.title) {
        setTitle(resolved.title);
      }
      setIconType(resolved.iconType);
      setIconValue(resolved.iconValue);
      setAccentColor(resolved.accentColor);
      setSourceTag(resolved.sourceTag);
      setWaterfallStep(resolved.stepSummary);
    } finally {
      setDetecting(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    compressImageToWebP(file, { maxSize: 128, quality: 0.88 })
      .then((webpUrl) => {
        setIconType('uploaded');
        setIconValue(webpUrl);
        setSourceTag('Ctrl+V 贴图');
      })
      .catch(() => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            setIconType('uploaded');
            setIconValue(reader.result);
            setSourceTag('Ctrl+V 贴图');
          }
        };
        reader.readAsDataURL(file);
      });
    e.target.value = '';
  };

  const handleAddEnvRow = () => {
    const nextTone = PROJECT_ENV_TONES[environments.length % PROJECT_ENV_TONES.length];
    setEnvironments((prev) => [
      ...prev,
      {
        id: `env-${Date.now()}`,
        label: '新环境',
        tone: nextTone,
        url: '',
        note: '',
      },
    ]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim() || '未命名节点';
    const cleanEnvs = multiEnvEnabled
      ? environments.filter((ev) => ev.label.trim() && ev.url.trim())
      : undefined;
    const normalizedUrl =
      url.trim() || cleanEnvs?.[0]?.url || 'https://example.com';

    onSave({
      id: editingItem?.id ?? generatePbId(),
      groupId,
      title: cleanTitle,
      url: normalizedUrl,
      environments: cleanEnvs && cleanEnvs.length > 0 ? cleanEnvs : undefined,
      iconType,
      iconValue,
      accentColor,
      sourceTag,
      subtitle: subtitle.trim() || undefined,
      sortOrder: editingItem?.sortOrder,
      updatedAtMs: Date.now(),
    });
    onClose();
  };

  const targetGroupName = groups.find((g) => g.id === groupId)?.name || '当前分组';

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      panelClassName="w-full max-w-[720px] max-h-[88vh]"
      bodyClassName="flex-1 min-h-0 overflow-y-auto ktab-scroll px-6 py-4"
      header={
        <div className="px-6 py-4 border-b border-[#C89E42]/24 bg-[#FFFDF9]/95 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <BookmarkIcon
                iconType={iconType}
                iconValue={iconValue}
                accentColor={accentColor}
                size="md"
              />
              <div className="min-w-0">
                <h2 className="font-display font-bold text-base text-[#1E1B18] truncate">
                  {editingItem ? '编辑节点与多环境' : '添加快捷节点'}
                </h2>
                <p className="text-xs text-[#786852] truncate">
                  {mode === 'catalog'
                    ? `内置 ${BRAND_ICONS.length} 款知名原版图标与官方链接，支持搜索与一键添加到分组`
                    : '支持同项目多环境悬停直达、4 级原版图标自动匹配与 Ctrl+V 贴图'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭弹窗"
              className="w-8 h-8 rounded-full hover:bg-[#EFE6D4]/70 flex items-center justify-center text-[#786852] shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Mode Tabs (only shown when adding a new node, or let user jump to catalog anytime) */}
          {!editingItem && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex p-1 rounded-xl bg-[#F4ECDD]/80 border border-[#DFD2B8] gap-1">
                <button
                  type="button"
                  onClick={() => setMode('catalog')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                    mode === 'catalog'
                      ? 'bg-[#171512] text-[#F5E1A4] shadow-xs'
                      : 'text-[#5C4E3A] hover:text-[#1E1B18]'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>精选应用库（{BRAND_ICONS.length}）</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('custom')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                    mode === 'custom'
                      ? 'bg-[#171512] text-[#F5E1A4] shadow-xs'
                      : 'text-[#5C4E3A] hover:text-[#1E1B18]'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>自定义节点与多环境</span>
                </button>
              </div>

              {mode === 'catalog' && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-[#786852] font-medium">添加到</span>
                  <select
                    value={groupId}
                    onChange={(e) => setGroupId(e.target.value)}
                    className="px-2.5 py-1 rounded-xl bg-white border border-[#DFD2B8] text-xs font-semibold text-[#1E1B18] outline-none focus:border-[#B89A62]"
                  >
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Pinned Search Input + Category Filter Pills for Catalog Mode (never scrolls away!) */}
          {mode === 'catalog' && (
            <div className="space-y-2.5 pt-0.5">
              <div className="relative">
                <Search className="w-4 h-4 text-[#9A835C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  autoFocus
                  value={catalogQuery}
                  onChange={(e) => setCatalogQuery(e.target.value)}
                  placeholder="搜索应用名称、NAS 工具、开发软件或域名（如 群晖 / Emby / GitHub / B站 / DeepSeek）..."
                  className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-white border border-[#DFD2B8] text-xs text-[#1E1B18] placeholder:text-[#A39379] outline-none focus:border-[#B89A62] focus:ring-2 focus:ring-[#B89A62]/15"
                />
                {catalogQuery && (
                  <button
                    type="button"
                    onClick={() => setCatalogQuery('')}
                    aria-label="清空搜索"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9A835C] hover:text-[#1E1B18] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {BRAND_ICON_CATEGORIES.map((cat) => {
                  const active = catalogCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCatalogCategory(cat.id)}
                      className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold transition-all cursor-pointer border ${
                        active
                          ? 'bg-[#171512] text-[#F5E1A4] border-[#C8AE7C]/70'
                          : 'bg-white text-[#5C4E3A] border-[#E5DBC8] hover:border-[#C9AE7C] hover:text-[#1E1B18]'
                      }`}
                    >
                      {cat.label}
                      <span
                        className={`ml-1 font-mono-tech text-[10px] ${
                          active ? 'text-[#DFC695]' : 'text-[#9A835C]'
                        }`}
                      >
                        {categoryCounts[cat.id] ?? 0}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      }
      footer={
        mode === 'catalog' ? (
          <div className="flex items-center justify-between gap-3 px-6 py-3.5 border-t border-[#C89E42]/24 bg-white/55">
            <div className="text-xs text-[#786852]">
              {addedSlugs.size > 0 ? (
                <span className="font-semibold text-emerald-700">
                  本次已一键添加 {addedSlugs.size} 个应用到「{targetGroupName}」
                </span>
              ) : (
                <span>点击「+ 添加」直接入组；点卡片可修改内网 IP 或配置多环境</span>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-xl codex-fast-btn text-xs font-semibold shadow-sm cursor-pointer shrink-0"
            >
              完成
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between px-6 py-3.5 border-t border-[#C89E42]/24 bg-white/55">
            {editingItem && onDelete ? (
              <button
                type="button"
                onClick={() => {
                  onDelete(editingItem.id);
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                删除节点
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200/60 cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                form="ktab-shortcut-form"
                className="px-5 py-2 rounded-xl codex-fast-btn text-xs font-semibold shadow-md cursor-pointer"
              >
                {editingItem ? '保存更改' : '添加到工作台'}
              </button>
            </div>
          </div>
        )
      }
    >
      {mode === 'catalog' ? (
        <div>
          {/* Preset Software Cards Grid */}
          {filteredCatalog.length === 0 ? (
            <div className="py-10 text-center space-y-2.5">
              <div className="text-xs text-[#786852]">
                未在预置库中找到「{catalogQuery}」
              </div>
              <button
                type="button"
                onClick={() => {
                  setTitle(catalogQuery.trim());
                  setMode('custom');
                }}
                className="px-3.5 py-1.5 rounded-xl bg-white border border-[#D8C7A6] hover:bg-[#FAF6EC] text-xs font-semibold text-[#7A5B22] cursor-pointer"
              >
                转为自定义新增「{catalogQuery.trim()}」→
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 [contain:layout_style]">
              {filteredCatalog.map((preset) => {
                const isAdded = addedSlugs.has(preset.slug);
                return (
                  <div
                    key={preset.slug}
                    className="group flex items-center justify-between gap-2.5 p-2.5 rounded-2xl bg-white/85 hover:bg-[#FFFDF9] border border-[#E7DEC9] hover:border-[#C2A46D] hover:-translate-y-0.5 transition-[transform,border-color,background-color] duration-150 [content-visibility:auto] [contain-intrinsic-size:58px]"
                  >
                    <button
                      type="button"
                      onClick={() => handleCustomizePreset(preset)}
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
                      onClick={() => handleQuickAddPreset(preset)}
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
          )}
        </div>
      ) : (
        <form id="ktab-shortcut-form" onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                名称
              </label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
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
                onChange={(e) => setGroupId(e.target.value)}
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
                <span className="text-xs font-semibold text-slate-800">
                  地址与多环境配置
                </span>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={multiEnvEnabled}
                  onChange={(e) => setMultiEnvEnabled(e.target.checked)}
                  className="w-3.5 h-3.5 accent-sky-600 rounded cursor-pointer"
                />
                启用同项目多环境（悬停展开）
              </label>
            </div>

            <div className="flex gap-2">
              <input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="点击卡片默认打开的主地址，如 https://npl.corp.example.com"
                className="flex-1 px-3 py-2 rounded-xl bg-white border border-slate-200/90 text-xs font-mono-tech text-slate-800 focus:border-[#B89A62] outline-none"
              />
              <button
                type="button"
                disabled={detecting}
                onClick={runWaterfallDetect}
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
                            ];
                          setEnvironments((prev) =>
                            prev.map((p, i) =>
                              i === idx ? { ...p, tone: nextTone } : p
                            )
                          );
                        }}
                        title="点击切换颜色"
                        className="w-4 h-4 rounded-full shrink-0 ring-2 ring-white shadow-xs cursor-pointer"
                        style={{ backgroundColor: tone.dot }}
                      />
                      <input
                        value={env.label}
                        onChange={(e) =>
                          setEnvironments((prev) =>
                            prev.map((p, i) =>
                              i === idx ? { ...p, label: e.target.value } : p
                            )
                          )
                        }
                        placeholder="环境名"
                        className="w-20 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 outline-none"
                      />
                      <input
                        value={env.url}
                        onChange={(e) =>
                          setEnvironments((prev) =>
                            prev.map((p, i) =>
                              i === idx ? { ...p, url: e.target.value } : p
                            )
                          )
                        }
                        placeholder="https://... 或 http://10.20..."
                        className="flex-1 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-mono-tech text-slate-700 outline-none"
                      />
                      <input
                        value={env.note ?? ''}
                        onChange={(e) =>
                          setEnvironments((prev) =>
                            prev.map((p, i) =>
                              i === idx ? { ...p, note: e.target.value } : p
                            )
                          )
                        }
                        placeholder="备注"
                        className="w-16 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 outline-none hidden sm:block"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEnvironments((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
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
                  onClick={handleAddEnvRow}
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

          {/* Categorized + Searchable Official Brand Icons Picker + Ctrl+V Paste (NO dead halo color picker!) */}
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
                    onChange={handleFileUpload}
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
                  onChange={(e) => setIconQuery(e.target.value)}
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
                      onClick={() => setIconCategory(cat.id)}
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
                    onClick={() => {
                      setIconType('brand');
                      setIconValue(b.slug);
                      setAccentColor(b.accent);
                      setSourceTag('L1 品牌库');
                      if (!title.trim()) setTitle(b.name);
                      if (!url.trim()) setUrl(b.defaultUrl);
                    }}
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
      )}
    </ModalShell>
  );
};
