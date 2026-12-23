import React, { useState } from 'react';
import {
  Check,
  Chrome,
  Copy,
  Database,
  Download,
  Fingerprint,
  ImagePlus,
  KeyRound,
  LogIn,
  LogOut,
  Palette,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DEFAULT_APPEARANCE } from '../data/seedData';
import type {
  AppearanceConfig,
  CustomSearchEngine,
  PasskeyDevice,
  SecuritySettings,
  SyncLogEntry,
  UserSession,
  WallpaperPresetId,
} from '../types';

type TabId = 'general' | 'appearance' | 'search' | 'account' | 'backup';

interface Props {
  open: boolean;
  config: AppearanceConfig;
  engines: CustomSearchEngine[];
  userSession: UserSession | null;
  security: SecuritySettings;
  syncLogs: SyncLogEntry[];
  onChangeConfig: (next: AppearanceConfig) => void;
  onChangeEngines: (next: CustomSearchEngine[]) => void;
  onChangeSecurity: (next: SecuritySettings) => void;
  onTriggerSync: () => void;
  onLogout: () => void;
  onOpenAuthPage: () => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onResetDemo: () => void;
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

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'general', label: '常规与交互', icon: Sliders },
  { id: 'appearance', label: '外观与光学', icon: Palette },
  { id: 'search', label: '搜索引擎', icon: Search },
  { id: 'account', label: '账号与安全', icon: ShieldCheck },
  { id: 'backup', label: '数据与备份', icon: Database },
];

