import { useCallback, useMemo } from 'react';
import { arrayMove } from '@dnd-kit/sortable';
import { GROUP_ACCENT_PALETTE, generatePbId, midpointOrder } from '@ktab/shared';
import type { ConfirmDialogState } from '../../components/ConfirmDialog';
import type { ContextMenuState } from '../../components/ContextMenu';
import type { LocalWorkspaceSnapshot } from '../../db/localDb';
import { compressWallpaperUpload } from '../../icons/iconResolver';
import type { RemoteMergedState } from '../../sync/syncEngine';
import type {
  AppearanceConfig,
  BookmarkItem,
  CustomSearchEngine,
  GroupItem,
  OutboxCollection,
  OutboxOp,
  OutboxPayloadMap,
  SyncLogEntry,
  WallpaperGalleryItem,
} from '../../types';
import { toFolderSortableId } from '../../utils/freeGrid';
import { detectImageTone, seedWallpaperTones } from '../../utils/wallpaperTone';

interface GroupWallpaperActionParams {
  latestSnapshotRef: React.MutableRefObject<LocalWorkspaceSnapshot>;
  activeWallpaperUrlRef: React.MutableRefObject<string | null>;
  setGroups: React.Dispatch<React.SetStateAction<GroupItem[]>>;
  setBookmarks: React.Dispatch<React.SetStateAction<BookmarkItem[]>>;
  setAppearance: React.Dispatch<React.SetStateAction<AppearanceConfig>>;
  setWallpaperGallery: React.Dispatch<React.SetStateAction<WallpaperGalleryItem[]>>;
  setEngines: React.Dispatch<React.SetStateAction<CustomSearchEngine[]>>;
  setActiveGroupId: React.Dispatch<React.SetStateAction<string>>;
  setSettingsUpdatedAtMs: React.Dispatch<React.SetStateAction<number>>;
  setRenamingGroupId: React.Dispatch<React.SetStateAction<string | null>>;
  setContextMenu: React.Dispatch<React.SetStateAction<ContextMenuState | null>>;
  setConfirmDialog: React.Dispatch<React.SetStateAction<ConfirmDialogState | null>>;
  setTabSwitchDir: React.Dispatch<React.SetStateAction<1 | -1>>;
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

export function useGroupWallpaperActions({
  latestSnapshotRef,
  activeWallpaperUrlRef,
  setGroups,
  setBookmarks,
  setAppearance,
  setWallpaperGallery,
  setEngines,
  setActiveGroupId,
  setSettingsUpdatedAtMs,
  setRenamingGroupId,
  setContextMenu,
  setConfirmDialog,
  setTabSwitchDir,
  enqueueMutation,
  broadcastState,
  pushSyncEvent,
  pushNotice,
}: GroupWallpaperActionParams) {
  const queueSettingsSync = useCallback(
    (nextAppearance: AppearanceConfig, nextEngines: CustomSearchEngine[]) => {
      const ts = Date.now();
      setSettingsUpdatedAtMs(ts);
      enqueueMutation(
        'user_settings',
        'singleton',
        'upsert',
        { appearance: nextAppearance, engines: nextEngines },
        ts
      );
      broadcastState({
        appearance: nextAppearance,
        engines: nextEngines,
        settingsUpdatedAtMs: ts,
      });
    },
    [setSettingsUpdatedAtMs, enqueueMutation, broadcastState]
  );

  const handleChangeAppearance = useCallback(
    (next: AppearanceConfig) => {
      setAppearance(next);
      queueSettingsSync(next, latestSnapshotRef.current.engines);
    },
    [setAppearance, queueSettingsSync, latestSnapshotRef]
  );

  const handleChangeEngines = useCallback(
    (next: CustomSearchEngine[]) => {
      setEngines(next);
      queueSettingsSync(latestSnapshotRef.current.appearance, next);
    },
    [setEngines, queueSettingsSync, latestSnapshotRef]
  );

  const handleSelectGroup = useCallback(
    (nextId: string) => {
      const { groups, activeGroupId } = latestSnapshotRef.current;
      if (nextId === activeGroupId) return;
      const oldIdx = groups.findIndex((g) => g.id === activeGroupId);
      const newIdx = groups.findIndex((g) => g.id === nextId);
      setTabSwitchDir(newIdx >= oldIdx ? 1 : -1);
      setActiveGroupId(nextId);
    },
    [latestSnapshotRef, setTabSwitchDir, setActiveGroupId]
  );

  const handleAddGroup = useCallback(
    (name: string) => {
      const { groups } = latestSnapshotRef.current;
      const now = Date.now();
      const tailOrder = groups[groups.length - 1]?.sortOrder;
      const nextGroup: GroupItem = {
        id: generatePbId(),
        name,
        accent: GROUP_ACCENT_PALETTE[groups.length % GROUP_ACCENT_PALETTE.length]!,
        sortOrder: midpointOrder(tailOrder, undefined),
        updatedAtMs: now,
      };
      const nextGroups = [...groups, nextGroup];
      setGroups(nextGroups);
      setActiveGroupId(nextGroup.id);
      enqueueMutation('groups', nextGroup.id, 'upsert', nextGroup, now);
      broadcastState({ groups: nextGroups });
      pushSyncEvent(`新建分组「${name}」`, 'sse');
    },
    [latestSnapshotRef, setGroups, setActiveGroupId, enqueueMutation, broadcastState, pushSyncEvent]
  );

  const handleRenameGroup = useCallback(
    (id: string, name: string) => {
      const trimmed = name.trim();
      setRenamingGroupId(null);
      if (!trimmed) return;
      const { groups } = latestSnapshotRef.current;
      const now = Date.now();
      let updated: GroupItem | undefined;
      const nextGroups = groups.map((g) => {
        if (g.id !== id) return g;
        updated = { ...g, name: trimmed, updatedAtMs: now };
        return updated;
      });
      setGroups(nextGroups);
      if (updated) {
        enqueueMutation('groups', updated.id, 'upsert', updated, now);
      }
      broadcastState({ groups: nextGroups });
      pushSyncEvent(`分组已重命名为「${trimmed}」`, 'sse');
      pushNotice(`已重命名为「${trimmed}」`);
    },
    [
      latestSnapshotRef,
      setRenamingGroupId,
      setGroups,
      enqueueMutation,
      broadcastState,
      pushSyncEvent,
      pushNotice,
    ]
  );

  const handleChangeGroupAccent = useCallback(
    (id: string, accent: string) => {
      const { groups } = latestSnapshotRef.current;
      const now = Date.now();
      let updated: GroupItem | undefined;
      const nextGroups = groups.map((g) => {
        if (g.id !== id) return g;
        updated = { ...g, accent, updatedAtMs: now };
        return updated;
      });
      setGroups(nextGroups);
      setContextMenu((curr) =>
        curr?.kind === 'group' && curr.group.id === id
          ? { ...curr, group: { ...curr.group, accent } }
          : curr
      );
      if (updated) {
        enqueueMutation('groups', updated.id, 'upsert', updated, now);
      }
      broadcastState({ groups: nextGroups });
      pushSyncEvent('已更新分组色标', 'sse');
    },
    [latestSnapshotRef, setGroups, setContextMenu, enqueueMutation, broadcastState, pushSyncEvent]
  );

  const handleMoveGroup = useCallback(
    (id: string, direction: 'left' | 'right') => {
      const { groups } = latestSnapshotRef.current;
      const idx = groups.findIndex((g) => g.id === id);
      if (idx === -1) return;
      const targetIdx = direction === 'left' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= groups.length) return;

      const now = Date.now();
      const moved = arrayMove(groups, idx, targetIdx);
      const prevOrder = targetIdx > 0 ? moved[targetIdx - 1]?.sortOrder : undefined;
      const nextOrder =
        targetIdx < moved.length - 1 ? moved[targetIdx + 1]?.sortOrder : undefined;
      const newOrder = midpointOrder(prevOrder, nextOrder);

      let updated: GroupItem | undefined;
      const nextGroups = moved.map((g) => {
        if (g.id !== id) return g;
        updated = { ...g, sortOrder: newOrder, updatedAtMs: now };
        return updated;
      });
      setGroups(nextGroups);
      if (updated) {
        enqueueMutation('groups', updated.id, 'upsert', updated, now);
      }
      broadcastState({ groups: nextGroups });
      pushSyncEvent('已调整分组排序', 'sse');
    },
    [latestSnapshotRef, setGroups, enqueueMutation, broadcastState, pushSyncEvent]
  );

