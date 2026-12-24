import { useCallback } from 'react';
import { generatePbId, midpointOrder } from '@ktab/shared';
import type { ConfirmDialogState } from '../../components/ConfirmDialog';
import type { LocalWorkspaceSnapshot } from '../../db/localDb';
import type { RemoteMergedState } from '../../sync/syncEngine';
import type {
  AppearanceConfig,
  CustomSearchEngine,
  FolderAccentStyle,
  GridPosition,
  OutboxCollection,
  OutboxOp,
  OutboxPayloadMap,
  SyncLogEntry,
  WorkspaceFolder,
} from '../../types';

export const MIN_FOLDER_COLS = 1;
export const MAX_FOLDER_COLS = 6;
export const MIN_FOLDER_ROWS = 1;
export const MAX_FOLDER_ROWS = 6;

export function clampFolderCols(cols: number): number {
  return Math.max(MIN_FOLDER_COLS, Math.min(MAX_FOLDER_COLS, Math.round(cols)));
}

export function clampFolderRows(rows: number): number {
  return Math.max(MIN_FOLDER_ROWS, Math.min(MAX_FOLDER_ROWS, Math.round(rows)));
}

interface FolderActionParams {
  latestSnapshotRef: React.MutableRefObject<LocalWorkspaceSnapshot>;
  setAppearance: React.Dispatch<React.SetStateAction<AppearanceConfig>>;
  setSettingsUpdatedAtMs: React.Dispatch<React.SetStateAction<number>>;
  setConfirmDialog: React.Dispatch<React.SetStateAction<ConfirmDialogState | null>>;
  enqueueMutation: <C extends OutboxCollection>(
    collection: C,
    recordId: string,
    op: OutboxOp,
    payload: OutboxPayloadMap[C],
    updatedAtMs: number
  ) => void;
  broadcastState: (patch: RemoteMergedState) => void;
  pushSyncEvent: (message: string, channel?: SyncLogEntry['channel'], withPulse?: boolean) => void;
  pushNotice: (text: string, kind?: 'launch' | 'info', badge?: string) => void;
}