export const SettingsModal: React.FC<Props> = ({
  open,
  config,
  engines,
  userSession,
  security,
  syncLogs,
  onChangeConfig,
  onChangeEngines,
  onChangeSecurity,
  onTriggerSync,
  onLogout,
  onOpenAuthPage,
  onExportJson,
  onImportJson,
  onResetDemo,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<TabId>('general');
  const [newEngineName, setNewEngineName] = useState('');
  const [newEngineUrl, setNewEngineUrl] = useState('');
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [registeringPk, setRegisteringPk] = useState(false);
  const [newPkName, setNewPkName] = useState('');
  const [newPkPlatform, setNewPkPlatform] = useState<PasskeyDevice['platform']>(
    'Bitwarden Chrome 扩展'
  );
  const [showTotpSetup, setShowTotpSetup] = useState(false);
  const [totpVerifyInput, setTotpVerifyInput] = useState('');
  const [copiedSecret, setCopiedSecret] = useState(false);

  const handleRegisterPasskey = () => {
    if (registeringPk) return;
    setRegisteringPk(true);
    setTimeout(() => {
      const nextPk: PasskeyDevice = {
        id: `pk-${Date.now()}`,
        name: newPkName.trim() || `${newPkPlatform} #${security.passkeys.length + 1}`,
        platform: newPkPlatform,
        addedAt: new Date().toISOString().slice(0, 10),
        lastUsed: '刚刚注册',
      };
      onChangeSecurity({
        ...security,
        passkeys: [nextPk, ...security.passkeys],
      });
      setNewPkName('');
      setRegisteringPk(false);
    }, 720);
  };

  if (!open) return null;

  const handleUploadWallpaper = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    onChangeConfig({
      ...config,
      wallpaperPreset: 'custom',
      customWallpaperUrl: url,
    });
  };

  const handleAddEngine = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newEngineName.trim();
    const tpl = newEngineUrl.trim();
    if (!name || !tpl) return;
    const normalized = tpl.includes('%s') ? tpl : `${tpl}%s`;
    const next: CustomSearchEngine = {
      id: `eng-${Date.now()}`,
      name,
      urlTemplate: normalized,
      placeholder: `在 ${name} 中搜索，或键入工作台项目名...`,
    };
    onChangeEngines([...engines, next]);
    setNewEngineName('');
    setNewEngineUrl('');
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onImportJson(file);
    setImportFeedback(`已从 ${file.name} 恢复配置与快捷方式`);
    setTimeout(() => setImportFeedback(null), 2600);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/20 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[820px] h-[min(620px,88vh)] glass-popover rounded-3xl overflow-hidden flex flex-col sm:flex-row animate-card-enter"
      >
        {/* Left Navigation Sidebar */}
        <aside className="w-full sm:w-[210px] bg-slate-50/85 border-b sm:border-b-0 sm:border-r border-slate-200/70 p-4 flex flex-col justify-between shrink-0">
          <div>
            <div className="flex items-center justify-between sm:justify-start gap-2.5 px-2 pb-4 mb-3 border-b border-slate-200/70">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-sky-600" />
                <span className="font-display font-bold text-sm text-slate-900">
                  ktab 系统设置
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="sm:hidden w-7 h-7 rounded-full hover:bg-slate-200/60 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <nav className="flex sm:flex-col gap-1 overflow-x-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-white text-sky-700 shadow-xs ring-1 ring-slate-200/70'
                        : 'text-slate-600 hover:bg-white/60 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="hidden sm:block pt-3 border-t border-slate-200/70 px-2">
            <div className="font-mono-tech text-[10px] text-slate-400">
              KTAB // UI DEMO v2.0
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              纯亮色系空间引擎
            </div>
          </div>
        </aside>

        {/* Right Detail Panel */}
        <div className="flex-1 flex flex-col min-w-0">
          <div className="hidden sm:flex items-center justify-between px-6 py-4 border-b border-slate-200/60">
            <h2 className="font-display font-bold text-base text-slate-900">
              {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full hover:bg-slate-200/60 flex items-center justify-center text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            {/* TAB 1: GENERAL */}
            {activeTab === 'general' && (
              <>
                <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-3.5">
                  <div className="text-xs font-bold text-slate-800">点击与焦点行为</div>

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-semibold text-slate-800">链接打开方式</div>
                      <div className="text-[11px] text-slate-500">点击磁贴或悬停环境项时的默认跳转行为</div>
                    </div>
                    <div className="inline-flex rounded-xl bg-slate-200/70 p-0.5 text-xs shrink-0">
                      <button
                        type="button"
                        onClick={() => onChangeConfig({ ...config, openInNewTab: true })}
                        className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${
                          config.openInNewTab ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                        }`}
                      >
                        新标签页
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeConfig({ ...config, openInNewTab: false })}
                        className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${
                          !config.openInNewTab ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                        }`}
                      >
                        当前页
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-semibold text-slate-800">磁贴悬停 3D 动效幅度</div>
                      <div className="text-[11px] text-slate-500">控制鼠标滑过时的倾斜角度、抬升高度与光扫强度</div>
                    </div>
                    <div className="inline-flex rounded-xl bg-slate-200/70 p-0.5 text-xs shrink-0">
                      <button
                        type="button"
                        onClick={() => onChangeConfig({ ...config, hoverIntensity: 'vivid' })}
                        className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${
                          config.hoverIntensity === 'vivid'
                            ? 'bg-white text-sky-700 shadow-xs'
                            : 'text-slate-500'
                        }`}
                      >
                        炫酷大幅度
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeConfig({ ...config, hoverIntensity: 'subtle' })}
                        className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${
                          config.hoverIntensity === 'subtle'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500'
                        }`}
                      >
                        克制轻量
                      </button>
                    </div>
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
                    <div className="inline-flex rounded-xl bg-slate-200/70 p-0.5 text-xs">
                      {([6, 7, 8] as const).map((cols) => (
                        <button
                          key={cols}
                          type="button"
                          onClick={() => onChangeConfig({ ...config, gridColumns: cols })}
                          className={`px-3 py-1 rounded-lg font-mono-tech font-semibold cursor-pointer ${
                            config.gridColumns === cols
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-500'
                          }`}
                        >
                          {cols} 列
                        </button>
                      ))}
                    </div>
                  </div>

                  {[
                    { key: 'showClock' as const, label: '显示中央科技感日光时钟与状态翼' },
                    { key: 'showSeconds' as const, label: '时钟显示实时秒数与进度光条' },
                    { key: 'showCalendar' as const, label: '显示右侧节假日与 iCloud 日历组件' },
                    { key: 'showBottomDock' as const, label: '显示底部悬浮磁吸快捷 Dock' },
                    { key: 'showGridOverlay' as const, label: '显示精密点阵装饰层' },
                    { key: 'compactCard' as const, label: '超紧凑磁贴高度（90px）' },
                  ].map((row) => (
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
                        className="w-4 h-4 accent-sky-600 rounded cursor-pointer"
                      />
                    </label>
                  ))}

                  {config.showCalendar && (
                    <div className="pt-2 border-t border-slate-200/70 space-y-1.5">
                      <label className="block text-[11.5px] font-semibold text-slate-700">
                        iCloud CalDAV / .ics 日历订阅地址（方案 A）
                      </label>
                      <input
                        value={config.calendarIcsUrl}
                        onChange={(e) =>
                          onChangeConfig({ ...config, calendarIcsUrl: e.target.value })
                        }
                        placeholder="webcal://... 或 https://.../calendar.ics"
                        className="w-full px-3 py-1.5 rounded-xl bg-white border border-slate-200 font-mono-tech text-[11px] text-slate-700 outline-none focus:border-sky-400"
                      />
                    </div>
                  )}
                </div>
              </>
            )}

            {/* TAB 2: APPEARANCE */}
            {activeTab === 'appearance' && (
              <>
                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="text-xs font-bold text-slate-800">
                      亮色 3D 空间光影主题
                    </span>
                    <label className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:text-sky-700 cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5" />
                      上传本地壁纸（自动 WebP）
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleUploadWallpaper}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {PRESETS.map((p) => {
                      const active = config.wallpaperPreset === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() =>
                            onChangeConfig({ ...config, wallpaperPreset: p.id })
                          }
                          className={`flex items-center gap-3 p-2.5 rounded-2xl border transition-all text-left cursor-pointer ${
                            active
                              ? 'bg-white border-sky-400 shadow-sm ring-1 ring-sky-400/30'
                              : 'bg-slate-50/80 border-slate-200/70 hover:bg-white'
                          }`}
                        >
                          <div
                            className="w-11 h-9 rounded-xl shrink-0 ring-1 ring-slate-900/5"
                            style={{ background: p.preview }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-slate-900">
                              {p.name}
                            </div>
                            <div className="text-[10.5px] text-slate-500 truncate">
                              {p.desc}
                            </div>
                          </div>
                          {active && <Check className="w-4 h-4 text-sky-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">
                      光学琉璃材质微调
                    </span>
                    <button
                      type="button"
                      onClick={() => onChangeConfig(DEFAULT_APPEARANCE)}
                      className="text-[11px] font-semibold text-slate-500 hover:text-sky-600 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      恢复默认
                    </button>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-600">毛玻璃模糊强度</span>
                      <span className="font-mono-tech text-slate-800">{config.glassBlur}px</span>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={34}
                      value={config.glassBlur}
                      onChange={(e) =>
                        onChangeConfig({ ...config, glassBlur: Number(e.target.value) })
                      }
                      className="w-full accent-sky-600 cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-600">磁贴白瓷通透度</span>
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
                        onChangeConfig({
                          ...config,
                          glassOpacity: Number(e.target.value) / 100,
                        })
                      }
                      className="w-full accent-sky-600 cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-600">磁贴底部品牌色折射光晕</span>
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
                        onChangeConfig({
                          ...config,
                          haloIntensity: Number(e.target.value) / 100,
                        })
                      }
                      className="w-full accent-indigo-600 cursor-pointer"
                    />
                  </div>
                </div>
              </>
            )}

            {/* TAB 3: SEARCH ENGINES */}
            {activeTab === 'search' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-2.5">
                  <div className="text-xs font-bold text-slate-800 mb-2">
                    已配置搜索引擎（点击设为默认）
                  </div>
                  {engines.map((eng) => {
                    const isDefault = config.defaultEngineId === eng.id;
                    return (
                      <div
                        key={eng.id}
                        className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white border border-slate-200/70"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {eng.iconSrc ? (
                            <img
                              src={eng.iconSrc}
                              alt={eng.name}
                              className="w-5 h-5 object-contain shrink-0"
                            />
                          ) : (
                            <Search className="w-4 h-4 text-sky-600 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900">
                              {eng.name}
                            </div>
                            <div className="font-mono-tech text-[10.5px] text-slate-400 truncate">
                              {eng.urlTemplate}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              onChangeConfig({ ...config, defaultEngineId: eng.id })
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                              isDefault
                                ? 'bg-sky-500/12 text-sky-700'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {isDefault ? '默认' : '设为默认'}
                          </button>
                          {engines.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = engines.filter((e) => e.id !== eng.id);
                                onChangeEngines(next);
                                if (isDefault && next[0]) {
                                  onChangeConfig({ ...config, defaultEngineId: next[0].id });
                                }
                              }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <form
                  onSubmit={handleAddEngine}
                  className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-2.5"
                >
                  <div className="text-xs font-bold text-slate-800">添加自定义搜索引擎</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      value={newEngineName}
                      onChange={(e) => setNewEngineName(e.target.value)}
                      placeholder="名称，如 Perplexity"
                      className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs outline-none focus:border-sky-400"
                    />
                    <input
                      value={newEngineUrl}
                      onChange={(e) => setNewEngineUrl(e.target.value)}
                      placeholder="搜索模板，如 https://www.bing.com/search?q=%s"
                      className="sm:col-span-2 px-3 py-2 rounded-xl bg-white border border-slate-200 font-mono-tech text-xs outline-none focus:border-sky-400"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    添加搜索引擎
                  </button>
                </form>
              </div>
            )}

            {/* TAB 4: ACCOUNT & CLOUD SYNC */}
            {activeTab === 'account' && (
              <div className="space-y-4">
                {userSession ? (
                  <div className="p-4 rounded-2xl bg-gradient-to-br from-sky-50/90 to-indigo-50/70 border border-sky-200/70 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-sky-500 to-indigo-600 text-white font-display font-bold text-lg flex items-center justify-center shadow-md">
                        {userSession.displayName.slice(0, 1).toUpperCase()}
                      </div>
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          {userSession.displayName}
                        </div>
                        <div className="text-xs text-slate-600">{userSession.email}</div>
                        <div className="font-mono-tech text-[10.5px] text-sky-700 mt-0.5">
                          节点：{userSession.serverUrl}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={onTriggerSync}
                        className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-800 hover:border-sky-300 cursor-pointer"
                      >
                        立即同步
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onLogout();
                          onClose();
                        }}
                        className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        退出登录
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-3">
                    <div className="text-sm font-bold text-slate-900">当前为本地离线模式</div>
                    <p className="text-xs text-slate-500">
                      连接你的私有 PocketBase 节点后，可开启多设备 SSE 实时同步与图标云端持久化
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAuthPage();
                      }}
                      className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      前往登录页
                    </button>
                  </div>
                )}

                {/* Passkey Management Panel */}
                <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <Fingerprint className="w-4 h-4 text-sky-600" />
                      Passkey 通行密钥（WebAuthn）
                    </span>
                    <span className="font-mono-tech text-[10.5px] text-sky-700 bg-sky-500/10 px-2 py-0.5 rounded-full">
                      {security.passkeys.length} 台已绑定
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {security.passkeys.map((pk) => (
                      <div
                        key={pk.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200/70"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {pk.name}
                          </div>
                          <div className="font-mono-tech text-[10px] text-slate-400">
                            {pk.platform} · 上次使用：{pk.lastUsed}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onChangeSecurity({
                              ...security,
                              passkeys: security.passkeys.filter((p) => p.id !== pk.id),
                            })
                          }
                          title="移除此 Passkey"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <select
                      value={newPkPlatform}
                      onChange={(e) =>
                        setNewPkPlatform(e.target.value as PasskeyDevice['platform'])
                      }
                      className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-700 outline-none focus:border-sky-400"
                    >
                      <option value="Bitwarden Chrome 扩展">Bitwarden Chrome 扩展</option>
                      <option value="macOS · Touch ID">macOS · Touch ID</option>
                      <option value="iOS · Face ID">iOS · Face ID</option>
                      <option value="Windows Hello">Windows Hello</option>
                      <option value="安全密钥 (YubiKey)">安全密钥 (YubiKey)</option>
                    </select>
                    <input
                      value={newPkName}
                      onChange={(e) => setNewPkName(e.target.value)}
                      placeholder="备注名，如 Bitwarden 密码库"
                      className="flex-1 min-w-[140px] px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs outline-none focus:border-sky-400"
                    />
                    <button
                      type="button"
                      disabled={registeringPk}
                      onClick={handleRegisterPasskey}
                      className="px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <Fingerprint className={`w-3.5 h-3.5 ${registeringPk ? 'animate-pulse' : ''}`} />
                      {registeringPk ? '等待 WebAuthn 授权...' : '绑定新 Passkey'}
                    </button>
                  </div>
                </div>

                {/* TOTP 2FA Panel */}
                <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-3">
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 text-indigo-600" />
                    TOTP 动态口令验证器
                  </div>

                  <div className="p-2.5 rounded-xl bg-white border border-slate-200/70 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-semibold text-slate-900 flex items-center gap-2">
                          <span>身份验证器 App (TOTP 2FA)</span>
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${
                              security.totpEnabled
                                ? 'bg-emerald-500/12 text-emerald-700'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {security.totpEnabled ? '已启用' : '未启用'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          使用 Google Authenticator / 1Password / Apple 密码生成 6 位动态口令
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (security.totpEnabled) {
                            onChangeSecurity({ ...security, totpEnabled: false });
                            setShowTotpSetup(false);
                          } else {
                            setShowTotpSetup((v) => !v);
                          }
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer ${
                          security.totpEnabled
                            ? 'bg-rose-50 text-rose-600 hover:bg-rose-100'
                            : 'bg-slate-900 text-white hover:bg-slate-800'
                        }`}
                      >
                        {security.totpEnabled ? '关闭 2FA' : '配置验证器'}
                      </button>
                    </div>

                    {showTotpSetup && !security.totpEnabled && (
                      <div className="pt-2.5 border-t border-slate-100 flex flex-col sm:flex-row items-center gap-4">
                        {/* Clean geometric QR code placeholder */}
                        <div className="w-24 h-24 rounded-xl bg-white border border-slate-200 p-2 flex items-center justify-center shrink-0">
                          <QrCode className="w-20 h-20 text-slate-900" />
                        </div>
                        <div className="flex-1 space-y-2 w-full">
                          <div className="text-[11px] text-slate-600 flex items-center gap-1.5">
                            <Smartphone className="w-3.5 h-3.5 text-indigo-500" />
                            扫描二维码或复制密钥导入验证器：
                          </div>
                          <div className="flex items-center gap-2">
                            <code className="flex-1 px-2.5 py-1 rounded-lg bg-slate-100 font-mono-tech text-[11px] text-slate-800">
                              KTAB-7X9Q-M2PL-48VZ
                            </code>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText('KTAB7X9QM2PL48VZ').catch(() => {});
                                setCopiedSecret(true);
                                setTimeout(() => setCopiedSecret(false), 1500);
                              }}
                              className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                            >
                              {copiedSecret ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                              {copiedSecret ? '已复制' : '复制'}
                            </button>
                          </div>
                          <div className="flex gap-2">
                            <input
                              value={totpVerifyInput}
                              onChange={(e) => setTotpVerifyInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                              placeholder="输入 6 位动态码验证（Demo 任意 6 位）"
                              className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 font-mono-tech text-xs outline-none focus:border-sky-400"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                onChangeSecurity({ ...security, totpEnabled: true });
                                setShowTotpSetup(false);
                                setTotpVerifyInput('');
                              }}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              确认启用
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <Chrome className="w-4 h-4 text-sky-600" />
                      Chrome 扩展桥接状态
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 text-[10.5px] font-semibold">
                      Token 已共享（免二次登录）
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    新标签页通过 postMessage 与薄壳扩展安全同步登录凭证，点击浏览器插件图标或右键收藏网页时自动直传图标到云服务器。
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-slate-800">最近同步记录</span>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAuthPage();
                      }}
                      className="text-[11px] font-semibold text-sky-600 hover:text-sky-700 cursor-pointer"
                    >
                      预览全屏登录页 →
                    </button>
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {syncLogs.map((log) => (
                      <div
                        key={log.id}
                        className="flex items-center gap-2 text-[11px] px-2.5 py-1.5 rounded-lg bg-white border border-slate-100"
                      >
                        <span className="font-mono-tech text-[10px] text-slate-400">
                          {log.time}
                        </span>
                        <span className="text-slate-700">{log.message}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: DATA & BACKUP */}
            {activeTab === 'backup' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={onExportJson}
                    className="p-4 rounded-2xl bg-slate-50/80 hover:bg-white border border-slate-200/80 text-left transition-all cursor-pointer group"
                  >
                    <Download className="w-5 h-5 text-sky-600 mb-2 group-hover:translate-y-0.5 transition-transform" />
                    <div className="text-xs font-bold text-slate-900">导出全量 JSON 备份</div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      包含所有分组、多环境节点、搜索引擎与光学外观参数
                    </div>
                  </button>

                  <label className="p-4 rounded-2xl bg-slate-50/80 hover:bg-white border border-slate-200/80 text-left transition-all cursor-pointer group">
                    <Upload className="w-5 h-5 text-indigo-600 mb-2 group-hover:-translate-y-0.5 transition-transform" />
                    <div className="text-xs font-bold text-slate-900">从 JSON 文件恢复</div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      选择之前导出的 ktab-backup.json 一键覆盖导入
                    </div>
                    <input
                      type="file"
                      accept="application/json"
                      onChange={handleImportFile}
                      className="hidden"
                    />
                  </label>
                </div>

                {importFeedback && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
                    {importFeedback}
                  </div>
                )}

                <div className="p-4 rounded-2xl bg-rose-50/60 border border-rose-200/70 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-bold text-rose-800">重置全部演示数据</div>
                    <div className="text-[11px] text-rose-600/80 mt-0.5">
                      清空当前浏览器 localStorage 缓存并恢复初始默认示例节点
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onResetDemo();
                      onClose();
                    }}
                    className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    立即重置
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
