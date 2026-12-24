import type { GridPosition } from '../types';

export const FOLDER_DROPPABLE_PREFIX = 'folder:';
export const FOLDER_SORTABLE_PREFIX = 'folder-item:';

export function toFolderDroppableId(folderId: string): string {
  return `${FOLDER_DROPPABLE_PREFIX}${folderId}`;
}

export function parseFolderDroppableId(rawId: string): string | null {
  if (!rawId.startsWith(FOLDER_DROPPABLE_PREFIX)) return null;
  return rawId.slice(FOLDER_DROPPABLE_PREFIX.length) || null;
}

export function toFolderSortableId(folderId: string): string {
  return `${FOLDER_SORTABLE_PREFIX}${folderId}`;
}

export function parseFolderSortableId(rawId: string): string | null {
  if (!rawId.startsWith(FOLDER_SORTABLE_PREFIX)) return null;
  return rawId.slice(FOLDER_SORTABLE_PREFIX.length) || null;
}

export interface FreeGridItemSpec {
  id: string;
  w: number;
  h: number;
}

export interface PlacedGridItem extends FreeGridItemSpec {
  col: number;
  row: number;
}

export interface FreeGridLayoutResult {
  placements: Map<string, PlacedGridItem>;
  totalRows: number;
}

function cellKey(col: number, row: number): string {
  return `${col},${row}`;
}

function canPlaceAt(
  occupied: ReadonlySet<string>,
  col: number,
  row: number,
  w: number,
  h: number,
  maxCols: number
): boolean {
  if (col < 0 || row < 0 || col + w > maxCols) return false;
  for (let r = row; r < row + h; r++) {
    for (let c = col; c < col + w; c++) {
      if (occupied.has(cellKey(c, r))) return false;
    }
  }
  return true;
}

function markOccupied(
  occupied: Set<string>,
  col: number,
  row: number,
  w: number,
  h: number
): void {
  for (let r = row; r < row + h; r++) {
    for (let c = col; c < col + w; c++) {
      occupied.add(cellKey(c, r));
    }
  }
}

export function findFirstFreeSlot(
  occupied: ReadonlySet<string>,
  w: number,
  h: number,
  maxCols: number,
  startRow = 0
): GridPosition {
  const safeMaxCols = Math.max(1, maxCols);
  const safeW = Math.max(1, Math.min(w, safeMaxCols));
  const safeH = Math.max(1, h);
  const safeStartRow = Math.max(0, Math.round(startRow));
  const maxRowLimit = Math.max(
    safeStartRow + Math.ceil(occupied.size / safeMaxCols) + safeH + 64,
    240
  );
  for (let row = safeStartRow; row < maxRowLimit; row++) {
    for (let col = 0; col <= safeMaxCols - safeW; col++) {
      if (canPlaceAt(occupied, col, row, safeW, safeH, safeMaxCols)) {
        return { col, row };
      }
    }
  }
  return { col: 0, row: maxRowLimit };
}

/**
 * 为自由桌面网格中所有条目（Link 与文件夹）解析精确的 (col, row, w, h) 坐标：
 * - 已有坐标的条目严格留在原坐标（绝不自动往前吸紧重排），仅在超出列宽或重叠时就近避让；
 * - 支持可选 `priorityAnchorId`（如正在缩放的文件夹），优先锁定其锚点防止被排在前面的邻居踢飞；
 * - 未分配过坐标的新条目自动填入第一个空闲槽位。
 */
export function resolveFreeGridLayout(
  items: readonly FreeGridItemSpec[],
  savedPositions: Readonly<Record<string, GridPosition>> | undefined,
  maxCols: number,
  priorityAnchorId?: string
): FreeGridLayoutResult {
  const safeMaxCols = Math.max(1, maxCols);
  const occupied = new Set<string>();
  const placements = new Map<string, PlacedGridItem>();
  const unplaced: FreeGridItemSpec[] = [];

  const orderedFirstPass: FreeGridItemSpec[] =
    priorityAnchorId && items.some((it) => it.id === priorityAnchorId)
      ? [
          ...items.filter((it) => it.id === priorityAnchorId),
          ...items.filter((it) => it.id !== priorityAnchorId),
        ]
      : [...items];

  // 第一遍：优先锁定所有已保存过自由坐标的条目，防止新元素或未保存项挤走用户手摆的图案
  for (const item of orderedFirstPass) {
    const w = Math.max(1, Math.min(item.w, safeMaxCols));
    const h = Math.max(1, item.h);
    const saved = savedPositions?.[item.id];
    if (
      saved &&
      Number.isFinite(saved.col) &&
      Number.isFinite(saved.row) &&
      saved.col >= 0 &&
      saved.row >= 0
    ) {
      const clampedCol = Math.max(0, Math.min(Math.round(saved.col), safeMaxCols - w));
      const clampedRow = Math.max(0, Math.round(saved.row));
      if (canPlaceAt(occupied, clampedCol, clampedRow, w, h, safeMaxCols)) {
        markOccupied(occupied, clampedCol, clampedRow, w, h);
        placements.set(item.id, { id: item.id, col: clampedCol, row: clampedRow, w, h });
      } else {
        unplaced.push({ id: item.id, w, h });
      }
    } else {
      unplaced.push({ id: item.id, w, h });
    }
  }

  // 第二遍：未分配坐标或与缩放后列宽冲突的条目依次落入首个空闲槽位
  for (const item of unplaced) {
    const pos = findFirstFreeSlot(occupied, item.w, item.h, safeMaxCols);
    markOccupied(occupied, pos.col, pos.row, item.w, item.h);
    placements.set(item.id, { id: item.id, col: pos.col, row: pos.row, w: item.w, h: item.h });
  }

  let maxBottomRow = 0;
  for (const p of placements.values()) {
    if (p.row + p.h > maxBottomRow) maxBottomRow = p.row + p.h;
  }

  return {
    placements,
    totalRows: Math.max(4, maxBottomRow),
  };
}

