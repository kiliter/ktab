import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  defaultAnimateLayoutChanges,
  useSortable,
  type AnimateLayoutChanges,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Pencil } from 'lucide-react';
import { useTimeoutRef } from '../hooks/useTimeoutRef';
import type { BookmarkItem, ProjectEnvItem } from '../types';
import { copyTextToClipboard, isEditableTarget } from '../utils/browserIo';
import type { WallpaperTone } from '../utils/wallpaperTone';
import { BookmarkIcon } from './BookmarkIcon';
import { EnvHudPopover, type PopoverCoords } from './EnvHudPopover';

interface Props {
  item: BookmarkItem;
  compact: boolean;
  vividHover: boolean;
  wallpaperTone: WallpaperTone;
  isAnyDragging: boolean;
  /** 自由桌面网格拖拽时由目标坐标渲染唯一金色预占框，原位仅保留轻残影不重复画虚线框 */
  hideOriginPlaceholder?: boolean;
  onEdit: (item: BookmarkItem) => void;
  onLaunch: (title: string, url: string, badge?: string) => void;
  onTileContextMenu: (e: React.MouseEvent, item: BookmarkItem) => void;
}

const ANIMATE_LAYOUT_CHANGES: AnimateLayoutChanges = (args) =>
  defaultAnimateLayoutChanges({ ...args, wasDragging: true });