export function useFolderActions({
  latestSnapshotRef,
  setAppearance,
  setSettingsUpdatedAtMs,
  setConfirmDialog,
  enqueueMutation,
  broadcastState,
  pushSyncEvent,
  pushNotice,
}: FolderActionParams) {
  const commitAppearancePatch = useCallback(
    (
      patch: Partial<AppearanceConfig>,
      syncMsg: string,
      noticeMsg?: string
    ) => {
      const { appearance, engines } = latestSnapshotRef.current;
      const nextAppearance: AppearanceConfig = {
        ...appearance,
        ...patch,
      };
      const ts = Date.now();
      setAppearance(nextAppearance);
      setSettingsUpdatedAtMs(ts);
      enqueueMutation(
        'user_settings',
        'singleton',
        'upsert',
        { appearance: nextAppearance, engines: engines as CustomSearchEngine[] },
        ts
      );
      broadcastState({
        appearance: nextAppearance,
        engines,
        settingsUpdatedAtMs: ts,
      });
      pushSyncEvent(syncMsg, 'sse');
      if (noticeMsg) pushNotice(noticeMsg, 'info');
    },
    [
      latestSnapshotRef,
      setAppearance,
      setSettingsUpdatedAtMs,
      enqueueMutation,
      broadcastState,
      pushSyncEvent,
      pushNotice,
    ]
  );

  const commitFolders = useCallback(
    (nextFolders: WorkspaceFolder[], syncMsg: string, noticeMsg?: string) => {
      commitAppearancePatch({ folders: nextFolders }, syncMsg, noticeMsg);
    },
    [commitAppearancePatch]
  );

  const handleCreateFolder = useCallback(
    (title?: string, cols = 4, rows = 4, accent: FolderAccentStyle = 'crimson') => {
      const { appearance, bookmarks, activeGroupId } = latestSnapshotRef.current;
      const existing = appearance.folders ?? [];
      const inGroupFolders = existing.filter((f) => f.groupId === activeGroupId);
      const inGroupBookmarks = bookmarks.filter((b) => b.groupId === activeGroupId);
      let maxOrder: number | undefined;
      for (const f of inGroupFolders) {
        if (maxOrder === undefined || f.sortOrder > maxOrder) maxOrder = f.sortOrder;
      }
      for (const b of inGroupBookmarks) {
        const order = b.sortOrder ?? 0;
        if (maxOrder === undefined || order > maxOrder) maxOrder = order;
      }
      const now = Date.now();
      const folderTitle = title?.trim() || `文件夹 ${inGroupFolders.length + 1}`;
      const created: WorkspaceFolder = {
        id: generatePbId(),
        groupId: activeGroupId,
        title: folderTitle,
        cols: clampFolderCols(cols),
        rows: clampFolderRows(rows),
        bookmarkIds: [],
        accent,
        sortOrder: midpointOrder(maxOrder, undefined),
        updatedAtMs: now,
      };
      commitFolders(
        [...existing, created],
        `新建 ${created.rows}×${created.cols} 文件夹「${folderTitle}」`,
        `已创建 ${created.rows}×${created.cols} 文件夹「${folderTitle}」`
      );
      return created;
    },
    [latestSnapshotRef, commitFolders]
  );

  const handleSetFolderSortOrder = useCallback(
    (folderId: string, nextSortOrder: number) => {
      const existing = latestSnapshotRef.current.appearance.folders ?? [];
      const now = Date.now();
      let changed = false;
      const next = existing.map((f) => {
        if (f.id !== folderId || f.sortOrder === nextSortOrder) return f;
        changed = true;
        return { ...f, sortOrder: nextSortOrder, updatedAtMs: now };
      });
      if (!changed) return;
      commitFolders(next, '文件夹桌面位置已调整');
    },
    [latestSnapshotRef, commitFolders]
  );

  const handleRenameFolder = useCallback(
    (folderId: string, nextTitle: string) => {
      const trimmed = nextTitle.trim();
      if (!trimmed) return;
      const existing = latestSnapshotRef.current.appearance.folders ?? [];
      const now = Date.now();
      let changed = false;
      const next = existing.map((f) => {
        if (f.id !== folderId || f.title === trimmed) return f;
        changed = true;
        return { ...f, title: trimmed, updatedAtMs: now };
      });
      if (!changed) return;
      commitFolders(next, `文件夹重命名为「${trimmed}」`, `文件夹已重命名为「${trimmed}」`);
    },
    [latestSnapshotRef, commitFolders]
  );

  const handleResizeFolder = useCallback(
    (folderId: string, cols: number, rows: number) => {
      const safeCols = clampFolderCols(cols);
      const safeRows = clampFolderRows(rows);
      const existing = latestSnapshotRef.current.appearance.folders ?? [];
      const now = Date.now();
      let changed = false;
      let targetTitle = '';
      const next = existing.map((f) => {
        if (f.id !== folderId) return f;
        if (f.cols === safeCols && f.rows === safeRows) return f;
        changed = true;
        targetTitle = f.title;
        return { ...f, cols: safeCols, rows: safeRows, updatedAtMs: now };
      });
      if (!changed) return;
      commitFolders(
        next,
        `调整文件夹「${targetTitle}」尺寸为 ${safeRows}×${safeCols}`,
        `「${targetTitle}」已调整为 ${safeRows}×${safeCols}`
      );
    },
    [latestSnapshotRef, commitFolders]
  );

  const handleToggleFolderAccent = useCallback(
    (folderId: string) => {
      const existing = latestSnapshotRef.current.appearance.folders ?? [];
      const now = Date.now();
      let nextAccentLabel = '';
      const next: WorkspaceFolder[] = existing.map((f) => {
        if (f.id !== folderId) return f;
        const nextAccent: FolderAccentStyle =
          (f.accent ?? 'crimson') === 'crimson' ? 'pure-gold' : 'crimson';
        nextAccentLabel = nextAccent === 'crimson' ? '绯红丝核' : '纯香槟金';
        return { ...f, accent: nextAccent, updatedAtMs: now };
      });
      if (!nextAccentLabel) return;
      commitFolders(next, `切换文件夹核色为${nextAccentLabel}`, `已切换为${nextAccentLabel}`);
    },
    [latestSnapshotRef, commitFolders]
  );

  /**
   * 将书签拖入或放入指定阵盘（支持同阵盘内排序、跨阵盘移动、从桌面拖入）
   */
  const handleMoveBookmarkToFolder = useCallback(
    (bookmarkId: string, targetFolderId: string, overBookmarkId?: string) => {
      const { appearance, bookmarks } = latestSnapshotRef.current;
      const existing = appearance.folders ?? [];
      const targetFolder = existing.find((f) => f.id === targetFolderId);
      const bm = bookmarks.find((b) => b.id === bookmarkId);
      if (!targetFolder || !bm) return;

      const now = Date.now();
      const next = existing.map((f) => {
        const cleaned = f.bookmarkIds.filter((id) => id !== bookmarkId);
        if (f.id !== targetFolderId) {
          return cleaned.length === f.bookmarkIds.length
            ? f
            : { ...f, bookmarkIds: cleaned, updatedAtMs: now };
        }
        const inserted = [...cleaned];
        if (overBookmarkId && overBookmarkId !== bookmarkId) {
          const idx = inserted.indexOf(overBookmarkId);
          if (idx >= 0) {
            inserted.splice(idx, 0, bookmarkId);
          } else {
            inserted.push(bookmarkId);
          }
        } else {
          inserted.push(bookmarkId);
        }
        return { ...f, bookmarkIds: inserted, updatedAtMs: now };
      });

      const wasAlreadyInside = targetFolder.bookmarkIds.includes(bookmarkId);
      const prevGridPos = appearance.gridPositions;
      let nextGridPos = prevGridPos;
      if (prevGridPos && bookmarkId in prevGridPos) {
        const cloned = { ...prevGridPos };
        delete cloned[bookmarkId];
        nextGridPos = cloned;
      }
      commitAppearancePatch(
        { folders: next, gridPositions: nextGridPos },
        wasAlreadyInside
          ? `文件夹「${targetFolder.title}」内排序已更新`
          : `已将「${bm.title}」放入文件夹「${targetFolder.title}」`,
        wasAlreadyInside ? undefined : `已放入「${targetFolder.title}」`
      );
    },
    [latestSnapshotRef, commitAppearancePatch]
  );

  /**
   * 自由桌面网格：原子保存一个或多个条目的 (col, row) 坐标，并可固化同分组现有视觉位置以防周围自动回缩
   */
  const handleCommitGridPositions = useCallback(
    (
      updates: Record<string, GridPosition>,
      seedSnapshot?: Record<string, GridPosition>
    ) => {
      const { appearance } = latestSnapshotRef.current;
      const nextGridPositions: Record<string, GridPosition> = {
        ...(seedSnapshot ?? {}),
        ...(appearance.gridPositions ?? {}),
        ...updates,
      };
      commitAppearancePatch({ gridPositions: nextGridPositions }, '桌面自由布局坐标已更新');
    },
    [latestSnapshotRef, commitAppearancePatch]
  );

  /**
   * 原子操作：将 Link 从文件夹拖出并精确落位到桌面指定 (col, row) 坐标
   */
  const handleExtractBookmarkToGridPos = useCallback(
    (
      bookmarkId: string,
      updates: Record<string, GridPosition>,
      seedSnapshot?: Record<string, GridPosition>
    ) => {
      const { appearance, bookmarks } = latestSnapshotRef.current;
      const existing = appearance.folders ?? [];
      const now = Date.now();
      const nextFolders = existing.map((f) =>
        f.bookmarkIds.includes(bookmarkId)
          ? {
              ...f,
              bookmarkIds: f.bookmarkIds.filter((id) => id !== bookmarkId),
              updatedAtMs: now,
            }
          : f
      );
      const nextGridPositions: Record<string, GridPosition> = {
        ...(seedSnapshot ?? {}),
        ...(appearance.gridPositions ?? {}),
        ...updates,
      };
      const bm = bookmarks.find((b) => b.id === bookmarkId);
      commitAppearancePatch(
        { folders: nextFolders, gridPositions: nextGridPositions },
        `已将「${bm?.title ?? 'Link'}」移出文件夹并自由摆放`,
        `已将「${bm?.title ?? 'Link'}」移出到桌面`
      );
    },
    [latestSnapshotRef, commitAppearancePatch]
  );

  /**
   * 一键整理当前分组的桌面自由坐标（恢复紧凑整齐排布）
   */
  const handleAutoTidyGroupGrid = useCallback(
    (entryIds: string[]) => {
      const { appearance } = latestSnapshotRef.current;
      const current = appearance.gridPositions;
      if (!current) {
        pushNotice('当前桌面已是整齐排布');
        return;
      }
      const next = { ...current };
      let removed = 0;
      for (const id of entryIds) {
        if (id in next) {
          delete next[id];
          removed++;
        }
      }
      if (removed === 0) {
        pushNotice('当前桌面已是整齐排布');
        return;
      }
      commitAppearancePatch(
        { gridPositions: next },
        '已整理对齐当前分组桌面布局',
        '已整理对齐当前分组桌面'
      );
    },
    [latestSnapshotRef, commitAppearancePatch, pushNotice]
  );

  /**
   * 将书签从所属阵盘移出，回归桌面主平铺区
   */
  const handleRemoveBookmarkFromFolder = useCallback(
    (bookmarkId: string, silent = false) => {
      const { appearance, bookmarks } = latestSnapshotRef.current;
      const existing = appearance.folders ?? [];
      const now = Date.now();
      let changed = false;
      const next = existing.map((f) => {
        if (!f.bookmarkIds.includes(bookmarkId)) return f;
        changed = true;
        return {
          ...f,
          bookmarkIds: f.bookmarkIds.filter((id) => id !== bookmarkId),
          updatedAtMs: now,
        };
      });
      if (!changed) return;
      const bm = bookmarks.find((b) => b.id === bookmarkId);
      commitFolders(
        next,
        `已将「${bm?.title ?? 'Link'}」移出文件夹回到桌面`,
        silent ? undefined : `已将「${bm?.title ?? 'Link'}」移出到桌面`
      );
    },
    [latestSnapshotRef, commitFolders]
  );

  const requestDeleteFolder = useCallback(
    (folderId: string) => {
      const existing = latestSnapshotRef.current.appearance.folders ?? [];
      const target = existing.find((f) => f.id === folderId);
      if (!target) return;
      setConfirmDialog({
        title: `解散文件夹「${target.title}」？`,
        description:
          target.bookmarkIds.length > 0
            ? `解散后，文件夹内的 ${target.bookmarkIds.length} 个 Link 将完整保留并回到桌面平铺区，不会丢失。`
            : '确认删除该空白文件夹？',
        confirmText: '确认解散',
        tone: 'warning',
        onConfirm: () => {
          const latest = latestSnapshotRef.current.appearance.folders ?? [];
          commitFolders(
            latest.filter((f) => f.id !== folderId),
            `已解散文件夹「${target.title}」`,
            `已解散「${target.title}」，内部 Link 已回归桌面`
          );
        },
      });
    },
    [latestSnapshotRef, setConfirmDialog, commitFolders]
  );

  return {
    handleCreateFolder,
    handleSetFolderSortOrder,
    handleRenameFolder,
    handleResizeFolder,
    handleToggleFolderAccent,
    handleMoveBookmarkToFolder,
    handleRemoveBookmarkFromFolder,
    handleCommitGridPositions,
    handleExtractBookmarkToGridPos,
    handleAutoTidyGroupGrid,
    requestDeleteFolder,
  };
}