/**
 * 查找落点矩形 (col, row, w, h) 上与之冲突的已有条目（忽略被拖动条目自身）
 */
export function findOverlappingEntries(
  placements: ReadonlyMap<string, PlacedGridItem>,
  movingId: string,
  targetCol: number,
  targetRow: number,
  w: number,
  h: number
): PlacedGridItem[] {
  const hits: PlacedGridItem[] = [];
  for (const p of placements.values()) {
    if (p.id === movingId) continue;
    const overlapX = targetCol < p.col + p.w && targetCol + w > p.col;
    const overlapY = targetRow < p.row + p.h && targetRow + h > p.row;
    if (overlapX && overlapY) hits.push(p);
  }
  return hits;
}

/**
 * 计算将 movingId 放置到 (targetCol, targetRow)（或原地缩放为 movingW×movingH）后的新坐标补丁：
 * - 目标空闲：直接精确落位，其他所有条目纹丝不动；
 * - 桌面已有源坐标的 1×1 Link 落到另一枚 1×1 Link 上：优雅互换两个坐标；
 * - 从文件夹拖出无桌面源坐标的 Link 落在已有卡片上，或大文件夹移动/缩放覆盖已有图标区：
 *   以 movingId 为优先锚点锁定在 (col, row)，将冲突邻居按 (row, col) 顺序就近顺延至最近空槽，确保 0 重叠。
 */
export function computeFreeGridDropUpdate(params: {
  placements: ReadonlyMap<string, PlacedGridItem>;
  movingId: string;
  movingW: number;
  movingH: number;
  targetCol: number;
  targetRow: number;
  maxCols: number;
}): Record<string, GridPosition> | null {
  const { placements, movingId, movingW, movingH, maxCols } = params;
  const safeMaxCols = Math.max(1, maxCols);
  const w = Math.max(1, Math.min(movingW, safeMaxCols));
  const h = Math.max(1, movingH);
  const col = Math.max(0, Math.min(Math.round(params.targetCol), safeMaxCols - w));
  const row = Math.max(0, Math.round(params.targetRow));

  const current = placements.get(movingId);
  if (
    current &&
    current.col === col &&
    current.row === row &&
    current.w === w &&
    current.h === h
  ) {
    return null;
  }

  const hits = findOverlappingEntries(placements, movingId, col, row, w, h);

  // 目标完全空闲 -> 精确自由落位，周围其他条目保持原坐标不动
  if (hits.length === 0) {
    return { [movingId]: { col, row } };
  }

  // 单格 Link 落到另一枚单格 Link 上且源位置存在 -> 精准互换坐标
  if (hits.length === 1 && w === 1 && h === 1 && hits[0]!.w === 1 && hits[0]!.h === 1 && current) {
    return {
      [movingId]: { col, row },
      [hits[0]!.id]: { col: current.col, row: current.row },
    };
  }

  // 其他情况（如从文件夹拖出无桌面源坐标的 Link、大文件夹落位或原地拉大）：
  // 先把 movingId 锚定在目标处，再将冲突条目按视觉顺序就近顺延至最近空槽
  const occupied = new Set<string>();
  const hitIds = new Set(hits.map((x) => x.id));
  for (const p of placements.values()) {
    if (p.id === movingId || hitIds.has(p.id)) continue;
    markOccupied(occupied, p.col, p.row, p.w, p.h);
  }
  markOccupied(occupied, col, row, w, h);

  const updates: Record<string, GridPosition> = {
    [movingId]: { col, row },
  };
  const orderedHits = [...hits].sort((a, b) => a.row - b.row || a.col - b.col);
  for (const hit of orderedHits) {
    const nextPos = findFirstFreeSlot(occupied, hit.w, hit.h, safeMaxCols, hit.row);
    markOccupied(occupied, nextPos.col, nextPos.row, hit.w, hit.h);
    updates[hit.id] = nextPos;
  }
  return updates;
}