  const handleDeleteGroup = useCallback(
    (id: string) => {
      const { groups, bookmarks, appearance, engines, activeGroupId } = latestSnapshotRef.current;
      if (groups.length <= 1) {
        pushNotice('至少需要保留 1 个分组');
        return;
      }
      const now = Date.now();
      const target = groups.find((g) => g.id === id);
      const remaining = groups.filter((g) => g.id !== id);
      const fallbackGroup = remaining[0];
      const affectedBookmarks = bookmarks.filter((b) => b.groupId === id);
      const existingFolders = appearance.folders ?? [];
      const affectedFolders = existingFolders.filter((f) => f.groupId === id);

      let fallbackTailOrder: number | undefined;
      if (fallbackGroup) {
        for (const b of bookmarks) {
          if (b.groupId === fallbackGroup.id) {
            const ord = b.sortOrder ?? 0;
            if (fallbackTailOrder === undefined || ord > fallbackTailOrder) {
              fallbackTailOrder = ord;
            }
          }
        }
        for (const f of existingFolders) {
          if (f.groupId === fallbackGroup.id) {
            if (fallbackTailOrder === undefined || f.sortOrder > fallbackTailOrder) {
              fallbackTailOrder = f.sortOrder;
            }
          }
        }
      }

      let nextBookmarks = bookmarks;
      if (affectedBookmarks.length > 0 && fallbackGroup) {
        const migratedOrderMap = new Map<string, number>();
        for (const bm of affectedBookmarks) {
          fallbackTailOrder = midpointOrder(fallbackTailOrder, undefined);
          migratedOrderMap.set(bm.id, fallbackTailOrder);
        }
        nextBookmarks = bookmarks.map((b) =>
          b.groupId === id
            ? {
                ...b,
                groupId: fallbackGroup.id,
                sortOrder: migratedOrderMap.get(b.id) ?? b.sortOrder,
                updatedAtMs: now,
              }
            : b
        );
        setBookmarks(nextBookmarks);
        for (const bm of nextBookmarks) {
          if (bm.groupId === fallbackGroup.id && migratedOrderMap.has(bm.id)) {
            enqueueMutation('bookmarks', bm.id, 'upsert', bm, now);
          }
        }
      }

      // 同步迁移该分组下的文件夹至 fallbackGroup.id，并清除所有被迁移 Link 与文件夹在扁平 gridPositions 中的旧分组坐标
      let nextAppearance = appearance;
      let appearanceChanged = false;

      let nextFolders = appearance.folders;
      if (affectedFolders.length > 0) {
        if (fallbackGroup) {
          nextFolders = existingFolders.map((f) => {
            if (f.groupId !== id) return f;
            fallbackTailOrder = midpointOrder(fallbackTailOrder, undefined);
            return {
              ...f,
              groupId: fallbackGroup.id,
              sortOrder: fallbackTailOrder,
              updatedAtMs: now,
            };
          });
        } else {
          nextFolders = existingFolders.filter((f) => f.groupId !== id);
        }
        appearanceChanged = true;
      }

      let nextGridPositions = appearance.gridPositions;
      if (nextGridPositions && (affectedBookmarks.length > 0 || affectedFolders.length > 0)) {
        const cloned = { ...nextGridPositions };
        let deletedAnyPos = false;
        for (const bm of affectedBookmarks) {
          if (bm.id in cloned) {
            delete cloned[bm.id];
            deletedAnyPos = true;
          }
        }
        for (const f of affectedFolders) {
          const folderKey = toFolderSortableId(f.id);
          if (folderKey in cloned) {
            delete cloned[folderKey];
            deletedAnyPos = true;
          }
        }
        if (deletedAnyPos) {
          nextGridPositions = cloned;
          appearanceChanged = true;
        }
      }

      if (appearanceChanged) {
        nextAppearance = {
          ...appearance,
          ...(nextFolders !== appearance.folders ? { folders: nextFolders } : {}),
          ...(nextGridPositions !== appearance.gridPositions
            ? { gridPositions: nextGridPositions }
            : {}),
        };
        setAppearance(nextAppearance);
        setSettingsUpdatedAtMs(now);
        enqueueMutation(
          'user_settings',
          'singleton',
          'upsert',
          { appearance: nextAppearance, engines },
          now
        );
      }

      const nextActiveGroupId =
        activeGroupId === id && fallbackGroup ? fallbackGroup.id : activeGroupId;
      setGroups(remaining);
      if (activeGroupId === id && fallbackGroup) {
        setActiveGroupId(fallbackGroup.id);
      }
      latestSnapshotRef.current = {
        ...latestSnapshotRef.current,
        groups: remaining,
        bookmarks: nextBookmarks,
        activeGroupId: nextActiveGroupId,
        ...(appearanceChanged
          ? { appearance: nextAppearance, settingsUpdatedAtMs: now }
          : {}),
      };

      if (target) {
        enqueueMutation(
          'groups',
          target.id,
          'delete',
          { ...target, updatedAtMs: now, deletedAtMs: now },
          now
        );
        broadcastState({
          groups: remaining,
          bookmarks: nextBookmarks,
          ...(appearanceChanged
            ? { appearance: nextAppearance, engines, settingsUpdatedAtMs: now }
            : {}),
        });
        pushSyncEvent(`已删除分组「${target.name}」`, 'sse');
        if ((affectedBookmarks.length > 0 || affectedFolders.length > 0) && fallbackGroup) {
          const parts: string[] = [];
          if (affectedBookmarks.length > 0) parts.push(`${affectedBookmarks.length} 个 Link`);
          if (affectedFolders.length > 0) parts.push(`${affectedFolders.length} 个文件夹`);
          pushNotice(
            `已删除「${target.name}」，${parts.join('与')}已移入「${fallbackGroup.name}」`
          );
        } else {
          pushNotice(`已删除分组「${target.name}」`);
        }
      }
    },
    [
      latestSnapshotRef,
      setBookmarks,
      setAppearance,
      setSettingsUpdatedAtMs,
      setGroups,
      setActiveGroupId,
      enqueueMutation,
      broadcastState,
      pushSyncEvent,
      pushNotice,
    ]
  );

