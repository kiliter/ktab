import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import {
  SortableContext,
  defaultAnimateLayoutChanges,
  rectSortingStrategy,
  useSortable,
  type AnimateLayoutChanges,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripHorizontal, Pencil, Sparkles, Trash2 } from 'lucide-react';
import {
  clampFolderCols,
  clampFolderRows,
  MAX_FOLDER_COLS,
  MAX_FOLDER_ROWS,
  MIN_FOLDER_COLS,
  MIN_FOLDER_ROWS,
} from '../hooks/actions/useFolderActions';
import type { BookmarkItem, WorkspaceFolder } from '../types';
import type { WallpaperTone } from '../utils/wallpaperTone';
import { BookmarkIcon } from './BookmarkIcon';
import { ShortcutCard } from './ShortcutCard';
export {
  FOLDER_DROPPABLE_PREFIX,
  FOLDER_SORTABLE_PREFIX,
  parseFolderDroppableId,
  parseFolderSortableId,
  toFolderDroppableId,
  toFolderSortableId,
} from '../utils/freeGrid';
import { toFolderDroppableId, toFolderSortableId } from '../utils/freeGrid';

const ANIMATE_LAYOUT_CHANGES: AnimateLayoutChanges = (args) =>
  defaultAnimateLayoutChanges({ ...args, wasDragging: true });

function buildSilksongBorderPath(w: number, h: number): {
  fullPath: string;
  cx: number;
  cy: number;
  needleHalf: number;
} {
  const cx = w / 2;
  const cy = h / 2;
  const pad = Math.min(12, Math.max(6, w * 0.08));
  const topY = 20;
  const botY = h - 16;
  const cornerR = Math.min(22, Math.max(10, (w - pad * 2) * 0.22), Math.max(10, (botY - topY) * 0.25));
  const crownSpan = Math.min(72, Math.max(16, (w - pad * 2 - cornerR * 2) * 0.44));
  const needleHalf = Math.min(82, Math.max(20, w * 0.31));
  const waistSpan = Math.min(22, Math.max(6, (botY - topY - cornerR * 2) * 0.35));
  const fullPath = [
    `M ${cx} 9`,
    `C ${cx + crownSpan * 0.42} 9, ${cx + crownSpan * 0.65} ${topY}, ${cx + crownSpan} ${topY}`,
    `L ${w - pad - cornerR} ${topY}`,
    `C ${w - pad - cornerR * 0.35} ${topY}, ${w - pad} ${topY + cornerR * 0.45}, ${w - pad} ${topY + cornerR}`,
    `L ${w - pad} ${cy - waistSpan} Q ${w - pad + 5} ${cy} ${w - pad} ${cy + waistSpan}`,
    `L ${w - pad} ${botY - cornerR}`,
    `C ${w - pad} ${botY - cornerR * 0.45}, ${w - pad - cornerR * 0.35} ${botY}, ${w - pad - cornerR} ${botY}`,
    `L ${cx + crownSpan * 0.85} ${botY}`,
    `C ${cx + crownSpan * 0.45} ${botY}, ${cx + Math.min(16, crownSpan * 0.5)} ${h - 8}, ${cx} ${h - 4.5}`,
    `C ${cx - Math.min(16, crownSpan * 0.5)} ${h - 8}, ${cx - crownSpan * 0.45} ${botY}, ${cx - crownSpan * 0.85} ${botY}`,
    `L ${pad + cornerR} ${botY}`,
    `C ${pad + cornerR * 0.35} ${botY}, ${pad} ${botY - cornerR * 0.45}, ${pad} ${botY - cornerR}`,
    `L ${pad} ${cy + waistSpan} Q ${pad - 5} ${cy} ${pad} ${cy - waistSpan}`,
    `L ${pad} ${topY + cornerR}`,
    `C ${pad} ${topY + cornerR * 0.45}, ${pad + cornerR * 0.35} ${topY}, ${pad + cornerR} ${topY}`,
    `L ${cx - crownSpan} ${topY}`,
    `C ${cx - crownSpan * 0.65} ${topY}, ${cx - crownSpan * 0.42} 9, ${cx} 9 Z`,
  ].join(' ');
  return { fullPath, cx, cy, needleHalf };
}

