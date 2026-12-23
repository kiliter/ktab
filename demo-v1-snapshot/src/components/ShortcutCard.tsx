import React, { useEffect, useRef, useState } from 'react';
import { defaultAnimateLayoutChanges, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Check, Copy, Layers, Pencil } from 'lucide-react';
import { ENV_TONE_STYLES } from '../data/seedData';
import type { BookmarkItem, ProjectEnvItem } from '../types';
import { BookmarkIcon } from './BookmarkIcon';

interface Props {
  item: BookmarkItem;
  index: number;
  compact: boolean;
  vividHover: boolean;
  isAnyDragging: boolean;
  onEdit: (item: BookmarkItem) => void;
  onLaunch: (title: string, url: string, badge?: string) => void;
  onTileContextMenu: (e: React.MouseEvent, item: BookmarkItem) => void;
}

function formatShortHost(url: string): string {
  try {
    const u = new URL(url);
    return u.host + (u.pathname !== '/' ? u.pathname : '');
  } catch {
    return url;
  }
}

/** Pure presentational floating overlay tile (no CSS transform transition -> 0ms lag!) */
export const DragOverlayTile: React.FC<{
  item: BookmarkItem;
  compact: boolean;
}> = ({ item, compact }) => {
  const envs = item.environments ?? [];
  return (
    <div
      style={{
        transform: 'rotate(2.2deg) scale(1.06)',
      }}
      className={`drag-overlay-tile cursor-grabbing select-none flex flex-col items-center justify-between text-center ${
        compact ? 'h-[90px] px-2 py-2' : 'h-[98px] px-2.5 py-2.5'
      }`}
    >
      <div className="relative z-10 w-full flex items-center justify-between min-h-[14px]">
        {envs.length > 0 ? (
          <span className="inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded-md bg-sky-500/15 text-sky-700 font-mono-tech text-[8.5px] font-semibold">
            <Layers className="w-2.5 h-2.5" />
            {envs.length}
          </span>
        ) : (
          <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
        )}
      </div>

      <div className="relative z-10 my-auto scale-110">
        <BookmarkIcon
          iconType={item.iconType}
          iconValue={item.iconValue}
          accentColor={item.accentColor}
          size={compact ? 'sm' : 'md'}
        />
      </div>

      <div className="relative z-10 w-full mt-0.5">
        <div className="font-display font-semibold text-[11.5px] text-slate-900 truncate leading-tight">
          {item.title}
        </div>
        <div className="mt-0.5 h-[9px] flex items-center justify-center gap-1">
          {envs.map((env) => (
            <span
              key={env.id}
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: ENV_TONE_STYLES[env.tone].dot }}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

export const ShortcutCard: React.FC<Props> = ({
  item,
  compact,
  vividHover,
  isAnyDragging,
  onEdit,
  onLaunch,
  onTileContextMenu,
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: item.id,
    animateLayoutChanges: (args) =>
      defaultAnimateLayoutChanges({ ...args, wasDragging: true }),
  });

  const tileRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const [envDockOpen, setEnvDockOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const envs = item.environments ?? [];
  const isMultiEnv = envs.length > 0;

  // Immediately clear any lingering 3D hover tilt & close env popover when dragging starts
  useEffect(() => {
    if (isDragging || isAnyDragging) {
      if (tileRef.current) {
        tileRef.current.style.transform = '';
      }
      setEnvDockOpen(false);
    }
  }, [isDragging, isAnyDragging]);

  const openEnvDock = () => {
    if (!isMultiEnv || isDragging || isAnyDragging) return;
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setEnvDockOpen(true);
  };

  const scheduleCloseEnvDock = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setEnvDockOpen(false);
    }, 150);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = tileRef.current;
    if (!el || isDragging || isAnyDragging) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const px = x / rect.width;
    const py = y / rect.height;
    const tiltMax = vividHover ? 16 : 9;
    const liftY = vividHover ? -10 : -5;
    const scaleVal = vividHover ? 1.075 : 1.03;
    const rotY = (px - 0.5) * tiltMax * 2;
    const rotX = (0.5 - py) * tiltMax * 2;
    el.style.setProperty('--mx', `${x}px`);
    el.style.setProperty('--my', `${y}px`);
    el.style.transform = `perspective(560px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) translateY(${liftY}px) scale(${scaleVal})`;
  };

  const handleMouseLeave = () => {
    const el = tileRef.current;
    if (el) el.style.transform = '';
    scheduleCloseEnvDock();
  };

  const handleCopy = (e: React.MouseEvent, url: string, key: string) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1300);
  };

  const handleEnvClick = (e: React.MouseEvent, env: ProjectEnvItem) => {
    e.stopPropagation();
    onLaunch(`${item.title} · ${env.label}`, env.url, env.label);
    setEnvDockOpen(false);
  };

  // IMPORTANT: Never apply CSS keyframe animation with fill-mode on setNodeRef!
  // Otherwise it overrides @dnd-kit inline transform and freezes sorting.
  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition: transition ?? undefined,
    zIndex: envDockOpen ? 80 : isDragging ? 20 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      onMouseEnter={openEnvDock}
      onMouseLeave={scheduleCloseEnvDock}
      className="relative"
    >
      {/* Etched holographic drop slot visible underneath while this tile is lifted into DragOverlay */}
      {isDragging && (
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-[18px] border-2 border-dashed border-sky-400/75 bg-sky-400/[0.09] backdrop-blur-sm flex items-center justify-center pointer-events-none"
        >
          <div className="w-2 h-2 rounded-full bg-sky-500/70" />
        </div>
      )}

      {/* IMPORTANT: Keep the {...attributes} {...listeners} element ALWAYS mounted so pointer tracking never breaks! */}
      <div
        ref={tileRef}
        {...attributes}
        {...listeners}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setEnvDockOpen(false);
          onTileContextMenu(e, item);
        }}
        onClick={() => {
          if (isDragging || isAnyDragging) return;
          onLaunch(item.title, item.url);
        }}
        style={
          {
            '--card-accent': item.accentColor,
            '--card-halo': `${item.accentColor}46`,
          } as React.CSSProperties
        }
        className={`tech-tile group cursor-grab active:cursor-grabbing select-none flex flex-col items-center justify-between text-center touch-none ${
          compact ? 'h-[90px] px-2 py-2' : 'h-[98px] px-2.5 py-2.5'
        } ${isDragging ? 'opacity-0 pointer-events-none' : ''}`}
      >
        <div className="crystal-glare" />
        <div className="holo-border" />
        <div className="hover-glint" />
        <div className="hud-corners" />
        <div className="specular-sheen" />
        <div className="chromatic-floor" />

        {/* Top micro telemetry row */}
        <div className="relative z-10 w-full flex items-center justify-between min-h-[14px]">
          {isMultiEnv ? (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded-md bg-sky-500/12 text-sky-700 font-mono-tech text-[8.5px] font-semibold tracking-tight">
              <Layers className="w-2.5 h-2.5" />
              {envs.length}
            </span>
          ) : (
            <span className="w-1.5 h-1.5 rounded-full bg-slate-300/60 group-hover:bg-sky-500 group-hover:scale-125 transition-all" />
          )}

          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onEdit(item);
            }}
            title="编辑快捷方式与环境"
            className="w-4.5 h-4.5 rounded-md bg-white/90 hover:bg-white text-slate-400 hover:text-slate-900 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all shadow-xs cursor-pointer"
          >
            <Pencil className="w-2.5 h-2.5" />
          </button>
        </div>

        {/* Center: Pure Original Official Icon */}
        <div className="relative z-10 icon-3d-lift my-auto">
          <BookmarkIcon
            iconType={item.iconType}
            iconValue={item.iconValue}
            accentColor={item.accentColor}
            size={compact ? 'sm' : 'md'}
          />
        </div>

        {/* Bottom: Crisp Title + Multi-Env Micro LED Dots */}
        <div className="relative z-10 w-full mt-0.5">
          <div className="font-display font-semibold text-[11.5px] text-slate-900 truncate leading-tight">
            {item.title}
          </div>

          <div className="mt-0.5 h-[9px] flex items-center justify-center gap-1">
            {isMultiEnv ? (
              envs.map((env) => {
                const tone = ENV_TONE_STYLES[env.tone];
                return (
                  <span
                    key={env.id}
                    title={`${env.label}: ${env.url}`}
                    className="w-1.5 h-1.5 rounded-full transition-transform group-hover:scale-125"
                    style={{
                      backgroundColor: tone.dot,
                      boxShadow: `0 0 6px ${tone.dot}90`,
                    }}
                  />
                );
              })
            ) : (
              <span className="font-mono-tech text-[8.5px] text-slate-400/85 truncate max-w-[84px] leading-none opacity-0 group-hover:opacity-100 transition-opacity">
                {formatShortHost(item.url)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Floating Holographic Multi-Environment Drawer on Hover */}
      {envDockOpen && isMultiEnv && !isAnyDragging && (
        <div
          onMouseEnter={openEnvDock}
          onMouseLeave={scheduleCloseEnvDock}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute left-1/2 -translate-x-1/2 top-[calc(100%+10px)] w-[246px] glass-popover rounded-2xl p-2 animate-card-enter z-50"
        >
          <div className="absolute -top-4 left-0 right-0 h-4" />

          <div className="flex items-center justify-between px-1.5 pb-1.5 mb-1 border-b border-slate-200/70">
            <span className="font-mono-tech text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
              {item.title} // {envs.length} 个环境
            </span>
            <span className="text-[9.5px] text-sky-600 font-medium">点即打开</span>
          </div>

          <div className="space-y-1">
            {envs.map((env) => {
              const tone = ENV_TONE_STYLES[env.tone];
              return (
                <div
                  key={env.id}
                  onClick={(e) => handleEnvClick(e, env)}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-white/80 hover:bg-sky-50 hover:ring-1 hover:ring-sky-300/70 transition-all cursor-pointer group/row"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          backgroundColor: tone.dot,
                          boxShadow: `0 0 6px ${tone.dot}80`,
                        }}
                      />
                      <span className="text-[11.5px] font-semibold text-slate-900 group-hover/row:text-sky-700 transition-colors">
                        {env.label}
                      </span>
                      {env.note && (
                        <span className="text-[9.5px] px-1.5 py-[1px] rounded bg-slate-900/[0.05] text-slate-500">
                          {env.note}
                        </span>
                      )}
                    </div>
                    <div className="font-mono-tech text-[9.5px] text-slate-400 truncate mt-0.5 pl-3.5">
                      {formatShortHost(env.url)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleCopy(e, env.url, env.id)}
                    title="复制地址"
                    className="w-6 h-6 rounded-lg hover:bg-white flex items-center justify-center text-slate-400 hover:text-slate-700 shrink-0 cursor-pointer"
                  >
                    {copiedKey === env.id ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
