import { useCallback } from 'react';
import { arrayMove } from '@dnd-kit/sortable';
import { generatePbId, midpointOrder } from '@ktab/shared';
import type { ConfirmDialogState } from '../../components/ConfirmDialog';
import type { LocalWorkspaceSnapshot } from '../../db/localDb';
import type { RemoteMergedState } from '../../sync/syncEngine';
import type {
  BookmarkItem,
  OutboxCollection,
  OutboxOp,
  OutboxPayloadMap,
  SyncLogEntry,
} from '../../types';
import { copyTextToClipboard } from '../../utils/browserIo';

interface BookmarkActionParams {
  latestSnapshotRef: React.MutableRefObject<LocalWorkspaceSnapshot>;
  setBookmarks: React.Dispatch<React.SetStateAction<BookmarkItem[]>>;
  setActiveGroupId: React.Dispatch<React.SetStateAction<string>>;
  setConfirmDialog: React.Dispatch<React.SetStateAction<ConfirmDialogState | null>>;
  setModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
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

export function useBookmarkActions({
  latestSnapshotRef,
  setBookmarks,
  setActiveGroupId,
  setConfirmDialog,
  setModalOpen,
  enqueueMutation,
  broadcastState,
  pushSyncEvent,
  pushNotice,
}: BookmarkActionParams) {
  const handleCopyUrl = useCallback(
    (url: string) => {
      copyTextToClipboard(url);
      pushNotice(`已复制地址：${url}`, 'info');
    },
    [pushNotice]
  );

  const handleReorderBookmarks = useCallback(
    (activeId: string, overId: string) => {
      const { bookmarks, activeGroupId } = latestSnapshotRef.current;
      const oldIndex = bookmarks.findIndex((b) => b.id === activeId);
      const newIndex = bookmarks.findIndex((b) => b.id === overId);
      if (oldIndex === -1 || newIndex === -1) return;

      const movedList = arrayMove(bookmarks, oldIndex, newIndex);
      const groupSiblings = movedList.filter((b) => b.groupId === activeGroupId);
      const movedPos = groupSiblings.findIndex((b) => b.id === activeId);
      const prevOrder = movedPos > 0 ? groupSiblings[movedPos - 1]?.sortOrder : undefined;
      const nextOrder =
        movedPos >= 0 && movedPos < groupSiblings.length - 1
          ? groupSiblings[movedPos + 1]?.sortOrder
          : undefined;
      const newSortOrder = midpointOrder(prevOrder, nextOrder);
      const now = Date.now();

      let movedItem: BookmarkItem | undefined;
      const updated = movedList.map((b) => {
        if (b.id !== activeId) return b;
        movedItem = { ...b, sortOrder: newSortOrder, updatedAtMs: now };
        return movedItem;
      });

      setBookmarks(updated);
      if (movedItem) {
        enqueueMutation('bookmarks', movedItem.id, 'upsert', movedItem, now);
      }
      broadcastState({ bookmarks: updated });
      pushSyncEvent('拖拽排序已更新（分数索引单条同步）', 'local');
    },
    [latestSnapshotRef, setBookmarks, enqueueMutation, broadcastState, pushSyncEvent]
  );

  const handleSetBookmarkSortOrder = useCallback(
    (bookmarkId: string, nextSortOrder: number) => {
      const { bookmarks } = latestSnapshotRef.current;
      const now = Date.now();
      let movedItem: BookmarkItem | undefined;
      const updated = bookmarks.map((b) => {
        if (b.id !== bookmarkId) return b;
        movedItem = { ...b, sortOrder: nextSortOrder, updatedAtMs: now };
        return movedItem;
      });
      if (!movedItem) return;
      setBookmarks(updated);
      enqueueMutation('bookmarks', movedItem.id, 'upsert', movedItem, now);
      broadcastState({ bookmarks: updated });
      pushSyncEvent('拖拽排序已更新（分数索引单条同步）', 'local');
    },
    [latestSnapshotRef, setBookmarks, enqueueMutation, broadcastState, pushSyncEvent]
  );

  const handleSaveBookmark = useCallback(
    (item: BookmarkItem) => {
      const { bookmarks } = latestSnapshotRef.current;
      const now = Date.now();
      let exists = false;
      let tailOrder: number | undefined;

      for (const b of bookmarks) {
        if (b.id === item.id) exists = true;
        if (b.groupId === item.groupId) tailOrder = b.sortOrder;
      }

      const stamped: BookmarkItem = {
        ...item,
        sortOrder: item.sortOrder ?? midpointOrder(tailOrder, undefined),
        updatedAtMs: now,
      };

      const nextList = exists
        ? bookmarks.map((b) => (b.id === stamped.id ? stamped : b))
        : [...bookmarks, stamped];

      setBookmarks(nextList);
      setActiveGroupId(stamped.groupId);
      enqueueMutation('bookmarks', stamped.id, 'upsert', stamped, now);
      broadcastState({ bookmarks: nextList });
      pushSyncEvent(`已同步「${stamped.title}」至本地与云端队列`, 'sse');
    },
    [
      latestSnapshotRef,
      setBookmarks,
      setActiveGroupId,
      enqueueMutation,
      broadcastState,
      pushSyncEvent,
    ]
  );

  /**
   * O(N + M) batch bookmark save (eliminates previous O(N * M) nested some/filter/map loop).
   */
  const handleSaveBookmarksBatch = useCallback(
    (items: BookmarkItem[]) => {
      if (items.length === 0) return;
      const { bookmarks, activeGroupId } = latestSnapshotRef.current;
      const now = Date.now();

      const indexById = new Map<string, number>();
      const tailOrderByGroup = new Map<string, number | undefined>();
      const nextList = [...bookmarks];

      for (let i = 0; i < nextList.length; i++) {
        const b = nextList[i]!;
        indexById.set(b.id, i);
        tailOrderByGroup.set(b.groupId, b.sortOrder);
      }

      let lastGroupId = activeGroupId;
      for (const item of items) {
        const tailOrder = tailOrderByGroup.get(item.groupId);
        const nextOrder = item.sortOrder ?? midpointOrder(tailOrder, undefined);
        const stamped: BookmarkItem = {
          ...item,
          sortOrder: nextOrder,
          updatedAtMs: now,
        };
        tailOrderByGroup.set(stamped.groupId, nextOrder);

        const existingIdx = indexById.get(stamped.id);
        if (existingIdx !== undefined) {
          nextList[existingIdx] = stamped;
        } else {
          indexById.set(stamped.id, nextList.length);
          nextList.push(stamped);
        }

        lastGroupId = stamped.groupId;
        enqueueMutation('bookmarks', stamped.id, 'upsert', stamped, now);
      }

      setBookmarks(nextList);
      setActiveGroupId(lastGroupId);
      broadcastState({ bookmarks: nextList });
    },
    [latestSnapshotRef, setBookmarks, setActiveGroupId, enqueueMutation, broadcastState]
  );

  const handleDuplicateBookmark = useCallback(
    (item: BookmarkItem) => {
      const { bookmarks } = latestSnapshotRef.current;
      const now = Date.now();
      let tailOrder: number | undefined;
      for (const b of bookmarks) {
        if (b.groupId === item.groupId) tailOrder = b.sortOrder;
      }

      const copy: BookmarkItem = {
        ...item,
        id: generatePbId(),
        title: `${item.title} 副本`,
        sortOrder: midpointOrder(tailOrder, undefined),
        updatedAtMs: now,
        environments: item.environments?.map((e) => ({
          ...e,
          id: generatePbId(),
        })),
      };
      const nextList = [...bookmarks, copy];
      setBookmarks(nextList);
      enqueueMutation('bookmarks', copy.id, 'upsert', copy, now);
      broadcastState({ bookmarks: nextList });
      pushSyncEvent(`已创建副本「${copy.title}」`, 'local');
      pushNotice(`已创建「${copy.title}」`);
    },
    [latestSnapshotRef, setBookmarks, enqueueMutation, broadcastState, pushSyncEvent, pushNotice]
  );

  const handleMoveToGroup = useCallback(
    (itemId: string, targetGroupId: string) => {
      const { groups, bookmarks } = latestSnapshotRef.current;
      const targetGroup = groups.find((g) => g.id === targetGroupId);
      const now = Date.now();
      let moved: BookmarkItem | undefined;
      const nextList = bookmarks.map((b) => {
        if (b.id !== itemId) return b;
        moved = { ...b, groupId: targetGroupId, updatedAtMs: now };
        return moved;
      });
      setBookmarks(nextList);
      if (moved) {
        enqueueMutation('bookmarks', moved.id, 'upsert', moved, now);
      }
      broadcastState({ bookmarks: nextList });
      if (targetGroup) {
        pushSyncEvent(`已移动 Link 至「${targetGroup.name}」`, 'sse');
        pushNotice(`已移动到「${targetGroup.name}」`);
      }
    },
    [latestSnapshotRef, setBookmarks, enqueueMutation, broadcastState, pushSyncEvent, pushNotice]
  );

  const handleDeleteBookmark = useCallback(
    (id: string) => {
      const { bookmarks } = latestSnapshotRef.current;
      const target = bookmarks.find((b) => b.id === id);
      const now = Date.now();
      const nextList = bookmarks.filter((b) => b.id !== id);
      setBookmarks(nextList);
      if (target) {
        enqueueMutation(
          'bookmarks',
          target.id,
          'delete',
          { ...target, updatedAtMs: now, deletedAtMs: now },
          now
        );
        broadcastState({ bookmarks: nextList });
        pushSyncEvent(`已删除「${target.title}」（写入 Tombstone）`, 'sse');
        pushNotice(`已删除「${target.title}」`);
      }
    },
    [latestSnapshotRef, setBookmarks, enqueueMutation, broadcastState, pushSyncEvent, pushNotice]
  );

  const requestDeleteBookmark = useCallback(
    (id: string, closeEditModal = false) => {
      const target = latestSnapshotRef.current.bookmarks.find((b) => b.id === id);
      if (!target) return;
      const envHint =
        target.environments && target.environments.length > 0
          ? `（含 ${target.environments.length} 个关联环境地址）`
          : '';
      setConfirmDialog({
        title: `删除 Link「${target.title}」？`,
        description: `确认移除该 Link${envHint}吗？删除操作将同步到所有设备。`,
        confirmText: '确认删除',
        onConfirm: () => {
          handleDeleteBookmark(id);
          if (closeEditModal) setModalOpen(false);
        },
      });
    },
    [latestSnapshotRef, setConfirmDialog, handleDeleteBookmark, setModalOpen]
  );

  return {
    handleCopyUrl,
    handleReorderBookmarks,
    handleSetBookmarkSortOrder,
    handleSaveBookmark,
    handleSaveBookmarksBatch,
    handleDuplicateBookmark,
    handleMoveToGroup,
    requestDeleteBookmark,
  };
}