/** 1:1 复刻原版晶透方砖的半透虚化跟随浮层（与文件夹拖拽视觉一致） */
export const DragOverlayTile: React.FC<{
  item: BookmarkItem;
  compact: boolean;
  wallpaperTone?: WallpaperTone;
}> = React.memo(({ item, compact, wallpaperTone = 'light' }) => {
  const isDarkWp = wallpaperTone === 'dark';
  return (
    <div
      data-wp-tone={wallpaperTone}
      style={{ transform: 'scale(1.02)' }}
      className="cursor-grabbing select-none flex flex-col items-center text-center opacity-75"
    >
      <div
        className={`tech-tile relative overflow-hidden flex items-center justify-center ${
          compact ? 'w-[50px] h-[50px] rounded-[14px]' : 'w-[58px] h-[58px] rounded-[16px]'
        }`}
      >
        <div className="hud-corners" />
        <div className="relative z-10">
          <BookmarkIcon
            iconType={item.iconType}
            iconValue={item.iconValue}
            accentColor={item.accentColor}
            size={compact ? 'md' : 'tile'}
          />
        </div>
      </div>

      <div
        className={`mt-1.5 max-w-[92px] px-1 font-display font-semibold text-[11.5px] truncate leading-tight ${
          isDarkWp ? 'tile-label-dark' : 'tile-label-light'
        }`}
      >
        {item.title}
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
  hideOriginPlaceholder = false,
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
    animateLayoutChanges: ANIMATE_LAYOUT_CHANGES,
  });

  const outerRef = useRef<HTMLDivElement | null>(null);
  const tileRef = useRef<HTMLDivElement>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const pointerPosRef = useRef<{ clientX: number; clientY: number }>({
    clientX: 0,
    clientY: 0,
  });

  const closeTimer = useTimeoutRef();
  const launchTimer = useTimeoutRef();
  const copyTimer = useTimeoutRef();

  const [envDockOpen, setEnvDockOpen] = useState(false);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);
  const [launchedEnvId, setLaunchedEnvId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const envs = item.environments ?? [];
  const isMultiEnv = envs.length > 0;
  const isDarkWp = wallpaperTone === 'dark';

  const setCombinedRef = useCallback(
    (node: HTMLDivElement | null) => {
      setNodeRef(node);
      outerRef.current = node;
    },
    [setNodeRef]
  );

  const cancelPendingRaf = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  useEffect(() => cancelPendingRaf, [cancelPendingRaf]);

  const computePopoverCoords = useCallback(
    (outerRectArg?: DOMRect | null, tileRectArg?: DOMRect | null) => {
      const tileRect = tileRectArg ?? tileRef.current?.getBoundingClientRect() ?? null;
      const outerRect = outerRectArg ?? outerRef.current?.getBoundingClientRect() ?? tileRect;
      if (!outerRect) return;

      const anchorRect = tileRect ?? outerRect;
      const popW = 266;
      const estH = Math.min(392, 52 + envs.length * 54);
      const gap = 34;
      const crownClearance = 18;

      const cardCenterX = anchorRect.left + anchorRect.width / 2;
      let left = cardCenterX - popW / 2;
      left = Math.max(12, Math.min(left, window.innerWidth - popW - 12));
      const tetherOffsetX = Math.max(24, Math.min(popW - 24, cardCenterX - left));

      const spaceBelow = window.innerHeight - outerRect.bottom;
      const openAbove =
        spaceBelow < estH + 20 + crownClearance && anchorRect.top > spaceBelow;
      const availableSpace = openAbove ? anchorRect.top : spaceBelow;
      const maxListHeight = Math.min(
        340,
        Math.max(140, Math.floor(availableSpace - (64 + crownClearance)))
      );

      setCoords({
        left,
        top: openAbove ? undefined : outerRect.bottom + gap,
        bottom: openAbove ? window.innerHeight - anchorRect.top + gap : undefined,
        width: popW,
        tetherOffsetX,
        tetherLength: gap,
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
      if (tileRef.current) {
        delete tileRef.current.dataset.tracking;
        tileRef.current.style.transform = '';
      }
      setEnvDockOpen(false);
    }
  }, [isDragging, isAnyDragging, cancelPendingRaf]);

  const triggerEnvLaunch = useCallback(
    (env: ProjectEnvItem) => {
      onLaunch(`${item.title} · ${env.label}`, env.url, env.label);
      setLaunchedEnvId(env.id);
      launchTimer.schedule(() => {
        setLaunchedEnvId((curr) => (curr === env.id ? null : curr));
      }, 650);
    },
    [item.title, onLaunch, launchTimer]
  );

  // While HUD dock is open: support instant 1~9 keyboard turbo-launch, Esc close, and scroll/resize auto-close
  useEffect(() => {
    if (!envDockOpen) return;
    const onViewportShift = (e: Event) => {
      // 忽略多环境列表自身的内部纵向滚动
      const target = e.target as HTMLElement | null;
      if (target && target.closest?.('.env-hud-dock')) return;
      setEnvDockOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (isEditableTarget(e.target)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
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
    window.addEventListener('resize', onViewportShift);
    window.addEventListener('scroll', onViewportShift, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', onViewportShift);
      window.removeEventListener('scroll', onViewportShift, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [envDockOpen, envs, triggerEnvLaunch]);

  const keepEnvDockOpen = closeTimer.clear;

  const scheduleCloseEnvDock = useCallback(() => {
    closeTimer.schedule(() => setEnvDockOpen(false), 180);
  }, [closeTimer]);

  const handleCardMouseEnter = () => {
    if (isDragging || isAnyDragging) return;
    if (!isMultiEnv) {
      // 单环境卡片延迟到真正 mousemove 时才惰性读取 getBoundingClientRect，横扫网格 0 同步回流
      rectRef.current = null;
      return;
    }
    const tileRect = tileRef.current?.getBoundingClientRect() ?? null;
    const outerRect = outerRef.current?.getBoundingClientRect() ?? tileRect;
    rectRef.current = tileRect;
    keepEnvDockOpen();
    computePopoverCoords(outerRect, tileRect);
    setEnvDockOpen(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isDragging || isAnyDragging) return;
    if (!outerRef.current?.contains(e.target as Node)) return;
    if (!rectRef.current) {
      rectRef.current =
        tileRef.current?.getBoundingClientRect() ?? outerRef.current.getBoundingClientRect();
    }
    pointerPosRef.current.clientX = e.clientX;
    pointerPosRef.current.clientY = e.clientY;

    if (rafIdRef.current !== null) return;
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      const visualEl = tileRef.current;
      const rect = rectRef.current;
      if (!visualEl || !rect) return;

      if (visualEl.dataset.tracking !== 'true') {
        visualEl.dataset.tracking = 'true';
      }

      const x = Math.max(0, Math.min(rect.width, pointerPosRef.current.clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, pointerPosRef.current.clientY - rect.top));
      visualEl.style.setProperty('--mx', `${x}px`);
      visualEl.style.setProperty('--my', `${y}px`);

      const px = x / rect.width;
      const py = y / rect.height;
      const tiltMax = vividHover ? 15 : 8;
      const liftY = vividHover ? -6 : -3;
      const scaleVal = vividHover ? 1.08 : 1.035;
      const rotY = (px - 0.5) * tiltMax * 2;
      const rotX = (0.5 - py) * tiltMax * 2;
      visualEl.style.transform = `perspective(520px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) translateY(${liftY}px) scale(${scaleVal})`;
    });
  };

  const handleMouseLeave = () => {
    cancelPendingRaf();
    rectRef.current = null;
    if (tileRef.current) {
      // 移除 data-tracking 恢复 260ms 弹性回正过渡
      delete tileRef.current.dataset.tracking;
      tileRef.current.style.transform = '';
    }
    scheduleCloseEnvDock();
  };

  const handleCopy = useCallback(
    (e: React.MouseEvent, url: string, key: string) => {
      e.stopPropagation();
      copyTextToClipboard(url);
      setCopiedKey(key);
      copyTimer.schedule(() => setCopiedKey(null), 1300);
    },
    [copyTimer]
  );

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition: transition ?? undefined,
    zIndex: envDockOpen ? 40 : isDragging ? 20 : 1,
  };

  return (
    <div
      ref={setCombinedRef}
      data-ktab-tile="true"
      style={style}
      onMouseEnter={handleCardMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="tile-hit-zone group relative flex flex-col items-center"
    >
      <div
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
        className="cursor-pointer active:cursor-grabbing select-none touch-none flex flex-col items-center text-center"
      >
        <div className="relative">
          {isDragging && !hideOriginPlaceholder && (
            <div
              aria-hidden="true"
              className={`absolute inset-0 border-2 border-dashed flex items-center justify-center pointer-events-none ${
                compact ? 'rounded-[14px]' : 'rounded-[16px]'
              } ${
                isDarkWp
                  ? 'border-[#D4AF37]/75 bg-[#171614]/80'
                  : 'border-[#C89E42]/75 bg-[#FAF4E8]/85'
              }`}
            >
              <div className="w-2 h-2 rounded-full bg-[#D4AF37]" />
            </div>
          )}

          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setEnvDockOpen(false);
              onEdit(item);
            }}
            title="编辑 Link 与环境"
            className={`absolute -top-1.5 -right-1.5 z-30 w-4.5 h-4.5 rounded-full border flex items-center justify-center opacity-0 scale-90 group-hover:opacity-100 group-hover:scale-100 transition-all shadow-xs cursor-pointer ${
              isDarkWp
                ? 'bg-[#26231D] hover:bg-[#322D23] border-[#C6AC7A]/55 text-[#DFC695] hover:text-white'
                : 'bg-[#FFFEFC] hover:bg-[#FAF6EC] border-[#D8C7A6] text-[#8E7347] hover:border-[#B89A62] hover:text-[#221F1C]'
            } ${isDragging ? '!opacity-0 pointer-events-none' : ''}`}
          >
            <Pencil className="w-2.5 h-2.5" />
          </button>

          <div
            ref={tileRef}
            className={`tech-tile relative overflow-hidden flex items-center justify-center ${
              compact ? 'w-[50px] h-[50px] rounded-[14px]' : 'w-[58px] h-[58px] rounded-[16px]'
            } ${isDragging ? 'opacity-20 pointer-events-none' : ''}`}
          >
            <div className="hud-corners" />
            <div className="tile-hover-sheen" />

            <div className="relative z-10 icon-3d-lift">
              <BookmarkIcon
                iconType={item.iconType}
                iconValue={item.iconValue}
                accentColor={item.accentColor}
                size={compact ? 'md' : 'tile'}
              />
            </div>
          </div>
        </div>

        <div
          className={`mt-1.5 max-w-[92px] px-1 font-display font-semibold text-[11.5px] truncate leading-tight transition-colors ${
            isDragging ? 'opacity-25' : ''
          } ${isDarkWp ? 'tile-label-dark' : 'tile-label-light'}`}
        >
          {item.title}
        </div>
      </div>

      {envDockOpen && isMultiEnv && !isAnyDragging && coords && (
        <EnvHudPopover
          title={item.title}
          envs={envs}
          coords={coords}
          isDarkWp={isDarkWp}
          vividHover={vividHover}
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
