import React, { useCallback, useEffect, useRef, useState } from 'react';
import { defaultAnimateLayoutChanges, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Pencil } from 'lucide-react';
import type { BookmarkItem, ProjectEnvItem } from '../types';
import type { WallpaperTone } from '../utils/wallpaperTone';
import { BookmarkIcon } from './BookmarkIcon';
import { EnvHudPopover, type PopoverCoords } from './EnvHudPopover';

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

/** Pure presentational floating overlay for silky 0ms-lag DragOverlay (zero corner badges/dots) */
export const DragOverlayTile: React.FC<{
  item: BookmarkItem;
  compact: boolean;
  wallpaperTone?: WallpaperTone;
}> = React.memo(({ item, compact, wallpaperTone = 'light' }) => {
  const isDarkWp = wallpaperTone === 'dark';
  return (
    <div
      data-dark-wp={isDarkWp ? 'true' : 'false'}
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
        <div
          className={`font-display font-semibold text-[11.5px] truncate leading-tight ${
            isDarkWp ? 'text-[#FAF6EE]' : 'text-[#1C1917]'
          }`}
        >
          {item.title}
        </div>
      </div>
    </div>
  );
});

DragOverlayTile.displayName = 'DragOverlayTile';

const ShortcutCardInner: React.FC<Props> = ({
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
  const rectRef = useRef<DOMRect | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const pointerPosRef = useRef<{ clientX: number; clientY: number }>({ clientX: 0, clientY: 0 });
  const closeTimerRef = useRef<number | null>(null);
  const launchTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const [envDockOpen, setEnvDockOpen] = useState(false);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);
  const [launchedEnvId, setLaunchedEnvId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const envs = item.environments ?? [];
  const isMultiEnv = envs.length > 0;
  const isDarkWp = wallpaperTone === 'dark';

  const cancelPendingRaf = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelPendingRaf();
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
      if (launchTimerRef.current) window.clearTimeout(launchTimerRef.current);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, [cancelPendingRaf]);

  const computePopoverCoords = useCallback(
    (cachedRect?: DOMRect | null) => {
      const rect =
        cachedRect ??
        outerRef.current?.getBoundingClientRect() ??
        tileRef.current?.getBoundingClientRect();
      if (!rect) return;

      const popW = 266;
      const estH = Math.min(392, 52 + envs.length * 54);
      const gap = 14;

      const cardCenterX = rect.left + rect.width / 2;
      let left = cardCenterX - popW / 2;
      left = Math.max(12, Math.min(left, window.innerWidth - popW - 12));
      const tetherOffsetX = Math.max(24, Math.min(popW - 24, cardCenterX - left));

      const spaceBelow = window.innerHeight - rect.bottom;
      const openAbove = spaceBelow < estH + 20 && rect.top > spaceBelow;
      const availableSpace = openAbove ? rect.top : spaceBelow;
      const maxListHeight = Math.min(340, Math.max(140, Math.floor(availableSpace - 64)));

      setCoords({
        left,
        top: openAbove ? undefined : rect.bottom + gap,
        bottom: openAbove ? window.innerHeight - rect.top + gap : undefined,
        width: popW,
        tetherOffsetX,
        placement: openAbove ? 'top' : 'bottom',
        maxListHeight,
      });
    },
    [envs.length]
  );

  useEffect(() => {
    if (isDragging || isAnyDragging) {
      cancelPendingRaf();
      rectRef.current = null;
      if (tileRef.current) tileRef.current.style.transform = '';
      setEnvDockOpen(false);
    }
  }, [isDragging, isAnyDragging, cancelPendingRaf]);

  const triggerEnvLaunch = useCallback(
    (env: ProjectEnvItem) => {
      onLaunch(`${item.title} · ${env.label}`, env.url, env.label);
      setLaunchedEnvId(env.id);
      if (launchTimerRef.current) window.clearTimeout(launchTimerRef.current);
      launchTimerRef.current = window.setTimeout(() => {
        launchTimerRef.current = null;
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

  const keepEnvDockOpen = useCallback(() => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleCloseEnvDock = useCallback(() => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setEnvDockOpen(false);
    }, 180);
  }, []);

  const handleCardMouseEnter = () => {
    if (isDragging || isAnyDragging) return;
    const rect = outerRef.current?.getBoundingClientRect() ?? null;
    rectRef.current = rect;

    if (!isMultiEnv) return;
    keepEnvDockOpen();
    computePopoverCoords(rect);
    setEnvDockOpen(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isDragging || isAnyDragging) return;
    if (!outerRef.current?.contains(e.target as Node)) return;
    if (!rectRef.current) {
      rectRef.current = outerRef.current.getBoundingClientRect();
    }
    pointerPosRef.current.clientX = e.clientX;
    pointerPosRef.current.clientY = e.clientY;

    if (rafIdRef.current !== null) return;
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      const visualEl = tileRef.current;
      const rect = rectRef.current;
      if (!visualEl || !rect) return;

      const x = Math.max(0, Math.min(rect.width, pointerPosRef.current.clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, pointerPosRef.current.clientY - rect.top));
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
    });
  };

  const handleMouseLeave = () => {
    cancelPendingRaf();
    rectRef.current = null;
    if (tileRef.current) {
      tileRef.current.style.transform = '';
    }
    scheduleCloseEnvDock();
  };

  const handleCopy = useCallback((e: React.MouseEvent, url: string, key: string) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedKey(key);
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopiedKey(null);
    }, 1300);
  }, []);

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
      onMouseEnter={handleCardMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="tile-hit-zone group relative"
    >
      {isDragging && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 rounded-[18px] border-2 border-dashed flex items-center justify-center pointer-events-none ${
            isDarkWp
              ? 'border-[#D4AF37]/75 bg-[#171614]/80'
              : 'border-[#C89E42]/75 bg-[#FAF4E8]/85'
          }`}
        >
          <div className="w-2 h-2 rounded-full bg-[#D4AF37]" />
        </div>
      )}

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
        className={`tech-tile cursor-pointer active:cursor-grabbing select-none relative overflow-hidden touch-none flex flex-col items-center justify-center gap-2 text-center ${
          compact ? 'h-[88px] px-2.5 py-2' : 'h-[96px] px-2.5 py-2.5'
        } ${isDragging ? 'opacity-0 pointer-events-none' : ''}`}
      >
        <div className="hud-corners" />
        <div className="tile-hover-sheen" />

        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            setEnvDockOpen(false);
            onEdit(item);
          }}
          title="编辑快捷方式与环境"
          className={`absolute top-2 right-2 z-20 w-4.5 h-4.5 rounded-md border flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all shadow-xs cursor-pointer ${
            isDarkWp
              ? 'bg-[#26231D] hover:bg-[#322D23] border-[#C6AC7A]/40 text-[#DFC695] hover:text-white'
              : 'bg-[#FFFEFC] hover:bg-[#FAF6EC] border-[#DFD2B8] text-[#8E7347] hover:border-[#B89A62] hover:text-[#221F1C]'
          }`}
        >
          <Pencil className="w-2.5 h-2.5" />
        </button>

        <div className="relative z-10 icon-3d-lift">
          <BookmarkIcon
            iconType={item.iconType}
            iconValue={item.iconValue}
            accentColor={item.accentColor}
            size={compact ? 'sm' : 'md'}
          />
        </div>

        <div className="relative z-10 w-full">
          <div
            className={`font-display font-semibold text-[11.5px] truncate leading-tight ${
              isDarkWp ? 'text-[#FAF6EE]' : 'text-[#1C1917]'
            }`}
          >
            {item.title}
          </div>
        </div>
      </div>

      {envDockOpen && isMultiEnv && !isAnyDragging && coords && (
        <EnvHudPopover
          title={item.title}
          envs={envs}
          coords={coords}
          isDarkWp={isDarkWp}
          launchedEnvId={launchedEnvId}
          copiedKey={copiedKey}
          onKeepOpen={keepEnvDockOpen}
          onScheduleClose={scheduleCloseEnvDock}
          onLaunchEnv={triggerEnvLaunch}
          onCopyUrl={handleCopy}
        />
      )}
    </div>
  );
};

export const ShortcutCard = React.memo(ShortcutCardInner);
ShortcutCard.displayName = 'ShortcutCard';
