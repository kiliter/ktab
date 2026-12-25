import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import {
  MAX_FOLDER_COLS,
  MAX_FOLDER_ROWS,
  MIN_FOLDER_COLS,
  MIN_FOLDER_ROWS,
} from '../hooks/actions/useFolderActions';
import type { FolderAccentStyle } from '../types';
import { ModalShell } from './ui/ModalShell';

interface Props {
  open: boolean;
  defaultTitle: string;
  onClose: () => void;
  onCreate: (title: string, cols: number, rows: number, accent: FolderAccentStyle) => void;
}

interface PresetOption {
  label: string;
  rows: number;
  cols: number;
}

const SIZE_PRESETS: PresetOption[] = [
  { label: '1×4', rows: 1, cols: 4 },
  { label: '2×4', rows: 2, cols: 4 },
  { label: '3×4', rows: 3, cols: 4 },
  { label: '4×4', rows: 4, cols: 4 },
  { label: '2×2', rows: 2, cols: 2 },
  { label: '2×6', rows: 2, cols: 6 },
];

interface GridCoord {
  row: number;
  col: number;
}

export const CreateFolderModal: React.FC<Props> = ({
  open,
  defaultTitle,
  onClose,
  onCreate,
}) => {
  const [title, setTitle] = useState(defaultTitle);
  const [selectedRows, setSelectedRows] = useState(2);
  const [selectedCols, setSelectedCols] = useState(4);
  const [accent, setAccent] = useState<FolderAccentStyle>('crimson');

  // 网格拖拽框选状态（支持按住拖选任意区域，也支持单击直接选中 1..row × 1..col）
  const [dragAnchor, setDragAnchor] = useState<GridCoord | null>(null);
  const [dragCurrent, setDragCurrent] = useState<GridCoord | null>(null);
  const [hoverCell, setHoverCell] = useState<GridCoord | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setTitle('');
    setSelectedRows(2);
    setSelectedCols(4);
    setAccent('crimson');
    setDragAnchor(null);
    setDragCurrent(null);
    setHoverCell(null);
  }, [open, defaultTitle]);

  // 正在拖拽框选时监听全局 pointerup 提交选区尺寸
  useEffect(() => {
    if (!dragAnchor) return;
    const handlePointerUp = () => {
      const end = dragCurrent ?? dragAnchor;
      const isSingleClick = end.row === dragAnchor.row && end.col === dragAnchor.col;
      const nextRows = isSingleClick
        ? end.row
        : Math.abs(end.row - dragAnchor.row) + 1;
      const nextCols = isSingleClick
        ? end.col
        : Math.abs(end.col - dragAnchor.col) + 1;
      setSelectedRows(Math.max(MIN_FOLDER_ROWS, Math.min(MAX_FOLDER_ROWS, nextRows)));
      setSelectedCols(Math.max(MIN_FOLDER_COLS, Math.min(MAX_FOLDER_COLS, nextCols)));
      setDragAnchor(null);
      setDragCurrent(null);
    };
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [dragAnchor, dragCurrent]);

  const handleSubmit = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault();
      onCreate(title.trim() || defaultTitle, selectedCols, selectedRows, accent);
      onClose();
    },
    [title, defaultTitle, selectedCols, selectedRows, accent, onCreate, onClose]
  );

  if (!open) return null;

  // 计算当前高亮范围（拖拽框选中显示实际框选矩形；否则展示已锁定选区，悬停时给柔和预览）
  const isDragSelecting = dragAnchor !== null;
  const dragMinRow = dragAnchor
    ? Math.min(dragAnchor.row, (dragCurrent ?? dragAnchor).row)
    : 1;
  const dragMaxRow = dragAnchor
    ? Math.max(dragAnchor.row, (dragCurrent ?? dragAnchor).row)
    : selectedRows;
  const dragMinCol = dragAnchor
    ? Math.min(dragAnchor.col, (dragCurrent ?? dragAnchor).col)
    : 1;
  const dragMaxCol = dragAnchor
    ? Math.max(dragAnchor.col, (dragCurrent ?? dragAnchor).col)
    : selectedCols;

  const liveRows = isDragSelecting
    ? dragMaxRow - dragMinRow + 1
    : selectedRows;
  const liveCols = isDragSelecting
    ? dragMaxCol - dragMinCol + 1
    : selectedCols;

  const coreColor = accent === 'crimson' ? '#BC4752' : '#C79A46';

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      panelClassName="w-full max-w-[468px] max-h-[90vh]"
      header={
        <div className="px-5 py-4 border-b border-[#C89E42]/25 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {/* 《丝之歌》大黄蜂双角冠 + 缠丝线轴香槟骨雕纹章 */}
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#FFFDF9] to-[#F5ECDC] ring-1 ring-[#C8A462]/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.92)] flex items-center justify-center shrink-0">
              <svg className="w-5 h-5 overflow-visible" viewBox="0 0 24 22" aria-hidden="true">
                <defs>
                  <linearGradient id="ktab-create-crest-bone" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#BE9B5E" />
                    <stop offset="48%" stopColor="#9A7840" />
                    <stop offset="100%" stopColor="#7D5F2D" />
                  </linearGradient>
                </defs>
                <path
                  fill="url(#ktab-create-crest-bone)"
                  stroke="#FFFDF7"
                  strokeWidth="0.55"
                  paintOrder="stroke fill"
                  fillRule="evenodd"
                  d="M 12 20.4 L 10.3 18.2 C 5.8 17.2, 3.6 13.0, 4.8 8.2 C 5.4 5.4, 7.2 2.8, 9.5 1.0 C 8.6 4.2, 9.2 6.6, 12 6.6 C 14.8 6.6, 15.4 4.2, 14.5 1.0 C 16.8 2.8, 18.6 5.4, 19.2 8.2 C 20.4 13.0, 18.2 17.2, 13.7 18.2 Z M 12 16.5 C 14.6 16.5, 16.6 14.5, 16.6 11.8 C 16.6 9.1, 14.6 7.1, 12 7.1 C 9.4 7.1, 7.4 9.1, 7.4 11.8 C 7.4 14.5, 9.4 16.5, 12 16.5 Z"
                />
                <circle cx="12" cy="11.8" r="3.4" fill={coreColor} />
                <path
                  d="M 9.5 10.7 Q 12 9.4 14.5 10.9 M 9.4 12.6 Q 12 11.4 14.6 12.8"
                  fill="none"
                  stroke="#FFFDF9"
                  strokeWidth="0.7"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <div>
              <h2 className="font-display text-sm font-bold text-[#1C1917] tracking-tight">
                新建文件夹
              </h2>
              <p className="text-[11px] text-[#786852]">
                哥特镂空骨雕阵盘 · 拖拽框选或点选快捷尺寸
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-[#786852] hover:bg-[#EFE4CF]/70 hover:text-[#1C1917] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      }
      footer={
        <div className="px-5 py-3.5 border-t border-[#C89E42]/25 flex items-center justify-between gap-3 bg-[#FAF5EB]/70">
          <div className="text-[11px] text-[#786852]">
            已选{' '}
            <span className="font-mono-tech font-bold text-[#8E6A28]">
              {liveRows}×{liveCols}
            </span>
            （{liveRows} 行 {liveCols} 列 · {liveRows * liveCols} 格）
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-xl text-xs font-medium text-[#5C4E3A] hover:bg-[#EFE4CF]/75 transition-colors cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => handleSubmit()}
              className="codex-fast-btn px-4 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
            >
              创建文件夹
            </button>
          </div>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="p-5 space-y-5">
        {/* 1. 自定义文件夹名称 + 缠丝线轴核色 */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="ktab-folder-name-input"
              className="text-xs font-semibold text-[#3C3326]"
            >
              文件夹名称
            </label>
            <div className="flex items-center gap-1 text-[11px]">
              <button
                type="button"
                onClick={() => setAccent('crimson')}
                className={`px-2 py-0.5 rounded-full border flex items-center gap-1 transition-colors cursor-pointer ${
                  accent === 'crimson'
                    ? 'border-[#B83336]/65 bg-[#B83336]/10 text-[#8F2426] font-semibold'
                    : 'border-[#DDD0B6] text-[#786852] hover:border-[#B89A62]'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#D94B58] inline-block" />
                绯红丝核
              </button>
              <button
                type="button"
                onClick={() => setAccent('pure-gold')}
                className={`px-2 py-0.5 rounded-full border flex items-center gap-1 transition-colors cursor-pointer ${
                  accent === 'pure-gold'
                    ? 'border-[#B89A62] bg-[#C89E42]/15 text-[#7A5B22] font-semibold'
                    : 'border-[#DDD0B6] text-[#786852] hover:border-[#B89A62]'
                }`}
              >
                <Sparkles className="w-2.5 h-2.5 text-[#B89A62]" />
                纯香槟金
              </button>
            </div>
          </div>

          <input
            id="ktab-folder-name-input"
            ref={inputRef}
            type="text"
            value={title}
            maxLength={32}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={`留空默认「${defaultTitle}」，如：AI 工具 / 研发运维`}
            className="w-full px-3.5 py-2 rounded-xl text-xs font-medium text-[#1C1917] placeholder:text-[#9C8D76] bg-white border border-[#DCCEB2] focus:border-[#B89A62] focus:ring-2 focus:ring-[#D4AF37]/20 outline-none transition-all"
          />
        </div>

        {/* 2. 快捷预设尺寸按钮（1×4 / 2×4 / 3×4 / 4×4 / 2×2 / 2×6） */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#3C3326]">快捷尺寸</span>
            <span className="text-[10.5px] text-[#8E7D65]">行 × 列</span>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
            {SIZE_PRESETS.map((preset) => {
              const isActive =
                !isDragSelecting &&
                selectedRows === preset.rows &&
                selectedCols === preset.cols;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setSelectedRows(preset.rows);
                    setSelectedCols(preset.cols);
                  }}
                  className={`px-2 py-1.5 rounded-xl border text-xs font-mono-tech font-semibold flex flex-col items-center gap-1 transition-all cursor-pointer ${
                    isActive
                      ? 'bg-gradient-to-br from-[#FAF2E1] to-[#EFE1C4] text-[#5C4728] border-[#B89454] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_2px_6px_-2px_rgba(142,115,71,0.22)]'
                      : 'bg-white/85 text-[#5C4A2C] border-[#DDD0B6] hover:border-[#B89A62] hover:bg-[#FAF4E6]'
                  }`}
                >
                  {/* 迷你形状缩略点阵，直观区分横排/方阵 */}
                  <div
                    className="grid gap-[1.5px]"
                    style={{
                      gridTemplateColumns: `repeat(${preset.cols}, 4px)`,
                    }}
                  >
                    {Array.from({ length: preset.rows * preset.cols }).map((_, idx) => (
                      <span
                        key={idx}
                        className={`w-[4px] h-[4px] rounded-[1px] ${
                          isActive ? 'bg-[#9A7840]' : 'bg-[#C7AC78]/65'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-[11px] leading-none">{preset.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. 6×6 拖拽区域网格选择器（带斜对角《丝之歌》哥特骨爪实时框选预览） */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#3C3326]">
              网格拖拽框选（1~6 行 × 1~6 列）
            </span>
            <span className="font-mono-tech text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#FAF4E6] border border-[#D8C5A0] text-[#8E6A28]">
              {liveRows} × {liveCols}
            </span>
          </div>

          <div
            onMouseLeave={() => setHoverCell(null)}
            className="select-none touch-none p-4 rounded-2xl border border-[#DCCEB2] bg-gradient-to-br from-white via-[#FFFDF8] to-[#F7F0E2] flex flex-col items-center"
          >
            <div className="grid grid-cols-6 gap-2">
              {Array.from({ length: MAX_FOLDER_ROWS }).map((_, rIdx) => {
                const row = rIdx + 1;
                return Array.from({ length: MAX_FOLDER_COLS }).map((__, cIdx) => {
                  const col = cIdx + 1;
                  const inSelection =
                    row >= dragMinRow &&
                    row <= dragMaxRow &&
                    col >= dragMinCol &&
                    col <= dragMaxCol;
                  const isTopLeftCorner =
                    inSelection && row === dragMinRow && col === dragMinCol;
                  const isBottomRightCorner =
                    inSelection && row === dragMaxRow && col === dragMaxCol;
                  const inHoverPreview =
                    !isDragSelecting &&
                    hoverCell !== null &&
                    row <= hoverCell.row &&
                    col <= hoverCell.col;

                  return (
                    <div
                      key={`${row}-${col}`}
                      role="button"
                      tabIndex={0}
                      aria-label={`选择 ${row} 行 ${col} 列`}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        setDragAnchor({ row, col });
                        setDragCurrent({ row, col });
                      }}
                      onPointerEnter={() => {
                        setHoverCell({ row, col });
                        if (dragAnchor) {
                          setDragCurrent({ row, col });
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedRows(row);
                          setSelectedCols(col);
                        }
                      }}
                      className={`w-10 h-10 rounded-xl border transition-all duration-100 cursor-crosshair flex items-center justify-center relative ${
                        inSelection
                          ? 'border-[#B89454]/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.88)]'
                          : inHoverPreview
                          ? 'border-[#C8A462]/75 bg-[#F5EAD2]/65'
                          : 'border-[#E2D6BE] bg-white/85 hover:border-[#C8A462]'
                      }`}
                      style={
                        inSelection
                          ? {
                              background:
                                accent === 'crimson'
                                  ? 'linear-gradient(140deg, rgba(255, 252, 244, 0.92) 0%, rgba(188, 71, 82, 0.1) 52%, rgba(190, 155, 94, 0.24) 100%)'
                                  : 'linear-gradient(140deg, rgba(255, 252, 244, 0.92) 0%, rgba(199, 154, 70, 0.18) 55%, rgba(229, 207, 163, 0.3) 100%)',
                            }
                          : undefined
                      }
                    >
                      {/* 选区左上香槟古铜主骨棘微饰 */}
                      {isTopLeftCorner && (
                        <svg
                          className="w-4 h-4 absolute -top-[3px] -left-[3px] pointer-events-none"
                          viewBox="0 0 20 20"
                          aria-hidden="true"
                        >
                          <defs>
                            <linearGradient
                              id="ktab-create-tl-bone"
                              x1="0%"
                              y1="0%"
                              x2="96%"
                              y2="96%"
                            >
                              <stop offset="0%" stopColor="#BE9B5E" />
                              <stop offset="46%" stopColor="#9A7840" />
                              <stop offset="100%" stopColor="#7D5F2D" />
                            </linearGradient>
                          </defs>
                          <path
                            fill="url(#ktab-create-tl-bone)"
                            stroke="#FFFDF7"
                            strokeWidth="0.65"
                            paintOrder="stroke fill"
                            fillRule="evenodd"
                            d="M0.8 0.8C5.2 1.8 10.5 3.4 19.2 3.8C12.0 4.8 7.2 5.6 5.5 7.3C3.8 9.0 4.8 12.0 3.8 19.2C3.4 10.5 1.8 5.2 0.8 0.8ZM3.5 3.5C5.4 3.8 6.8 5.1 7.0 7.0C5.1 6.8 3.8 5.4 3.5 3.5Z"
                          />
                        </svg>
                      )}

                      {/* 选区右下香槟古铜骨爪微饰 */}
                      {isBottomRightCorner && (
                        <svg
                          className="w-4 h-4 absolute -bottom-[3px] -right-[3px] pointer-events-none"
                          viewBox="0 0 20 20"
                          aria-hidden="true"
                        >
                          <defs>
                            <linearGradient
                              id="ktab-create-br-bone"
                              x1="100%"
                              y1="100%"
                              x2="4%"
                              y2="4%"
                            >
                              <stop offset="0%" stopColor="#BE9B5E" />
                              <stop offset="46%" stopColor="#9A7840" />
                              <stop offset="100%" stopColor="#7D5F2D" />
                            </linearGradient>
                          </defs>
                          <path
                            fill="url(#ktab-create-br-bone)"
                            stroke="#FFFDF7"
                            strokeWidth="0.65"
                            paintOrder="stroke fill"
                            fillRule="evenodd"
                            d="M19.2 19.2C14.8 18.2 9.5 16.6 0.8 16.2C8.0 15.2 12.8 14.4 14.5 12.7C16.2 11.0 15.2 8.0 16.2 0.8C16.6 9.5 18.2 14.8 19.2 19.2ZM16.5 16.5C14.6 16.2 13.2 14.9 13.0 13.0C14.9 13.2 16.2 14.6 16.5 16.5Z"
                          />
                        </svg>
                      )}

                      <span
                        className={`w-1.5 h-1.5 rotate-45 transition-transform ${
                          inSelection
                            ? 'scale-110'
                            : inHoverPreview
                            ? 'bg-[#C8A462]/80'
                            : 'bg-[#D8C9AC]/60'
                        }`}
                        style={
                          inSelection
                            ? {
                                backgroundColor:
                                  accent === 'crimson' ? '#BC4752' : '#B58938',
                              }
                            : undefined
                        }
                      />
                    </div>
                  );
                });
              })}
            </div>

            <p className="mt-3 text-[11px] text-[#8E7D65] text-center">
              按住任意格子拖拽框选尺寸，或单击格子一键锁定；创建后仍可拖拉右下骨棘自由缩放
            </p>
          </div>
        </div>
      </form>
    </ModalShell>
  );
};
