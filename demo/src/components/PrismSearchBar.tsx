import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, CornerDownLeft, Globe, Search, X } from 'lucide-react';
import { ENV_TONE_STYLES } from '../data/seedData';
import type { BookmarkItem, CustomSearchEngine } from '../types';
import { BookmarkIcon } from './BookmarkIcon';

interface Props {
  bookmarks: BookmarkItem[];
  engines: CustomSearchEngine[];
  defaultEngineId: string;
  autoFocus: boolean;
  onLaunchUrl: (title: string, url: string, badge?: string) => void;
}

export const PrismSearchBar: React.FC<Props> = ({
  bookmarks,
  engines,
  defaultEngineId,
  autoFocus,
  onLaunchUrl,
}) => {
  const [engineId, setEngineId] = useState(defaultEngineId);
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setEngineId(defaultEngineId);
  }, [defaultEngineId]);

  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  const engine =
    engines.find((e) => e.id === engineId) ?? engines[0];

  const cycleEngine = () => {
    const idx = engines.findIndex((e) => e.id === engine.id);
    const next = engines[(idx + 1) % engines.length];
    if (next) setEngineId(next.id);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      } else if (e.key === '/' && !isInput) {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (e.key === 'Escape' && document.activeElement === inputRef.current) {
        setQuery('');
        inputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (shellRef.current && !shellRef.current.contains(e.target as Node)) {
        setFocused(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const matchedResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{
      key: string;
      bookmark: BookmarkItem;
      envLabel?: string;
      envTone?: keyof typeof ENV_TONE_STYLES;
      url: string;
    }> = [];

    for (const bm of bookmarks) {
      const baseMatch =
        bm.title.toLowerCase().includes(q) ||
        bm.url.toLowerCase().includes(q) ||
        (bm.subtitle?.toLowerCase().includes(q) ?? false);

      if (bm.environments && bm.environments.length > 0) {
        const matchedEnvs = bm.environments.filter(
          (env) =>
            baseMatch ||
            env.label.toLowerCase().includes(q) ||
            env.url.toLowerCase().includes(q) ||
            (env.note?.toLowerCase().includes(q) ?? false)
        );
        for (const env of matchedEnvs) {
          results.push({
            key: `${bm.id}-${env.id}`,
            bookmark: bm,
            envLabel: env.label,
            envTone: env.tone,
            url: env.url,
          });
        }
      } else if (baseMatch) {
        results.push({
          key: bm.id,
          bookmark: bm,
          url: bm.url,
        });
      }
    }
    return results.slice(0, 6);
  }, [bookmarks, query]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    const targetUrl = engine.urlTemplate.replace('%s', encodeURIComponent(q));
    onLaunchUrl(`${engine.name} 搜索「${q}」`, targetUrl, engine.name);
  };

  return (
    <div ref={shellRef} className="w-full max-w-[640px] mx-auto relative z-40">
      <div className="prism-search-shell" data-focused={focused ? 'true' : 'false'}>
        <form
          onSubmit={handleSubmit}
          className="relative z-10 rounded-[20.5px] bg-white/76 backdrop-blur-md px-3 py-2 flex items-center gap-2.5"
        >
          <button
            type="button"
            onClick={() => {
              setFocused(true);
              cycleEngine();
              inputRef.current?.focus();
            }}
            title="点击或按 Tab 切换搜索引擎"
            className="h-9 px-3 rounded-xl bg-white/55 hover:bg-white/85 transition-colors flex items-center gap-2 shrink-0 cursor-pointer"
          >
            {engine.iconSrc ? (
              <img
                src={engine.iconSrc}
                alt={engine.name}
                className="w-4.5 h-4.5 object-contain shrink-0"
                draggable={false}
              />
            ) : (
              <Globe className="w-4 h-4 text-slate-800 shrink-0" />
            )}
            <span className="text-xs font-semibold text-slate-800 hidden sm:inline">
              {engine.name}
            </span>
          </button>

          <Search className="w-4 h-4 text-slate-500 shrink-0" />

          <input
            ref={inputRef}
            type="text"
            value={query}
            onFocus={() => setFocused(true)}
            onKeyDown={(e) => {
              if (e.key === 'Tab') {
                e.preventDefault();
                cycleEngine();
              }
            }}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={engine.placeholder}
            className="w-full bg-transparent text-[14.5px] text-slate-900 placeholder:text-slate-500/80 outline-none py-1"
          />

          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="w-7 h-7 rounded-full hover:bg-white/70 flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <kbd className="hidden sm:inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-white/55 border border-slate-900/10 font-mono-tech text-[11px] text-slate-600 shrink-0">
              ⌘K
            </kbd>
          )}

          <button
            type="submit"
            className="h-9 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1 shadow-sm transition-all cursor-pointer shrink-0"
          >
            <span>前往</span>
            <CornerDownLeft className="w-3.5 h-3.5 text-amber-400" />
          </button>
        </form>
      </div>

      {/* Focus-Triggered Floating Panel: Engine Switcher sits inside the dedicated breathing corridor above Row 1! */}
      {focused && (
        <div className="absolute left-0 right-0 top-[calc(100%+7px)] z-50 space-y-2 animate-card-enter">
          {/* Compact Engine Selector Pill Bar (32px tall -> never touches Row 1) */}
          <div className="flex items-center justify-center">
            <div className="inline-flex items-center gap-1 px-2 py-1 rounded-2xl glass-popover text-[11.5px] flex-wrap justify-center">
              {engines.map((eng) => {
                const active = eng.id === engine.id;
                return (
                  <button
                    key={eng.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setEngineId(eng.id);
                      inputRef.current?.focus();
                    }}
                    className={`px-2.5 py-0.5 rounded-xl inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white font-semibold shadow-xs'
                        : 'text-slate-700 hover:text-slate-950 hover:bg-slate-100'
                    }`}
                  >
                    {eng.iconSrc && (
                      <img
                        src={eng.iconSrc}
                        alt=""
                        className="w-3.5 h-3.5 object-contain shrink-0"
                      />
                    )}
                    <span>{eng.name}</span>
                  </button>
                );
              })}
              <span className="text-slate-300 mx-0.5 hidden sm:inline">·</span>
              <span className="text-[10.5px] text-slate-500 hidden sm:inline pr-1">
                按 <span className="font-mono-tech text-slate-800">Tab</span> 切换
              </span>
            </div>
          </div>

          {/* Live instant command matches dropdown */}
          {matchedResults.length > 0 && (
            <div className="glass-popover rounded-2xl p-2">
              <div className="px-2.5 py-1 text-[11px] font-medium text-slate-400 flex items-center justify-between">
                <span>工作台直达（点击新标签页打开）</span>
                <span className="font-mono-tech">{matchedResults.length} 项匹配</span>
              </div>
              <div className="space-y-1 mt-0.5">
                {matchedResults.map((item) => {
                  const toneStyle = item.envTone ? ENV_TONE_STYLES[item.envTone] : null;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        onLaunchUrl(
                          item.envLabel
                            ? `${item.bookmark.title} · ${item.envLabel}`
                            : item.bookmark.title,
                          item.url,
                          item.envLabel
                        );
                        setFocused(false);
                      }}
                      className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl hover:bg-amber-50/75 transition-all cursor-pointer text-left"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <BookmarkIcon
                          iconType={item.bookmark.iconType}
                          iconValue={item.bookmark.iconValue}
                          accentColor={item.bookmark.accentColor}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900 truncate">
                              {item.bookmark.title}
                            </span>
                            {item.envLabel && toneStyle && (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold"
                                style={{
                                  backgroundColor: toneStyle.activeBg,
                                  color: toneStyle.activeText,
                                }}
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full"
                                  style={{ backgroundColor: toneStyle.dot }}
                                />
                                {item.envLabel}
                              </span>
                            )}
                          </div>
                          <div className="font-mono-tech text-[11px] text-slate-400 truncate">
                            {item.url}
                          </div>
                        </div>
                      </div>
                      <ArrowUpRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