  const requestDeleteGroup = useCallback(
    (id: string) => {
      const { groups, bookmarks, appearance } = latestSnapshotRef.current;
      if (groups.length <= 1) {
        pushNotice('至少需要保留 1 个分组');
        return;
      }
      const target = groups.find((g) => g.id === id);
      if (!target) return;
      const remaining = groups.filter((g) => g.id !== id);
      const fallbackGroup = remaining[0];
      let movedLinkCount = 0;
      for (const b of bookmarks) {
        if (b.groupId === id) movedLinkCount++;
      }
      let movedFolderCount = 0;
      for (const f of appearance.folders ?? []) {
        if (f.groupId === id) movedFolderCount++;
      }

      let description = '确认删除该空分组吗？删除后对应的分组壁纸配置也将一并移除。';
      if ((movedLinkCount > 0 || movedFolderCount > 0) && fallbackGroup) {
        const parts: string[] = [];
        if (movedLinkCount > 0) parts.push(`${movedLinkCount} 个 Link`);
        if (movedFolderCount > 0) parts.push(`${movedFolderCount} 个文件夹`);
        description = `该分组下仍有 ${parts.join('与')}，删除分组后它们不会丢失，会自动迁移到「${fallbackGroup.name}」。`;
      }

      setConfirmDialog({
        title: `删除分组「${target.name}」？`,
        description,
        confirmText: '确认删除',
        onConfirm: () => handleDeleteGroup(id),
      });
    },
    [latestSnapshotRef, pushNotice, setConfirmDialog, handleDeleteGroup]
  );

