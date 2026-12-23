import React, { useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import type { AppearanceConfig, CustomSearchEngine } from '../../types';
import type { ConfirmDialogState } from '../ConfirmDialog';

interface Props {
  config: AppearanceConfig;
  engines: CustomSearchEngine[];
  onChangeConfig: (next: AppearanceConfig) => void;
  onChangeEngines: (next: CustomSearchEngine[]) => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
}

export const SearchTab: React.FC<Props> = ({
  config,
  engines,
  onChangeConfig,
  onChangeEngines,
  onRequestConfirm,
}) => {
  const [newEngineName, setNewEngineName] = useState('');
  const [newEngineUrl, setNewEngineUrl] = useState('');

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

  return (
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
                    onClick={() =>
                      onRequestConfirm({
                        title: `删除搜索引擎「${eng.name}」？`,
                        description: '删除后将不再出现在搜索框引擎切换列表中。',
                        confirmText: '确认删除',
                        onConfirm: () => {
                          const next = engines.filter((e) => e.id !== eng.id);
                          onChangeEngines(next);
                          if (isDefault && next[0]) {
                            onChangeConfig({ ...config, defaultEngineId: next[0].id });
                          }
                        },
                      })
                    }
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
  );
};
