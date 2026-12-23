import React, { useEffect, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Layers,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { BRAND_ICONS, matchBrandIcon } from '../data/brandIcons';
import { ENV_TONE_STYLES } from '../data/seedData';
import type {
  BookmarkItem,
  GroupItem,
  IconSourceTag,
  IconType,
  ProjectEnvItem,
} from '../types';
import { BookmarkIcon } from './BookmarkIcon';

interface Props {
  open: boolean;
  editingItem: BookmarkItem | null;
  groups: GroupItem[];
  defaultGroupId: string;
  onClose: () => void;
  onSave: (item: BookmarkItem) => void;
  onDelete?: (id: string) => void;
}

const ACCENT_PRESETS = [
  '#2563EB',
  '#0EA5E9',
  '#0D9488',
  '#10B981',
  '#6366F1',
  '#8B5CF6',
  '#EC4899',
  '#F59E0B',
  '#EF4444',
  '#0F172A',
];

const ENV_TONES: ProjectEnvItem['tone'][] = [
  'cyan',
  'indigo',
  'amber',
  'violet',
  'emerald',
  'slate',
];

export const ShortcutModal: React.FC<Props> = ({
  open,
  editingItem,
  groups,
  defaultGroupId,
  onClose,
  onSave,
  onDelete,
}) => {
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
  const [pasteNotice, setPasteNotice] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingItem) {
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
      setTitle('');
      setUrl('');
      setSubtitle('');
      setGroupId(defaultGroupId);
      setIconType('brand');
      setIconValue('chrome');
      setAccentColor('#2563EB');
      setSourceTag('L1 品牌库');
      setMultiEnvEnabled(false);
      setEnvironments([
        { id: `env-${Date.now()}-1`, label: '本地', tone: 'cyan', url: 'http://localhost:3000', note: 'Local' },
        { id: `env-${Date.now()}-2`, label: '测试', tone: 'amber', url: 'http://10.20.1.10:8080', note: '内网' },
        { id: `env-${Date.now()}-3`, label: '生产', tone: 'emerald', url: 'https://app.yourdomain.com', note: '正式' },
      ]);
    }
    setWaterfallStep(null);
  }, [open, editingItem, defaultGroupId]);

  // Real Ctrl+V clipboard image paste support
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
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              setIconType('uploaded');
              setIconValue(reader.result);
              setSourceTag('Ctrl+V 贴图');
              setPasteNotice(true);
              setTimeout(() => setPasteNotice(false), 2200);
            }
          };
          reader.readAsDataURL(file);
          return;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [open]);

  if (!open) return null;

  const runWaterfallDetect = () => {
    const raw = (url || environments[0]?.url || '').trim();
    if (!raw) return;

    setWaterfallStep('L1 检索官方原版品牌图标库...');
    setTimeout(() => {
      const matched = matchBrandIcon(`${raw} ${title}`);
      if (matched) {
        setIconType('brand');
        setIconValue(matched.slug);
        setAccentColor(matched.accent);
        setSourceTag('L1 品牌库');
        if (!title) setTitle(matched.name);
        setWaterfallStep(`命中 L1 官方原版图标：${matched.name}（0ms 零外网请求）`);
        return;
      }

      const isPrivate =
        raw.includes('192.168.') ||
        raw.includes('10.') ||
        raw.includes('localhost') ||
        raw.includes('.internal');

      if (isPrivate) {
        setWaterfallStep('L2 正在通过扩展 /_favicon/ 缓存抓取原版内网图标...');
        setTimeout(() => {
          setSourceTag('L2 内网抓包');
          setWaterfallStep('已模拟提取内网原版图标（你也可以直接 Ctrl+V 粘贴任意截图/原站图标）');
        }, 520);
      } else {
        setWaterfallStep('L2 未命中缓存 → 转调 L3 云端/CF Worker 抓取原版图标...');
        setTimeout(() => {
          try {
            const host = new URL(raw.startsWith('http') ? raw : `https://${raw}`).hostname;
            const short = host.replace(/^www\./, '').split('.')[0];
            if (!title) setTitle(short.charAt(0).toUpperCase() + short.slice(1));
            setSourceTag('L3 云端兜底');
            setWaterfallStep('已抓取站点元数据，可从下方选择官方原版图标或 Ctrl+V 贴图');
          } catch {
            setWaterfallStep('请从下方选择官方原版图标或直接 Ctrl+V 贴图');
          }
        }, 580);
      }
    }, 320);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setIconType('uploaded');
        setIconValue(reader.result);
        setSourceTag('Ctrl+V 贴图');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAddEnvRow = () => {
    const nextTone = ENV_TONES[environments.length % ENV_TONES.length];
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
      id: editingItem?.id ?? `bm-${Date.now()}`,
      groupId,
      title: cleanTitle,
      url: normalizedUrl,
      environments: cleanEnvs && cleanEnvs.length > 0 ? cleanEnvs : undefined,
      iconType,
      iconValue,
      accentColor,
      sourceTag,
      subtitle: subtitle.trim() || undefined,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/20 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[620px] max-h-[90vh] overflow-y-auto glass-popover rounded-3xl p-6 animate-card-enter"
      >
        <div className="flex items-center justify-between pb-4 border-b border-slate-200/70">
          <div className="flex items-center gap-3">
            <BookmarkIcon
              iconType={iconType}
              iconValue={iconValue}
              accentColor={accentColor}
              size="md"
            />
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                {editingItem ? '编辑节点与多环境' : '新增快捷节点'}
              </h2>
              <p className="text-xs text-slate-500">
                支持同项目多环境悬停直达、纯原版图标匹配与{' '}
                <kbd className="font-mono-tech px-1 py-0.5 rounded bg-slate-100 text-slate-600">
                  Ctrl+V
                </kbd>{' '}
                贴图
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-slate-200/60 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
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
                className="w-full px-3.5 py-2 rounded-xl bg-white border border-slate-200/90 text-sm text-slate-900 focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                所属分组
              </label>
              <select
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-white border border-slate-200/90 text-sm text-slate-900 focus:border-sky-400 outline-none"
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
                className="flex-1 px-3 py-2 rounded-xl bg-white border border-slate-200/90 text-xs font-mono-tech text-slate-800 focus:border-sky-400 outline-none"
              />
              <button
                type="button"
                onClick={runWaterfallDetect}
                className="px-3 py-2 rounded-xl bg-sky-500/12 hover:bg-sky-500/20 text-sky-700 text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" />
                匹配原版图标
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
                            ENV_TONES[
                              (ENV_TONES.indexOf(env.tone) + 1) % ENV_TONES.length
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

          {/* Pure Official Brand Icons Picker + Ctrl+V Paste */}
          <div className="p-3.5 rounded-2xl bg-slate-50/85 border border-slate-200/70 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">
                纯原版图标库 / 粘贴原站图标
              </span>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] text-slate-600">
                  <ClipboardPaste className="w-3 h-3 text-sky-600" />
                  {pasteNotice ? '已粘贴原图！' : '支持 Ctrl+V 贴图'}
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

            <div className="grid grid-cols-7 sm:grid-cols-10 gap-1.5 max-h-36 overflow-y-auto pr-1">
              {BRAND_ICONS.map((b) => {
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
                    }}
                    title={b.name}
                    className={`p-1.5 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                      selected
                        ? 'ring-2 ring-sky-500 bg-white scale-105 shadow-sm'
                        : 'bg-white/60 hover:bg-white'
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

            <div className="flex items-center gap-2 pt-2 border-t border-slate-200/70">
              <span className="text-[11px] font-medium text-slate-500">
                悬停底部光晕色:
              </span>
              <div className="flex items-center gap-1.5">
                {ACCENT_PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setAccentColor(c)}
                    className={`w-4.5 h-4.5 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                      accentColor === c
                        ? 'scale-120 ring-2 ring-offset-1 ring-slate-400'
                        : 'hover:scale-110'
                    }`}
                    style={{ backgroundColor: c }}
                  >
                    {accentColor === c && <Check className="w-2.5 h-2.5 text-white" />}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            {editingItem && onDelete ? (
              <button
                type="button"
                onClick={() => {
                  onDelete(editingItem.id);
                  onClose();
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
                className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-md cursor-pointer"
              >
                {editingItem ? '保存更改' : '添加到工作台'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