  const handleSetGroupWallpaper = useCallback(
    (groupId: string, url: string | undefined) => {
      const { groups } = latestSnapshotRef.current;
      const now = Date.now();
      let updated: GroupItem | undefined;
      const nextGroups = groups.map((g) => {
        if (g.id !== groupId) return g;
        updated = { ...g, wallpaperUrl: url, updatedAtMs: now };
        return updated;
      });
      setGroups(nextGroups);
      if (updated) {
        enqueueMutation('groups', updated.id, 'upsert', updated, now);
      }
      broadcastState({ groups: nextGroups });
      pushSyncEvent(
        url
          ? `已更新「${updated?.name ?? '分组'}」专属背景图`
          : `「${updated?.name ?? '分组'}」已恢复跟随全局背景`,
        'sse'
      );
      pushNotice(url ? `已更新「${updated?.name ?? '当前分组'}」背景图` : '已恢复跟随全局背景');
    },
    [latestSnapshotRef, setGroups, enqueueMutation, broadcastState, pushSyncEvent, pushNotice]
  );

  const handleUploadWallpaper = useCallback(
    (file: File, targetGroupId: string | 'global') => {
      void compressWallpaperUpload(file)
        .then(async ({ fullDataUrl, thumbDataUrl }) => {
          const now = Date.now();
          const dominantTone = await detectImageTone(fullDataUrl);
          const cleanName = file.name.replace(/\.[^.]+$/, '').slice(0, 14) || '自定义壁纸';
          const galleryItem: WallpaperGalleryItem = {
            id: generatePbId(),
            name: cleanName,
            url: fullDataUrl,
            dominantTone,
            updatedAtMs: now,
          };
          seedWallpaperTones([galleryItem]);

          const nextGallery = [galleryItem, ...latestSnapshotRef.current.wallpapers];
          setWallpaperGallery(nextGallery);
          enqueueMutation(
            'wallpapers',
            galleryItem.id,
            'upsert',
            { ...galleryItem, thumbDataUrl },
            now
          );
          broadcastState({ wallpapers: nextGallery });

          if (targetGroupId === 'global') {
            handleChangeAppearance({
              ...latestSnapshotRef.current.appearance,
              wallpaperPreset: 'custom',
              customWallpaperUrl: fullDataUrl,
            });
            pushSyncEvent(`已上传壁纸「${cleanName}」并设为全局默认（WebP 压缩）`, 'sse');
            pushNotice(`已上传并设为全局背景：${cleanName}`);
          } else {
            handleSetGroupWallpaper(targetGroupId, fullDataUrl);
          }
        })
        .catch(() => {
          pushNotice('壁纸解析失败，请尝试其他图片格式');
        });
    },
    [
      latestSnapshotRef,
      setWallpaperGallery,
      enqueueMutation,
      broadcastState,
      handleChangeAppearance,
      handleSetGroupWallpaper,
      pushSyncEvent,
      pushNotice,
    ]
  );