const SilksongBorderSvg: React.FC<{
  w: number;
  h: number;
  gradId: string;
}> = React.memo(({ w, h, gradId }) => {
  const { fullPath, cx, cy, needleHalf } = useMemo(
    () => buildSilksongBorderPath(w, h),
    [w, h]
  );

  return (
    <svg
      className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
      viewBox={`0 0 ${w} ${h}`}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--silk-irid-1)" />
          <stop offset="25%" stopColor="var(--silk-irid-2)" />
          <stop offset="50%" stopColor="var(--silk-irid-3)" />
          <stop offset="75%" stopColor="var(--silk-irid-4)" />
          <stop offset="100%" stopColor="var(--silk-irid-5)" />
        </linearGradient>
      </defs>

      <path d={fullPath} fill="none" stroke="var(--silk-main)" strokeWidth="1.25" />
      <path
        className="silk-fluid-soft"
        d={fullPath}
        fill="none"
        stroke={`url(#${gradId})`}
        strokeWidth="6"
        strokeLinecap="round"
      />
      <path
        className="silk-fluid-core"
        d={fullPath}
        fill="none"
        stroke={`url(#${gradId})`}
        strokeWidth="2.25"
        strokeLinecap="round"
      />

      {/* 四角锋锐丝之歌尖翼卷须 */}
      <g
        className="silk-wing-tl"
        stroke="var(--silk-bright)"
        strokeWidth="1.35"
        fill="none"
        strokeLinecap="round"
      >
        <path d="M 3 8 C 17 12, 28 14, 41 14 M 3 8 C 9 22, 11 33, 11 45" />
        <path d="M 10 14 C 18 18, 20 24, 14 29 C 10 32, 7 27, 10 22" strokeWidth="1" />
      </g>
      <g
        className="silk-wing-tr"
        stroke="var(--silk-bright)"
        strokeWidth="1.35"
        fill="none"
        strokeLinecap="round"
      >
        <path
          d={`M ${w - 3} 8 C ${w - 17} 12, ${w - 28} 14, ${w - 41} 14 M ${w - 3} 8 C ${w - 9} 22, ${w - 11} 33, ${w - 11} 45`}
        />
        <path
          d={`M ${w - 10} 14 C ${w - 18} 18, ${w - 20} 24, ${w - 14} 29 C ${w - 10} 32, ${w - 7} 27, ${w - 10} 22`}
          strokeWidth="1"
        />
      </g>
      <g
        className="silk-wing-bl"
        stroke="var(--silk-bright)"
        strokeWidth="1.35"
        fill="none"
        strokeLinecap="round"
      >
        <path
          d={`M 3 ${h - 8} C 17 ${h - 12}, 28 ${h - 14}, 41 ${h - 14} M 3 ${h - 8} C 9 ${h - 22}, 11 ${h - 33}, 11 ${h - 45}`}
        />
        <path
          d={`M 10 ${h - 14} C 18 ${h - 18}, 20 ${h - 24}, 14 ${h - 29} C 10 ${h - 32}, 7 ${h - 27}, 10 ${h - 22}`}
          strokeWidth="1"
        />
      </g>
      <g
        className="silk-wing-br"
        stroke="var(--silk-bright)"
        strokeWidth="1.35"
        fill="none"
        strokeLinecap="round"
      >
        <path
          d={`M ${w - 3} ${h - 8} C ${w - 17} ${h - 12}, ${w - 28} ${h - 14}, ${w - 41} ${h - 14} M ${w - 3} ${h - 8} C ${w - 9} ${h - 22}, ${w - 11} ${h - 33}, ${w - 11} ${h - 45}`}
        />
        <path
          d={`M ${w - 10} ${h - 14} C ${w - 18} ${h - 18}, ${w - 20} ${h - 24}, ${w - 14} ${h - 29} C ${w - 10} ${h - 32}, ${w - 7} ${h - 27}, ${w - 10} ${h - 22}`}
          strokeWidth="1"
        />
      </g>

      {/* 左右腰际微型纺锤尖饰 */}
      <path
        d={`M 4 ${cy} L 10 ${cy - 3.8} L 13.5 ${cy} L 10 ${cy + 3.8} Z`}
        fill="var(--silk-bright)"
      />
      <path
        d={`M ${w - 4} ${cy} L ${w - 10} ${cy - 3.8} L ${w - 13.5} ${cy} L ${w - 10} ${cy + 3.8} Z`}
        fill="var(--silk-bright)"
      />

      {/* 底部尖刺花结 */}
      <polygon
        points={`${cx},${h - 11} ${cx + 3.8},${h - 6.2} ${cx},${h - 1} ${cx - 3.8},${h - 6.2}`}
        fill="var(--silk-bright)"
      />

      {/* 顶部骨针花冠 + 绯红/香槟菱晶核 */}
      <g>
        <path
          d={`M ${cx - needleHalf} 9 L ${cx + needleHalf} 9`}
          stroke={`url(#${gradId})`}
          strokeWidth="1.25"
          strokeLinecap="round"
        />
        <circle
          cx={cx - needleHalf}
          cy={9}
          r={2.3}
          fill="none"
          stroke="var(--silk-bright)"
          strokeWidth="1.1"
        />
        <polygon
          points={`${cx + needleHalf + 6},9 ${cx + needleHalf - 2},6.8 ${cx + needleHalf},9 ${cx + needleHalf - 2},11.2`}
          fill="var(--silk-bright)"
        />
        <circle
          className="silk-crest-ring"
          cx={cx}
          cy={9}
          r={8}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="1.65"
        />
        <polygon
          points={`${cx},0.5 ${cx + 8.5},9 ${cx},17.5 ${cx - 8.5},9`}
          fill="rgba(var(--silk-veil-rgb), 0.94)"
          stroke="var(--silk-bright)"
          strokeWidth="1.25"
        />
        <polygon
          className="silk-crest-diamond"
          points={`${cx},4.2 ${cx + 4.8},9 ${cx},13.8 ${cx - 4.8},9`}
          fill="var(--silk-core)"
        />
      </g>
    </svg>
  );
});

