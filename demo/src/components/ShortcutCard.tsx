import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { defaultAnimateLayoutChanges, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowUpRight, Check, Copy, Pencil } from 'lucide-react';
import { ENV_TONE_STYLES } from '../data/seedData';
import type { BookmarkItem, ProjectEnvItem } from '../types';
import type { WallpaperTone } from '../utils/wallpaperTone';
import { BookmarkIcon } from './BookmarkIcon';

interface Props {
  item: BookmarkItem;
  index: number;
  compact: boolean;
  vividHover: boolean;
  wallpaperTone: WallpaperTone;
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

/** Pure presentational floating overlay for silky 0ms-lag DragOverlay (zero corner badges/dots) */
export const DragOverlayTile: React.FC<{
  item: BookmarkItem;
  compact: boolean;
}> = ({ item, compact }) => {
  return (
    <div
      style={{ transform: 'rotate(2.2deg) scale(1.06)' }}
      className={`drag-overlay-tile cursor-grabbing select-none flex flex-col items-center justify-center gap-2 text-center ${
        compact ? 'h-[88px] px-2.5 py-2' : 'h-[96px] px-2.5 py-2.5'
      }`}
    >
      <div className="relative z-10 scale-110">
        <BookmarkIcon
          iconType={item.iconType}
          iconValue={item.iconValue}
          accentColor={item.accentColor}
          size={compact ? 'sm' : 'md'}
        />
      </div>

      <div className="relative z-10 w-full">
        <div className="font-display font-semibold text-[11.5px] text-slate-900 truncate leading-tight">
          {item.title}
        </div>
      </div>
    </div>
  );
};

interface PopoverCoords {
  left: number;
  top: number;
  width: number;
  tetherOffsetX: number;
  placement: 'bottom' | 'top';
}

export const ShortcutCard: React.FC<Props> = ({
  item,
  compact,
  vividHover,
  wallpaperTone,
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

  const outerRef = useRef<HTMLDivElement>(null);
  const tileRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const [envDockOpen, setEnvDockOpen] = useState(false);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);
  const [hoveredEnvId, setHoveredEnvId] = useState<string | null>(null);
  const [launchedEnvId, setLaunchedEnvId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const envs = item.environments ?? [];
  const isMultiEnv = envs.length > 0;
  const isDarkWp = wallpaperTone === 'dark';

  const computePopoverCoords = useCallback(() => {
    const el = outerRef.current ?? tileRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();

    const popW = 266;
    const estH = Math.min(340, 48 + envs.length * 48);
    const gap = 14;

    const cardCenterX = rect.left + rect.width / 2;
    let left = cardCenterX - popW / 2;
    left = Math.max(12, Math.min(left, window.innerWidth - popW - 12));
    const tetherOffsetX = Math.max(24, Math.min(popW - 24, cardCenterX - left));

    const spaceBelow = window.innerHeight - rect.bottom;
    const openAbove = spaceBelow < estH + 20 && rect.top > estH + 20;
    const top = openAbove ? rect.top - gap : rect.bottom + gap;

    setCoords({
      left,
      top,
      width: popW,
      tetherOffsetX,
      placement: openAbove ? 'top' : 'bottom',
    });
  }, [envs.length]);

  useEffect(() => {
    if (isDragging || isAnyDragging) {
      if (tileRef.current) tileRef.current.style.transform = '';
      setEnvDockOpen(false);
    }
  }, [isDragging, isAnyDragging]);

  const triggerEnvLaunch = useCallback(
    (env: ProjectEnvItem) => {
      onLaunch(`${item.title} · ${env.label}`, env.url, env.label);
      setLaunchedEnvId(env.id);
      window.setTimeout(() => {
        setLaunchedEnvId((curr) => (curr === env.id ? null : curr));
      }, 650);
    },
    [item.title, onLaunch]
  );

  // While HUD dock is open: support instant 1~9 keyboard turbo-launch + Esc close!
  useEffect(() => {
    if (!envDockOpen) return;
    const onResize = () => setEnvDockOpen(false);
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'Escape') {
        setEnvDockOpen(false);
        return;
      }
      if (/^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        const targetEnv = envs[idx];
        if (targetEnv) {
          e.preventDefault();
          setHoveredEnvId(targetEnv.id);
          triggerEnvLaunch(targetEnv);
        }
      }
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
    };
  }, [envDockOpen, envs, triggerEnvLaunch]);