  const handleDeleteGalleryWallpaper = useCallback(
    (id: string) => {
      const { wallpapers } = latestSnapshotRef.current;
      const target = wallpapers.find((w) => w.id === id);
      const now = Date.now();
      const nextGallery = wallpapers.filter((w) => w.id !== id);
      setWallpaperGallery(nextGallery);
      if (target) {
        enqueueMutation(
          'wallpapers',
          target.id,
          'delete',
          { ...target, updatedAtMs: now, deletedAtMs: now },
          now
        );
        broadcastState({ wallpapers: nextGallery });
      }
    },
    [latestSnapshotRef, setWallpaperGallery, enqueueMutation, broadcastState]
  );

  const handleCycleWallpaper = useCallback(() => {
    const { wallpapers, activeGroupId } = latestSnapshotRef.current;
    if (wallpapers.length === 0) return;
    const currUrl = activeWallpaperUrlRef.current;
    const currIdx = wallpapers.findIndex((w) => w.url === currUrl);
    const next = wallpapers[(currIdx + 1) % wallpapers.length];
    if (next) {
      handleSetGroupWallpaper(activeGroupId, next.url);
    }
  }, [latestSnapshotRef, activeWallpaperUrlRef, handleSetGroupWallpaper]);

  const handlePinToDock = useCallback(
    (bookmarkId: string): boolean => {
      const { appearance, bookmarks } = latestSnapshotRef.current;
      const target = bookmarks.find((b) => b.id === bookmarkId);
      if (!target) return false;

      const liveIds = new Set(bookmarks.map((b) => b.id));
      const currentDock = (appearance.dockBookmarkIds ?? []).filter((id) => liveIds.has(id));
      if (currentDock.includes(bookmarkId)) {
        if (!appearance.showBottomDock) {
          handleChangeAppearance({ ...appearance, showBottomDock: true });
        }
        pushNotice(`「${target.title}」已在底部 Dock 栏中`, 'info', 'Dock');
        return false;
      }

      if (currentDock.length >= 16) {
        pushNotice('底部 Dock 栏最多固定 16 个高频 Link，请先移除部分图标', 'info', 'Dock');
        return false;
      }

      const nextAppearance: AppearanceConfig = {
        ...appearance,
        showBottomDock: true,
        dockBookmarkIds: [...currentDock, bookmarkId],
      };
      handleChangeAppearance(nextAppearance);
      pushSyncEvent(`已将「${target.title}」固定到底部 Dock 栏`, 'sse', true);
      pushNotice(`已加入底部 Dock 栏：${target.title}`, 'info', 'Dock');
      return true;
    },
    [latestSnapshotRef, handleChangeAppearance, pushSyncEvent, pushNotice]
  );