SilksongBorderSvg.displayName = 'SilksongBorderSvg';

/** 1:1 复刻原版《丝之歌》异形织者阵盘的半透虚化跟随浮层（零矩形黑框） */
export const DragOverlayFolder: React.FC<{
  folder: WorkspaceFolder;
  items: BookmarkItem[];
  compact: boolean;
  width?: number;
  height?: number;
  wallpaperTone?: WallpaperTone;
}> = React.memo(({ folder, items, compact, width, height, wallpaperTone = 'light' }) => {
  const isDarkWp = wallpaperTone === 'dark';
  const activeCols = clampFolderCols(folder.cols);
  const activeRows = clampFolderRows(folder.rows);
  const totalSlots = Math.max(activeCols * activeRows, items.length);
  const emptyCount = Math.max(0, totalSlots - items.length);
  const overlayW = Math.max(150, Math.round(width ?? activeCols * (compact ? 74 : 84)));
  const overlayH = Math.max(130, Math.round(height ?? activeRows * (compact ? 84 : 96)));

  const isSingleRow = activeRows === 1;
  const tileCompactInside = true;

  return (
    <div
      data-wp-tone={wallpaperTone}
      data-accent={folder.accent ?? 'crimson'}
      data-resizing="true"
      style={{
        width: `${overlayW}px`,
        height: `${overlayH}px`,
        transform: 'scale(1.015)',
      }}
      className={`silksong-frame cursor-grabbing select-none relative px-3.5 flex flex-col opacity-75 ${
        isSingleRow ? 'pt-[18px] pb-[10px]' : 'pt-[20px] pb-[14px]'
      }`}
    >
      {/* 极轻柔光半透虚化底纱 */}
      <div
        className="absolute inset-[10px] pointer-events-none overflow-hidden"
        style={{
          clipPath:
            'polygon(16px 0%, calc(100% - 16px) 0%, 100% 16px, 100% calc(100% - 16px), calc(100% - 16px) 100%, 16px 100%, 0% calc(100% - 16px), 0% 16px)',
          background:
            'radial-gradient(ellipse 92% 88% at 50% 48%, rgba(var(--silk-veil-rgb), calc(var(--silk-veil-alpha) * 0.72)) 0%, rgba(var(--silk-veil-rgb), calc(var(--silk-veil-alpha) * 0.32)) 100%)',
        }}
      >
        <div className="silk-fluid-veil absolute -inset-[30%] pointer-events-none" />
      </div>

      <SilksongBorderSvg w={overlayW} h={overlayH} gradId={`silk-drag-${folder.id}`} />

      <div
        className={`relative z-10 flex items-center justify-center shrink-0 ${
          isSingleRow ? '-mt-2 mb-0.5 min-h-[16px]' : 'mb-1.5 min-h-[18px]'
        }`}
      >
        <div
          className={`inline-flex items-center gap-1.5 ${
            isSingleRow ? 'px-2 py-0.5 rounded-full border' : ''
          }`}
          style={
            isSingleRow
              ? {
                  background: 'rgba(var(--silk-veil-rgb), 0.86)',
                  borderColor: 'var(--silk-soft)',
                }
              : undefined
          }
        >
          <GripHorizontal
            className="w-3.5 h-3.5 shrink-0 opacity-80"
            style={{ color: 'var(--silk-main)' }}
          />
          <span
            className="font-display text-xs font-semibold tracking-[0.12em] truncate max-w-[128px]"
            style={{ color: 'var(--silk-ink)' }}
          >
            {folder.title}
          </span>
        </div>
      </div>

      <div
        className="relative z-10 flex-1 min-h-0 overflow-hidden grid gap-x-1.5 gap-y-1.5 justify-items-center content-start"
        style={{
          gridTemplateColumns: `repeat(${activeCols}, minmax(0, 1fr))`,
        }}
      >
        {items.slice(0, activeCols * activeRows).map((bm) => (
          <div key={bm.id} className="flex flex-col items-center text-center">
            <div
              className={`tech-tile relative overflow-hidden flex items-center justify-center ${
                tileCompactInside
                  ? 'w-[48px] h-[48px] rounded-[13px]'
                  : 'w-[58px] h-[58px] rounded-[16px]'
              }`}
            >
              <div className="hud-corners" />
              <div className="relative z-10">
                <BookmarkIcon
                  iconType={bm.iconType}
                  iconValue={bm.iconValue}
                  accentColor={bm.accentColor}
                  size="md"
                />
              </div>
            </div>
            <div
              className={`mt-1 max-w-[66px] px-1 font-display font-semibold text-[11px] truncate leading-tight ${
                isDarkWp ? 'tile-label-dark' : 'tile-label-light'
              }`}
            >
              {bm.title}
            </div>
          </div>
        ))}

        {Array.from({ length: emptyCount }).map((_, idx) => (
          <div key={`ov-slot-${idx}`} className="flex flex-col items-center">
            <div className="silksong-empty-slot w-[48px] h-[48px] rounded-[13px] flex items-center justify-center">
              <span
                className="w-1.5 h-1.5 rotate-45 inline-block"
                style={{ background: 'var(--silk-soft)' }}
              />
            </div>
            <span className="mt-1 text-[11px] opacity-0 select-none leading-tight">-</span>
          </div>
        ))}
      </div>
    </div>
  );
});

