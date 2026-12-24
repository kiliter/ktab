import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutGrid,
  Search,
  SlidersHorizontal,
  Trash2,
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
import { useTimeoutRef } from '../hooks/useTimeoutRef';
import {
  compressIconFileToDataUrl,
  resolveSiteMetaAndIcon,
} from '../icons/iconResolver';
import type {
  BookmarkItem,
  GroupItem,
  IconSourceTag,
  IconType,
  ProjectEnvItem,
  UserSession,
} from '../types';
import { BookmarkIcon } from './BookmarkIcon';
import { ShortcutCatalogGrid } from './shortcut/ShortcutCatalogGrid';
import { ShortcutCustomForm } from './shortcut/ShortcutCustomForm';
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
  const pasteTimer = useTimeoutRef();

  const applyUploadedIcon = useCallback(
    (file: File, switchToCustom: boolean, flashNotice: boolean) => {
      void compressIconFileToDataUrl(file, 128)
        .then((dataUrl) => {
          if (switchToCustom) setMode('custom');
          setIconType('uploaded');
          setIconValue(dataUrl);
          setSourceTag('Ctrl+V 贴图');
          if (flashNotice) {
            setPasteNotice(true);
            pasteTimer.schedule(() => setPasteNotice(false), 2200);
          }
        })
        .catch(() => {});
    },
    [pasteTimer]
  );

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
        { id: generatePbId(), label: '本地', tone: 'cyan', url: 'http://localhost:3000', note: 'Local' },
        { id: generatePbId(), label: '测试', tone: 'amber', url: 'http://10.20.1.10:8080', note: '内网' },
        { id: generatePbId(), label: '生产', tone: 'emerald', url: 'https://app.yourdomain.com', note: '正式' },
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
          if (file) applyUploadedIcon(file, true, true);
          return;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [open, applyUploadedIcon]);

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

  const handleQuickAddPreset = useCallback(
    (preset: BrandIconDef) => {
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
    },
    [groupId, onSave]
  );

  const handleCustomizePreset = useCallback((preset: BrandIconDef) => {
    setTitle(preset.name);
    setUrl(preset.defaultUrl);
    setIconType('brand');
    setIconValue(preset.slug);
    setAccentColor(preset.accent);
    setSourceTag('L1 品牌库');
    setMode('custom');
  }, []);

  const handleSwitchToCustomWithTitle = useCallback((nextTitle: string) => {
    setTitle(nextTitle);
    setMode('custom');
  }, []);

  if (!open) return null;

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
    if (file) applyUploadedIcon(file, false, false);
    e.target.value = '';
  };

  const handleAddEnvRow = () => {
    const nextTone = PROJECT_ENV_TONES[environments.length % PROJECT_ENV_TONES.length]!;
    setEnvironments((prev) => [
      ...prev,
      {
        id: generatePbId(),
        label: '新环境',
        tone: nextTone,
        url: '',
        note: '',
      },
    ]);
  };

  const handleSelectBrandIcon = (b: BrandIconDef) => {
    setIconType('brand');
    setIconValue(b.slug);
    setAccentColor(b.accent);
    setSourceTag('L1 品牌库');
    if (!title.trim()) setTitle(b.name);
    if (!url.trim()) setUrl(b.defaultUrl);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim() || '未命名 Link';
    const cleanEnvs = multiEnvEnabled
      ? environments.filter((ev) => ev.label.trim() && ev.url.trim())
      : undefined;
    const normalizedUrl = url.trim() || cleanEnvs?.[0]?.url || 'https://example.com';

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
                  {editingItem ? '编辑 Link 与多环境' : '添加 Link'}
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
                  <span>自定义 Link 与多环境</span>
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

          {/* Pinned Search Input + Category Filter Pills for Catalog Mode */}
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
                删除 Link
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
        <ShortcutCatalogGrid
          items={filteredCatalog}
          query={catalogQuery}
          addedSlugs={addedSlugs}
          onSwitchToCustomWithTitle={handleSwitchToCustomWithTitle}
          onCustomizePreset={handleCustomizePreset}
          onQuickAddPreset={handleQuickAddPreset}
        />
      ) : (
        <ShortcutCustomForm
          title={title}
          onChangeTitle={setTitle}
          groupId={groupId}
          onChangeGroupId={setGroupId}
          groups={groups}
          url={url}
          onChangeUrl={setUrl}
          multiEnvEnabled={multiEnvEnabled}
          onChangeMultiEnvEnabled={setMultiEnvEnabled}
          environments={environments}
          onChangeEnvironments={setEnvironments}
          onAddEnvRow={handleAddEnvRow}
          detecting={detecting}
          onRunWaterfallDetect={() => void runWaterfallDetect()}
          waterfallStep={waterfallStep}
          pasteNotice={pasteNotice}
          onFileUpload={handleFileUpload}
          iconQuery={iconQuery}
          onChangeIconQuery={setIconQuery}
          iconCategory={iconCategory}
          onChangeIconCategory={setIconCategory}
          filteredPickerIcons={filteredPickerIcons}
          iconType={iconType}
          iconValue={iconValue}
          onSelectBrandIcon={handleSelectBrandIcon}
          onSubmit={handleSubmit}
        />
      )}
    </ModalShell>
  );
};