  const openEnvDock = () => {
    if (!isMultiEnv || isDragging || isAnyDragging) return;
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    computePopoverCoords();
    setEnvDockOpen(true);
  };

  const scheduleCloseEnvDock = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setEnvDockOpen(false);
      setHoveredEnvId(null);
    }, 180);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const hitEl = outerRef.current;
    const visualEl = tileRef.current;
    if (!hitEl || !visualEl || isDragging || isAnyDragging) return;
    const rect = hitEl.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    visualEl.style.setProperty('--mx', `${x}px`);
    visualEl.style.setProperty('--my', `${y}px`);

    const px = x / rect.width;
    const py = y / rect.height;
    const tiltMax = vividHover ? 14 : 8;
    const liftY = vividHover ? -8 : -4;
    const scaleVal = vividHover ? 1.065 : 1.025;
    const rotY = (px - 0.5) * tiltMax * 2;
    const rotX = (0.5 - py) * tiltMax * 2;
    visualEl.style.transform = `perspective(580px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) translateY(${liftY}px) scale(${scaleVal})`;
  };

  const handleMouseLeave = () => {
    if (tileRef.current) {
      tileRef.current.style.transform = '';
    }
    scheduleCloseEnvDock();
  };

  const handleCopy = (e: React.MouseEvent, url: string, key: string) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1300);
  };

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition: transition ?? undefined,
    zIndex: envDockOpen ? 40 : isDragging ? 20 : 1,
  };

  return (
    <div
      ref={(node) => {
        setNodeRef(node);
        outerRef.current = node;
      }}
      style={style}
      onMouseEnter={openEnvDock}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="tile-hit-zone group relative"
    >
      {/* Etched drop slot while dragging */}
      {isDragging && (
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-[18px] border-2 border-dashed border-amber-500/70 bg-white/25 backdrop-blur-sm flex items-center justify-center pointer-events-none"
        >
          <div className="w-2 h-2 rounded-full bg-amber-500/80" />
        </div>
      )}

      {/* Pure Minimal Clear Optical Crystal Tile — Visual layer moves independently inside stationary hit-zone */}
      <div
        ref={tileRef}
        {...attributes}
        {...listeners}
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
            '--card-halo': `${item.accentColor}48`,
          } as React.CSSProperties
        }
        className={`tech-tile cursor-pointer active:cursor-grabbing select-none relative overflow-hidden touch-none flex flex-col items-center justify-center gap-2 text-center ${
          compact ? 'h-[88px] px-2.5 py-2' : 'h-[96px] px-2.5 py-2.5'
        } ${isDragging ? 'opacity-0 pointer-events-none' : ''}`}
      >
        <div className="crystal-glare" />
        <div className="holo-border" />
        <div className="hover-glint" />
        <div className="hud-corners" />
        <div className="specular-sheen" />
        <div className="chromatic-floor" />

        {/* Subtle Hover-Only Edit Button (top-right) */}
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            setEnvDockOpen(false);
            onEdit(item);
          }}
          title="编辑快捷方式与环境"
          className="absolute top-2 right-2 z-20 w-4.5 h-4.5 rounded-md bg-white/88 hover:bg-white text-slate-500 hover:text-slate-900 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all shadow-xs cursor-pointer"
        >
          <Pencil className="w-2.5 h-2.5" />
        </button>

        {/* Center: Pure Original Official Brand Icon */}
        <div className="relative z-10 icon-3d-lift">
          <BookmarkIcon
            iconType={item.iconType}
            iconValue={item.iconValue}
            accentColor={item.accentColor}
            size={compact ? 'sm' : 'md'}
          />
        </div>

        {/* Bottom: Clean Adaptive Title */}
        <div className="relative z-10 w-full">
          <div
            className={`font-display font-semibold text-[11.5px] truncate leading-tight ${
              isDarkWp
                ? 'text-white drop-shadow-[0_1px_5px_rgba(0,0,0,0.75)]'
                : 'text-slate-900 drop-shadow-[0_1px_5px_rgba(255,255,255,0.85)]'
            }`}
          >
            {item.title}
          </div>
        </div>
      </div>

      {/* Sci-Fi Optical HUD Kinetic Multi-Env Launch Dock (Portaled to body — zero clipping!) */}
      {envDockOpen &&
        isMultiEnv &&
        !isAnyDragging &&
        coords &&
        createPortal(
          <div
            onMouseEnter={openEnvDock}
            onMouseLeave={scheduleCloseEnvDock}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={
              {
                left: coords.left,
                top: coords.top,
                width: coords.width,
                transform: coords.placement === 'top' ? 'translateY(-100%)' : undefined,
                '--dock-origin-y': coords.placement === 'top' ? '8px' : '-8px',
              } as React.CSSProperties
            }
            data-dark-wp={isDarkWp ? 'true' : 'false'}
            className="env-hud-dock fixed rounded-2xl p-2 z-[105] select-none"
          >
            {/* Invisible hover bridge between card & HUD dock */}
            <div
              className={`absolute left-0 right-0 h-5 ${
                coords.placement === 'top' ? '-bottom-5' : '-top-5'
              }`}
            />

            {/* Glowing Precision Optical Laser Tether connecting Card <-> Launch Dock */}
            <div
              aria-hidden="true"
              style={{
                left: coords.tetherOffsetX,
                transformOrigin: coords.placement === 'top' ? 'top' : 'bottom',
              }}
              className={`env-tether-beam pointer-events-none absolute -translate-x-1/2 flex flex-col items-center ${
                coords.placement === 'top' ? '-bottom-[14px]' : '-top-[14px]'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.9)]" />
              <span className="w-[1.5px] h-[11px] bg-gradient-to-b from-amber-500/85 to-amber-500/15" />
            </div>

            {/* Subtle Precision Corner Ticks */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1.5 left-1.5 w-2 h-2 border-t-[1.5px] border-l-[1.5px] border-amber-500/55 rounded-tl-[3px]"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-1.5 right-1.5 w-2 h-2 border-b-[1.5px] border-r-[1.5px] border-amber-500/55 rounded-br-[3px]"
            />

            {/* Compact HUD Telemetry Header */}
            <div
              className={`flex items-center justify-between px-2 pb-1.5 mb-1.5 border-b ${
                isDarkWp ? 'border-white/12' : 'border-slate-900/[0.08]'
              }`}
            >
              <span
                className={`font-mono-tech text-[10px] font-semibold tracking-wider uppercase truncate ${
                  isDarkWp ? 'text-white/75' : 'text-slate-600'
                }`}
              >
                {item.title} // {envs.length} ENV
              </span>
              <span
                className={`font-mono-tech text-[9.5px] font-semibold shrink-0 ${
                  isDarkWp ? 'text-amber-300' : 'text-amber-700'
                }`}
              >
                按 1-{envs.length} 直达
              </span>
            </div>

            {/* Cascading Sci-Fi Tactical List Rows (full URL + note visible, kinetic obsidian hover, 1~9 hotkeys) */}
            <div className="space-y-1 max-h-[296px] overflow-y-auto ktab-scroll pr-0.5">
              {envs.map((env, idx) => {
                const tone = ENV_TONE_STYLES[env.tone];
                const isHovered = hoveredEnvId === env.id;
                const justLaunched = launchedEnvId === env.id;

                return (
                  <div
                    key={env.id}
                    onMouseEnter={() => setHoveredEnvId(env.id)}
                    onMouseLeave={() =>
                      setHoveredEnvId((curr) => (curr === env.id ? null : curr))
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerEnvLaunch(env);
                    }}
                    style={{ animationDelay: `${idx * 28}ms` }}
                    className={`env-hud-chip relative flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border cursor-pointer transition-all ${
                      justLaunched
                        ? 'bg-emerald-600 border-emerald-500 text-white shadow-[0_6px_16px_-4px_rgba(16,185,129,0.5)]'
                        : isHovered
                        ? isDarkWp
                          ? 'bg-white border-white text-slate-950 translate-x-[2px] shadow-[0_8px_20px_-6px_rgba(255,255,255,0.38)]'
                          : 'bg-[#0B1120] border-[#0B1120] text-white translate-x-[2px] shadow-[0_10px_22px_-6px_rgba(11,17,32,0.45)]'
                        : isDarkWp
                        ? 'bg-white/[0.08] border-white/10 text-white/90'
                        : 'bg-white/65 border-slate-900/[0.06] text-slate-900'
                    }`}
                  >
                    {/* Left luminous accent vertical bar on hover */}
                    {isHovered && !justLaunched && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full"
                        style={{
                          backgroundColor: tone.dot,
                          boxShadow: `0 0 8px ${tone.dot}`,
                        }}
                      />
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{
                            backgroundColor: justLaunched ? '#FFFFFF' : tone.dot,
                            boxShadow: justLaunched
                              ? '0 0 8px #FFFFFF'
                              : `0 0 7px ${tone.dot}95`,
                          }}
                        />
                        <span className="font-display font-bold text-[12px] leading-tight truncate">
                          {env.label}
                        </span>
                        {env.note && (
                          <span
                            className={`text-[9px] font-mono-tech px-1.5 py-[0.5px] rounded shrink-0 ${
                              justLaunched
                                ? 'bg-white/20 text-white'
                                : isHovered
                                ? isDarkWp
                                  ? 'bg-slate-900/10 text-slate-700'
                                  : 'bg-white/14 text-amber-300'
                                : isDarkWp
                                ? 'bg-white/12 text-white/70'
                                : 'bg-slate-900/[0.06] text-slate-500'
                            }`}
                          >
                            {env.note}
                          </span>
                        )}
                      </div>
                      <div
                        className={`font-mono-tech text-[9.5px] truncate mt-0.5 pl-3.5 ${
                          justLaunched
                            ? 'text-emerald-100'
                            : isHovered
                            ? isDarkWp
                              ? 'text-slate-500'
                              : 'text-slate-300'
                            : isDarkWp
                            ? 'text-white/55'
                            : 'text-slate-500'
                        }`}
                      >
                        {formatShortHost(env.url)}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => handleCopy(e, env.url, env.id)}
                        title="复制地址"
                        className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                          justLaunched
                            ? 'text-white hover:bg-white/15'
                            : isHovered
                            ? isDarkWp
                              ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                              : 'text-slate-300 hover:text-white hover:bg-white/15'
                            : isDarkWp
                            ? 'text-white/55 hover:text-white hover:bg-white/12'
                            : 'text-slate-400 hover:text-slate-800 hover:bg-slate-900/8'
                        }`}
                      >
                        {copiedKey === env.id ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>

                      <span className="w-5 flex items-center justify-center">
                        {justLaunched ? (
                          <Check className="w-3.5 h-3.5 text-white" />
                        ) : isHovered ? (
                          <ArrowUpRight
                            className={`w-3.5 h-3.5 ${
                              isDarkWp ? 'text-amber-600' : 'text-amber-400'
                            }`}
                          />
                        ) : (
                          <kbd
                            className={`font-mono-tech text-[9px] font-semibold px-1 py-[1px] rounded ${
                              isDarkWp
                                ? 'bg-white/12 text-white/55'
                                : 'bg-slate-900/[0.06] text-slate-400'
                            }`}
                          >
                            {idx + 1}
                          </kbd>
                        )}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