DragOverlayFolder.displayName = 'DragOverlayFolder';

interface Props {
  folder: WorkspaceFolder;
  items: BookmarkItem[];
  maxGridCols: number;
  gridCol?: number;
  gridRow?: number;
  compact: boolean;
  vividHover: boolean;
  wallpaperTone: WallpaperTone;
  isAnyDragging: boolean;
  isDropTarget: boolean;
  waveClass?: string;
  waveDelayMs?: number;
  onEditItem: (item: BookmarkItem) => void;
  onLaunchItem: (title: string, url: string, badge?: string) => void;
  onTileContextMenu: (e: React.MouseEvent, item: BookmarkItem) => void;
  onRenameFolder: (folderId: string, nextTitle: string) => void;
  onResizeFolder: (
    folderId: string,
    cols: number,
    rows: number,
    maxColsOverride?: number
  ) => void;
  onToggleAccent: (folderId: string) => void;
  onDeleteFolder: (folderId: string) => void;
  onQuickAddNode: (folderId: string) => void;
}

interface FrameSize {
  width: number;
  height: number;
}

const SilkFolderFrameInner: React.FC<Props> = ({
  folder,
  items,
  maxGridCols,
  gridCol,
  gridRow,
  compact,
  vividHover,
  wallpaperTone,
  isAnyDragging,
  isDropTarget,
  waveClass = '',
  waveDelayMs = 0,
  onEditItem,
  onLaunchItem,
  onTileContextMenu,
  onRenameFolder,
  onResizeFolder,
  onToggleAccent,
  onDeleteFolder,
  onQuickAddNode,
}) => {
  const sortableId = toFolderSortableId(folder.id);
  const droppableId = toFolderDroppableId(folder.id);

  const {
    attributes: sortableAttributes,
    listeners: sortableListeners,
    setNodeRef: setSortableNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: sortableId,
    animateLayoutChanges: ANIMATE_LAYOUT_CHANGES,
  });

  const { setNodeRef: setDroppableNodeRef, isOver } = useDroppable({
    id: droppableId,
    disabled: isDragging,
  });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const pointerPosRef = useRef<{ clientX: number; clientY: number }>({
    clientX: 0,
    clientY: 0,
  });
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const resizeCleanupRef = useRef<(() => void) | null>(null);

  const [size, setSize] = useState<FrameSize>({ width: 320, height: 340 });
  const [previewDims, setPreviewDims] = useState<{ cols: number; rows: number } | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(folder.title);

  const activeCols = previewDims ? previewDims.cols : clampFolderCols(folder.cols);
  const activeRows = previewDims ? previewDims.rows : clampFolderRows(folder.rows);
  const effectiveColSpan = Math.max(1, Math.min(activeCols, maxGridCols));
  const isResizing = previewDims !== null;
  const dropHighlighted = !isDragging && (isDropTarget || (isOver && isAnyDragging));

  const setOuterRef = useCallback(
    (node: HTMLDivElement | null) => {
      setSortableNodeRef(node);
    },
    [setSortableNodeRef]
  );

  const setInnerRef = useCallback(
    (node: HTMLDivElement | null) => {
      setDroppableNodeRef(node);
      containerRef.current = node;
    },
    [setDroppableNodeRef]
  );

  useEffect(() => {
    setTitleDraft(folder.title);
  }, [folder.title]);

  useEffect(() => {
    if (editingTitle) {
      titleInputRef.current?.focus();
      titleInputRef.current?.select();
    }
  }, [editingTitle]);

  useEffect(() => {
    const el = surfaceRef.current ?? containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const w = Math.max(82, Math.round(el.offsetWidth));
      const h = Math.max(82, Math.round(el.offsetHeight));
      setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(
    () => () => {
      resizeCleanupRef.current?.();
      resizeCleanupRef.current = null;
    },
    []
  );

  const itemIds = useMemo(() => items.map((b) => b.id), [items]);
  const totalSlots = Math.max(activeCols * activeRows, items.length);
  const emptyCount = Math.max(0, totalSlots - items.length);

  const cancelPendingRaf = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const resetTilt = useCallback(() => {
    cancelPendingRaf();
    rectRef.current = null;
    const surface = surfaceRef.current;
    if (surface) {
      delete surface.dataset.tracking;
      surface.style.transform = '';
    }
  }, [cancelPendingRaf]);

  useEffect(() => cancelPendingRaf, [cancelPendingRaf]);

  useEffect(() => {
    if (isDragging || isAnyDragging || isResizing) {
      resetTilt();
    }
  }, [isDragging, isAnyDragging, isResizing, resetTilt]);

  const handleSurfaceMouseEnter = useCallback(() => {
    if (isDragging || isAnyDragging || isResizing) return;
    rectRef.current = containerRef.current?.getBoundingClientRect() ?? null;
  }, [isDragging, isAnyDragging, isResizing]);

  const handleSurfaceMouseMove = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if (isDragging || isAnyDragging || isResizing) return;
      // 排除已 Portal 到 document.body 的内部 EnvHudPopover 合成冒泡事件
      if (!containerRef.current?.contains(e.target as Node)) return;
      if (!rectRef.current) {
        rectRef.current = containerRef.current.getBoundingClientRect();
      }
      pointerPosRef.current.clientX = e.clientX;
      pointerPosRef.current.clientY = e.clientY;

      if (rafIdRef.current !== null) return;
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null;
        const el = surfaceRef.current;
        const rect = rectRef.current;
        if (!el || !rect) return;

        if (el.dataset.tracking !== 'true') {
          el.dataset.tracking = 'true';
        }

        const x = Math.max(0, Math.min(rect.width, pointerPosRef.current.clientX - rect.left));
        const y = Math.max(0, Math.min(rect.height, pointerPosRef.current.clientY - rect.top));
        el.style.setProperty('--mx', `${x}px`);
        el.style.setProperty('--my', `${y}px`);

        const px = rect.width > 0 ? x / rect.width : 0.5;
        const py = rect.height > 0 ? y / rect.height : 0.5;
        const tiltMax = vividHover ? 5.2 : 3;
        const liftY = vividHover ? -3.5 : -1.8;
        const scaleVal = vividHover ? 1.015 : 1.008;
        const rotY = (px - 0.5) * tiltMax * 2;
        const rotX = (0.5 - py) * tiltMax * 2;
        el.style.transform = `perspective(860px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) translateY(${liftY}px) scale(${scaleVal})`;
      });
    },
    [isDragging, isAnyDragging, isResizing, vividHover]
  );

  // 允许按住阵盘标题栏/边框/空白处像普通图标一样拖动整个阵盘；点击内部卡片或按钮时不拦截
  const handleFolderPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (editingTitle || isResizing) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          '[data-ktab-tile="true"], [data-no-folder-drag="true"], input, textarea'
        )
      ) {
        return;
      }
      sortableListeners?.onPointerDown?.(e);
    },
    [editingTitle, isResizing, sortableListeners]
  );

  const handleResizePointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      resizeCleanupRef.current?.();

      const startX = e.clientX;
      const startY = e.clientY;
      const baseCols = clampFolderCols(folder.cols);
      const baseRows = clampFolderRows(folder.rows);
      const hostEl = surfaceRef.current ?? containerRef.current;
      const cellStepX =
        hostEl && baseCols > 0
          ? Math.max(56, Math.round(hostEl.offsetWidth / baseCols))
          : compact
          ? 74
          : 84;
      const cellStepY =
        hostEl && baseRows > 0
          ? Math.max(72, Math.round(hostEl.offsetHeight / baseRows))
          : compact
          ? 96
          : 108;

      let latestCols = baseCols;
      let latestRows = baseRows;
      setPreviewDims({ cols: baseCols, rows: baseRows });

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const nextCols = clampFolderCols(baseCols + Math.round(dx / cellStepX));
        const nextRows = clampFolderRows(baseRows + Math.round(dy / cellStepY));
        if (nextCols !== latestCols || nextRows !== latestRows) {
          latestCols = nextCols;
          latestRows = nextRows;
          setPreviewDims({ cols: nextCols, rows: nextRows });
        }
      };

      const cleanupListeners = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        if (resizeCleanupRef.current === cleanupListeners) {
          resizeCleanupRef.current = null;
        }
      };

      function onUp() {
        cleanupListeners();
        setPreviewDims(null);
        if (latestCols !== baseCols || latestRows !== baseRows) {
          onResizeFolder(folder.id, latestCols, latestRows, maxGridCols);
        }
      }

      resizeCleanupRef.current = cleanupListeners;
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [folder.id, folder.cols, folder.rows, compact, maxGridCols, onResizeFolder]
  );

  const commitTitle = useCallback(() => {
    setEditingTitle(false);
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== folder.title) {
      onRenameFolder(folder.id, trimmed);
    } else {
      setTitleDraft(folder.title);
    }
  }, [titleDraft, folder.id, folder.title, onRenameFolder]);

  const { width: w, height: h } = size;
  const gradId = `silk-irid-${folder.id}`;

  const clampedGridCol =
    gridCol !== undefined
      ? Math.max(0, Math.min(gridCol, Math.max(0, maxGridCols - effectiveColSpan)))
      : undefined;

  const outerStyle: React.CSSProperties = {
    gridColumn:
      clampedGridCol !== undefined
        ? `${clampedGridCol + 1} / span ${effectiveColSpan}`
        : `span ${effectiveColSpan} / span ${effectiveColSpan}`,
    gridRow:
      gridRow !== undefined
        ? `${gridRow + 1} / span ${activeRows}`
        : `span ${activeRows} / span ${activeRows}`,
    transform: gridCol !== undefined ? undefined : CSS.Translate.toString(transform),
    transition: gridCol !== undefined ? undefined : transition ?? undefined,
    zIndex: isDragging ? 25 : isResizing ? 35 : 2,
    '--tile-delay': `${waveDelayMs}ms`,
  } as React.CSSProperties;

  const isSingleRow = activeRows === 1;

  return (
    <div
      ref={setOuterRef}
      data-folder-frame-id={folder.id}
      style={outerStyle}
      className={`min-w-0 w-full h-full ${waveClass}`}
    >
      <section
        ref={setInnerRef}
        {...sortableAttributes}
        onPointerDown={handleFolderPointerDown}
        onKeyDown={(e) => {
          sortableListeners?.onKeyDown?.(e);
        }}
        onMouseEnter={handleSurfaceMouseEnter}
        onMouseMove={handleSurfaceMouseMove}
        onMouseLeave={resetTilt}
        data-accent={folder.accent ?? 'crimson'}
        data-drop-over={dropHighlighted ? 'true' : 'false'}
        data-resizing={isResizing ? 'true' : 'false'}
        className={`silksong-frame group/folder relative w-full h-full cursor-grab active:cursor-grabbing touch-none ${
          isDragging ? 'opacity-20' : ''
        }`}
      >
        {/* 内层 3D 物理倾斜视觉体（严格锁定 h-full 贴合 span R 轨道高，绝不撑歪桌面等高行！） */}
        <div
          ref={surfaceRef}
          className={`silksong-surface relative w-full h-full px-3.5 flex flex-col ${
            isSingleRow ? 'pt-[16px] pb-[8px]' : 'pt-[20px] pb-[14px]'
          }`}
        >
          {/* 柔光底纱 + 流动对角菱格暗纹 + 虹彩琉璃流光 + 游标 24K 聚光 + 对角扫光光刃（0 backdrop-filter） */}
          <div
            className="silksong-veil-clip absolute inset-[10px] pointer-events-none overflow-hidden"
            style={{
              clipPath:
                'polygon(16px 0%, calc(100% - 16px) 0%, 100% 16px, 100% calc(100% - 16px), calc(100% - 16px) 100%, 16px 100%, 0% calc(100% - 16px), 0% 16px)',
              background:
                'radial-gradient(ellipse 92% 88% at 50% 48%, rgba(var(--silk-veil-rgb), var(--silk-veil-alpha)) 0%, rgba(var(--silk-veil-rgb), calc(var(--silk-veil-alpha) * 0.46)) 100%)',
            }}
          >
            <div className="silk-fluid-veil absolute -inset-[30%] pointer-events-none" />
            <div className="silksong-cursor-glow absolute inset-0 pointer-events-none" />
            <div className="tile-hover-sheen" />
          </div>

          {/* 1:1 动态像素重绘《丝之歌》织者异形轮廓 + 双层棱镜虹彩流体光轨 */}
          <SilksongBorderSvg w={w} h={h} gradId={gradId} />

        {/* 顶部标题栏：支持直接按住拖动整个文件夹 + 双击/点铅笔行内重命名 + 悬停微操作 */}
        <div
          title="按住拖动文件夹位置 · 双击标题重命名"
          className={`relative z-10 flex items-center justify-center shrink-0 ${
            isSingleRow ? '-mt-2 mb-0.5 min-h-[16px]' : 'mb-1.5 min-h-[18px]'
          }`}
        >
          <div
            className={`inline-flex items-center gap-1.5 ${
              isSingleRow && !editingTitle ? 'px-2 py-0.5 rounded-full border' : ''
            }`}
            style={
              isSingleRow && !editingTitle
                ? {
                    background: 'rgba(var(--silk-veil-rgb), 0.86)',
                    borderColor: 'var(--silk-soft)',
                  }
                : undefined
            }
          >
            <GripHorizontal
              className="w-3.5 h-3.5 shrink-0 opacity-45 group-hover/folder:opacity-90 transition-opacity"
              style={{ color: 'var(--silk-main)' }}
            />

            {editingTitle ? (
              <input
                ref={titleInputRef}
                value={titleDraft}
                maxLength={32}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    commitTitle();
                  }
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    setTitleDraft(folder.title);
                    setEditingTitle(false);
                  }
                }}
                className="w-24 text-center text-xs font-semibold rounded-md px-1.5 py-0.5 outline-none"
                style={{
                  color: 'var(--silk-ink)',
                  background: 'rgba(var(--silk-veil-rgb), 0.88)',
                  border: '1px solid var(--silk-bright)',
                }}
              />
            ) : (
              <span
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingTitle(true);
                }}
                className="font-display text-xs font-semibold tracking-[0.12em] truncate max-w-[128px]"
                style={{ color: 'var(--silk-ink)' }}
              >
                {folder.title}
              </span>
            )}
          </div>

          {/* 右上悬停工具按钮：重命名 / 切换核色 / 解散文件夹 */}
          <div className="absolute right-0 top-1/2 -translate-y-1/2 flex items-center gap-1 opacity-0 group-hover/folder:opacity-100 focus-within:opacity-100 transition-opacity">
            <button
              type="button"
              data-no-folder-drag="true"
              onClick={(e) => {
                e.stopPropagation();
                setEditingTitle(true);
              }}
              title="重命名文件夹"
              className="w-5 h-5 rounded-md flex items-center justify-center cursor-pointer transition-transform hover:scale-110"
              style={{
                color: 'var(--silk-main)',
                background: 'rgba(var(--silk-veil-rgb), 0.84)',
                border: '1px solid var(--silk-soft)',
              }}
            >
              <Pencil className="w-2.5 h-2.5" />
            </button>
            <button
              type="button"
              data-no-folder-drag="true"
              onClick={(e) => {
                e.stopPropagation();
                onToggleAccent(folder.id);
              }}
              title="切换顶冠菱核色（绯红丝核 / 纯香槟金）"
              className="w-5 h-5 rounded-md flex items-center justify-center cursor-pointer transition-transform hover:scale-110"
              style={{
                color: 'var(--silk-main)',
                background: 'rgba(var(--silk-veil-rgb), 0.84)',
                border: '1px solid var(--silk-soft)',
              }}
            >
              <Sparkles className="w-3 h-3" />
            </button>
            <button
              type="button"
              data-no-folder-drag="true"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteFolder(folder.id);
              }}
              title="解散文件夹（内部 Link 保留回归桌面）"
              className="w-5 h-5 rounded-md flex items-center justify-center cursor-pointer transition-transform hover:scale-110 hover:text-rose-500"
              style={{
                color: 'var(--silk-meta)',
                background: 'rgba(var(--silk-veil-rgb), 0.84)',
                border: '1px solid var(--silk-soft)',
              }}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* 内部平铺网格（严格锁定在文件夹内可独立滚动，绝不穿边或撑歪主桌面行高） */}
        <SortableContext items={itemIds} strategy={rectSortingStrategy}>
          <div
            className="relative z-10 flex-1 min-h-0 overflow-y-auto overflow-x-hidden ktab-scroll grid gap-x-1.5 gap-y-1.5 justify-items-center content-start pt-0.5 pb-1"
            style={{
              gridTemplateColumns: `repeat(${activeCols}, minmax(0, 1fr))`,
            }}
          >
            {items.map((item) => (
              <ShortcutCard
                key={item.id}
                item={item}
                compact
                vividHover={vividHover}
                wallpaperTone={wallpaperTone}
                isAnyDragging={isAnyDragging}
                onEdit={onEditItem}
                onLaunch={onLaunchItem}
                onTileContextMenu={onTileContextMenu}
              />
            ))}

            {Array.from({ length: emptyCount }).map((_, idx) => (
              <div key={`slot-${idx}`} className="flex flex-col items-center">
                <button
                  type="button"
                  data-no-folder-drag="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    onQuickAddNode(folder.id);
                  }}
                  title="拖入 Link 至此文件夹，或点击添加 Link"
                  className="silksong-empty-slot w-[50px] h-[50px] rounded-[14px] flex items-center justify-center cursor-pointer"
                >
                  <span
                    className="w-1.5 h-1.5 rotate-45 inline-block"
                    style={{ background: 'var(--silk-soft)' }}
                  />
                </button>
                <span className="mt-1 text-[11px] opacity-0 select-none leading-tight">-</span>
              </div>
            ))}
          </div>
        </SortableContext>

        {/* 右下角动态尺寸拖拉手柄（2×1 ~ 6×6） */}
        <button
          type="button"
          data-no-folder-drag="true"
          onPointerDown={handleResizePointerDown}
          aria-label={`拖拉调整文件夹尺寸（${MIN_FOLDER_COLS}~${MAX_FOLDER_COLS} 列 × ${MIN_FOLDER_ROWS}~${MAX_FOLDER_ROWS} 行）`}
          title={`按住拖拉改变文件夹尺寸（${MIN_FOLDER_COLS}~${MAX_FOLDER_COLS} 列 × ${MIN_FOLDER_ROWS}~${MAX_FOLDER_ROWS} 行）`}
          className="absolute right-[5px] bottom-[5px] z-30 w-6 h-6 rounded-full flex items-center justify-center cursor-nwse-resize opacity-75 group-hover/folder:opacity-100 transition-all hover:scale-125"
          style={{
            background: 'rgba(var(--silk-veil-rgb), 0.92)',
            border: '1.5px solid var(--silk-bright)',
            color: 'var(--silk-main)',
            boxShadow: '0 2px 8px rgba(0, 0, 0, 0.16)',
          }}
        >
          <svg
            className="w-3 h-3"
            viewBox="0 0 12 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          >
            <path d="M7.5 10.5L10.5 7.5M4 10.5L10.5 4" />
          </svg>
        </button>
        </div>
      </section>
    </div>
  );
};

export const SilkFolderFrame = React.memo(SilkFolderFrameInner);
SilkFolderFrame.displayName = 'SilkFolderFrame';