  const handleUnpinFromDock = useCallback(
    (bookmarkId: string) => {
      const { appearance, bookmarks } = latestSnapshotRef.current;
      const currentDock = appearance.dockBookmarkIds ?? [];
      if (!currentDock.includes(bookmarkId)) return;

      const target = bookmarks.find((b) => b.id === bookmarkId);
      const liveIds = new Set(bookmarks.map((b) => b.id));
      const nextDock = currentDock.filter((id) => id !== bookmarkId && liveIds.has(id));
      handleChangeAppearance({
        ...appearance,
        dockBookmarkIds: nextDock,
      });
      if (target) {
        pushSyncEvent(`已将「${target.title}」从底部 Dock 栏移除`, 'sse');
        pushNotice(`已从 Dock 栏移除：${target.title}`, 'info');
      }
    },
    [latestSnapshotRef, handleChangeAppearance, pushSyncEvent, pushNotice]
  );

  const handleMoveDockItem = useCallback(
    (bookmarkId: string, direction: 'left' | 'right') => {
      const { appearance, bookmarks } = latestSnapshotRef.current;
      const liveIds = new Set(bookmarks.map((b) => b.id));
      const currentDock = (appearance.dockBookmarkIds ?? []).filter((id) => liveIds.has(id));
      const idx = currentDock.indexOf(bookmarkId);
      if (idx === -1) return;
      const targetIdx = direction === 'left' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= currentDock.length) return;

      const nextDock = arrayMove(currentDock, idx, targetIdx);
      handleChangeAppearance({
        ...appearance,
        dockBookmarkIds: nextDock,
      });
      pushSyncEvent('已调整底部 Dock 栏图标顺序', 'local');
    },
    [latestSnapshotRef, handleChangeAppearance, pushSyncEvent]
  );

  return useMemo(
    () => ({
      handleChangeAppearance,
      handleChangeEngines,
      handleSelectGroup,
      handleAddGroup,
      handleRenameGroup,
      handleChangeGroupAccent,
      handleMoveGroup,
      requestDeleteGroup,
      handleSetGroupWallpaper,
      handleUploadWallpaper,
      handleDeleteGalleryWallpaper,
      handleCycleWallpaper,
      handlePinToDock,
      handleUnpinFromDock,
      handleMoveDockItem,
    }),
    [
      handleChangeAppearance,
      handleChangeEngines,
      handleSelectGroup,
      handleAddGroup,
      handleRenameGroup,
      handleChangeGroupAccent,
      handleMoveGroup,
      requestDeleteGroup,
      handleSetGroupWallpaper,
      handleUploadWallpaper,
      handleDeleteGalleryWallpaper,
      handleCycleWallpaper,
      handlePinToDock,
      handleUnpinFromDock,
      handleMoveDockItem,
    ]
  );
}
