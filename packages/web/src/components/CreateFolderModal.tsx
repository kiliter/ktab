import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LayoutGrid, Sparkles, X } from 'lucide-react';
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

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      panelClassName="w-full max-w-[468px] max-h-[90vh]"
      header={
        <div className="px-5 py-4 border-b border-[#C89E42]/25 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-[#171512] text-[#F5E1A4] ring-1 ring-[#D4AF37]/55 flex items-center justify-center shrink-0">
              <LayoutGrid className="w-4 h-4" />
            </span>
            <div>
              <h2 className="font-display text-sm font-bold text-[#1C1917] tracking-tight">
                新建文件夹
              </h2>
              <p className="text-[11px] text-[#786852]">
                自定义名称，在网格中拖拽框选或点选快捷尺寸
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
        {/* 1. 自定义文件夹名称 + 顶冠核色 */}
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
                    ? 'border-[#B83336]/60 bg-[#B83336]/10 text-[#8F2426] font-semibold'
                    : 'border-[#DDD0B6] text-[#786852] hover:border-[#B89A62]'
                }`}
              >
                <span className="w-1.5 h-1.5 rotate-45 bg-[#B83336] inline-block" />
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
                      ? 'bg-[#171512] text-[#F5E1A4] border-[#C89E42] shadow-sm'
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
                          isActive ? 'bg-[#E5C158]' : 'bg-[#B89A62]/65'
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

        {/* 3. 6×6 拖拽区域网格选择器 */}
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
                          ? 'border-[#B88938] shadow-[inset_0_1px_0_rgba(255,255,255,0.75)]'
                          : inHoverPreview
                          ? 'border-[#C8A462]/75 bg-[#F5EAD2]/65'
                          : 'border-[#E2D6BE] bg-white/85 hover:border-[#C8A462]'
                      }`}
                      style={
                        inSelection
                          ? {
                              background:
                                'linear-gradient(135deg, rgba(194,125,46,0.22), rgba(201,75,114,0.14), rgba(108,92,231,0.12), rgba(14,154,167,0.16))',
                            }
                          : undefined
                      }
                    >
                      <span
                        className={`w-1.5 h-1.5 rotate-45 transition-transform ${
                          inSelection
                            ? 'bg-[#A6792C] scale-110'
                            : inHoverPreview
                            ? 'bg-[#C8A462]/80'
                            : 'bg-[#D8C9AC]/60'
                        }`}
                      />
                    </div>
                  );
                });
              })}
            </div>

            <p className="mt-3 text-[11px] text-[#8E7D65] text-center">
              按住任意格子拖拽框选尺寸，或单击格子一键锁定；创建后仍可拖拉右下角自由缩放
            </p>
          </div>
        </div>
      </form>
    </ModalShell>
  );
};
