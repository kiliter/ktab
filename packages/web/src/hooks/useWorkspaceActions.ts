import { useCallback } from 'react';
import { arrayMove } from '@dnd-kit/sortable';
import { GROUP_ACCENT_PALETTE, generatePbId, midpointOrder } from '@ktab/shared';
import type { ConfirmDialogState } from '../components/ConfirmDialog';
import type { ContextMenuState } from '../components/ContextMenu';
import { DEFAULT_APPEARANCE } from '../data/seedData';
import { compressWallpaperUpload } from '../icons/iconResolver';
import type { RemoteMergedState } from '../sync/syncEngine';
import type {
  AppearanceConfig,
  BookmarkItem,
  CustomSearchEngine,
  GroupItem,
  OutboxCollection,
  SyncLogEntry,
  WallpaperGalleryItem,
} from '../types';
import { detectImageTone } from '../utils/wallpaperTone';
import { withInitialOrders } from './useWorkspacePersistence';

interface Params {
  groups: GroupItem[];
  setGroups: React.Dispatch<React.SetStateAction<GroupItem[]>>;
  bookmarks: BookmarkItem[];
  setBookmarks: React.Dispatch<React.SetStateAction<BookmarkItem[]>>;
  appearance: AppearanceConfig;
  setAppearance: React.Dispatch<React.SetStateAction<AppearanceConfig>>;
  wallpaperGallery: WallpaperGalleryItem[];
  setWallpaperGallery: React.Dispatch<React.SetStateAction<WallpaperGalleryItem[]>>;
  engines: CustomSearchEngine[];
  setEngines: React.Dispatch<React.SetStateAction<CustomSearchEngine[]>>;
  activeGroupId: string;
  setActiveGroupId: React.Dispatch<React.SetStateAction<string>>;
  activeWallpaperUrl: string | null;
  setSettingsUpdatedAtMs: React.Dispatch<React.SetStateAction<number>>;
  setRenamingGroupId: React.Dispatch<React.SetStateAction<string | null>>;
  setContextMenu: React.Dispatch<React.SetStateAction<ContextMenuState | null>>;
  setConfirmDialog: React.Dispatch<React.SetStateAction<ConfirmDialogState | null>>;
  setModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setTabSwitchDir: React.Dispatch<React.SetStateAction<1 | -1>>;
  enqueueMutation: (
    collection: OutboxCollection,
    recordId: string,
    op: 'upsert' | 'delete',
    payload: Record<string, unknown>,
    updatedAtMs: number
  ) => void;
  broadcastState: (patch: RemoteMergedState) => void;
  pushSyncEvent: (message: string, channel?: SyncLogEntry['channel'], withPulse?: boolean) => void;
  pushNotice: (text: string, kind?: 'launch' | 'info', badge?: string) => void;
  resetAllWorkspaceData: () => Promise<void>;
}

/**
 * Encapsulates all bookmark, group, wallpaper, and settings CRUD mutations with
 * fractional sort indexing, tombstone soft-deletes, outbox queueing, and BroadcastChannel sync.
 */
export function useWorkspaceActions({
  groups,
  setGroups,
  bookmarks,
  setBookmarks,
  appearance,
  setAppearance,
  wallpaperGallery,
  setWallpaperGallery,
  engines,
  setEngines,
  activeGroupId,
  setActiveGroupId,
  activeWallpaperUrl,
  setSettingsUpdatedAtMs,
  setRenamingGroupId,
  setContextMenu,
  setConfirmDialog,
  setModalOpen,
  setTabSwitchDir,
  enqueueMutation,
  broadcastState,
  pushSyncEvent,
  pushNotice,
  resetAllWorkspaceData,
}: Params) {
  const queueSettingsSync = (
    nextAppearance: AppearanceConfig,
    nextEngines: CustomSearchEngine[]
  ) => {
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
  };

  const handleChangeAppearance = (next: AppearanceConfig) => {
    setAppearance(next);
    queueSettingsSync(next, engines);
  };

  const handleChangeEngines = (next: CustomSearchEngine[]) => {
    setEngines(next);
    queueSettingsSync(appearance, next);
  };

  const handleCopyUrl = useCallback(
    (url: string) => {
      navigator.clipboard?.writeText(url).catch(() => {});
      pushNotice(`已复制地址：${url}`, 'info');
    },
    [pushNotice]
  );

  const handleReorderBookmarks = (activeId: string, overId: string) => {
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

    const updated = movedList.map((b) =>
      b.id === activeId ? { ...b, sortOrder: newSortOrder, updatedAtMs: now } : b
    );
    const movedItem = updated.find((b) => b.id === activeId);

    setBookmarks(updated);
    if (movedItem) {
      enqueueMutation(
        'bookmarks',
        movedItem.id,
        'upsert',
        movedItem as unknown as Record<string, unknown>,
        now
      );
    }
    broadcastState({ bookmarks: updated });
    pushSyncEvent('拖拽排序已更新（分数索引单条同步）', 'local');
  };

  const handleSelectGroup = (nextId: string) => {
    if (nextId === activeGroupId) return;
    const oldIdx = groups.findIndex((g) => g.id === activeGroupId);
    const newIdx = groups.findIndex((g) => g.id === nextId);
    setTabSwitchDir(newIdx >= oldIdx ? 1 : -1);
    setActiveGroupId(nextId);
  };

  const handleSaveBookmark = (item: BookmarkItem) => {
    const now = Date.now();
    const exists = bookmarks.some((b) => b.id === item.id);
    const groupSiblings = bookmarks.filter((b) => b.groupId === item.groupId);
    const tailOrder = groupSiblings[groupSiblings.length - 1]?.sortOrder;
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
    enqueueMutation(
      'bookmarks',
      stamped.id,
      'upsert',
      stamped as unknown as Record<string, unknown>,
      now
    );
    broadcastState({ bookmarks: nextList });
    pushSyncEvent(`已同步「${stamped.title}」至本地与云端队列`, 'sse');
  };

  const handleSaveBookmarksBatch = (items: BookmarkItem[]) => {
    if (items.length === 0) return;
    const now = Date.now();
    let nextList = [...bookmarks];
    let lastGroupId = activeGroupId;

    for (const item of items) {
      const exists = nextList.some((b) => b.id === item.id);
      const groupSiblings = nextList.filter((b) => b.groupId === item.groupId);
      const tailOrder = groupSiblings[groupSiblings.length - 1]?.sortOrder;
      const stamped: BookmarkItem = {
        ...item,
        sortOrder: item.sortOrder ?? midpointOrder(tailOrder, undefined),
        updatedAtMs: now,
      };
      nextList = exists
        ? nextList.map((b) => (b.id === stamped.id ? stamped : b))
        : [...nextList, stamped];
      lastGroupId = stamped.groupId;
      enqueueMutation(
        'bookmarks',
        stamped.id,
        'upsert',
        stamped as unknown as Record<string, unknown>,
        now
      );
    }

    setBookmarks(nextList);
    setActiveGroupId(lastGroupId);
    broadcastState({ bookmarks: nextList });
  };

  const handleDuplicateBookmark = (item: BookmarkItem) => {
    const now = Date.now();
    const groupSiblings = bookmarks.filter((b) => b.groupId === item.groupId);
    const tailOrder = groupSiblings[groupSiblings.length - 1]?.sortOrder;
    const copy: BookmarkItem = {
      ...item,
      id: generatePbId(),
      title: `${item.title} 副本`,
      sortOrder: midpointOrder(tailOrder, undefined),
      updatedAtMs: now,
      environments: item.environments?.map((e, i) => ({
        ...e,
        id: `env-${now}-${i}`,
      })),
    };
    const nextList = [...bookmarks, copy];
    setBookmarks(nextList);
    enqueueMutation(
      'bookmarks',
      copy.id,
      'upsert',
      copy as unknown as Record<string, unknown>,
      now
    );
    broadcastState({ bookmarks: nextList });
    pushSyncEvent(`已创建副本「${copy.title}」`, 'local');
    pushNotice(`已创建「${copy.title}」`);
  };

  const handleMoveToGroup = (itemId: string, targetGroupId: string) => {
    const targetGroup = groups.find((g) => g.id === targetGroupId);
    const now = Date.now();
    const nextList = bookmarks.map((b) =>
      b.id === itemId ? { ...b, groupId: targetGroupId, updatedAtMs: now } : b
    );
    const moved = nextList.find((b) => b.id === itemId);
    setBookmarks(nextList);
    if (moved) {
      enqueueMutation(
        'bookmarks',
        moved.id,
        'upsert',
        moved as unknown as Record<string, unknown>,
        now
      );
    }
    broadcastState({ bookmarks: nextList });
    if (targetGroup) {
      pushSyncEvent(`已移动节点至「${targetGroup.name}」`, 'sse');
      pushNotice(`已移动到「${targetGroup.name}」`);
    }
  };

  const handleDeleteBookmark = (id: string) => {
    const target = bookmarks.find((b) => b.id === id);
    const now = Date.now();
    const nextList = bookmarks.filter((b) => b.id !== id);
    setBookmarks(nextList);
    if (target) {
      enqueueMutation(
        'bookmarks',
        target.id,
        'delete',
        { ...target, updatedAtMs: now, deletedAtMs: now } as unknown as Record<string, unknown>,
        now
      );
      broadcastState({ bookmarks: nextList });
      pushSyncEvent(`已删除「${target.title}」（写入 Tombstone）`, 'sse');
      pushNotice(`已删除「${target.title}」`);
    }
  };

  const requestDeleteBookmark = (id: string, closeEditModal = false) => {
    const target = bookmarks.find((b) => b.id === id);
    if (!target) return;
    const envHint =
      target.environments && target.environments.length > 0
        ? `（含 ${target.environments.length} 个关联环境地址）`
        : '';
    setConfirmDialog({
      title: `删除节点「${target.title}」？`,
      description: `确认移除该快捷方式${envHint}吗？删除操作将同步到所有设备。`,
      confirmText: '确认删除',
      onConfirm: () => {
        handleDeleteBookmark(id);
        if (closeEditModal) setModalOpen(false);
      },
    });
  };

  const handleAddGroup = (name: string) => {
    const now = Date.now();
    const tailOrder = groups[groups.length - 1]?.sortOrder;
    const nextGroup: GroupItem = {
      id: generatePbId(),
      name,
      accent: GROUP_ACCENT_PALETTE[groups.length % GROUP_ACCENT_PALETTE.length],
      sortOrder: midpointOrder(tailOrder, undefined),
      updatedAtMs: now,
    };
    const nextGroups = [...groups, nextGroup];
    setGroups(nextGroups);
    setActiveGroupId(nextGroup.id);
    enqueueMutation(
      'groups',
      nextGroup.id,
      'upsert',
      nextGroup as unknown as Record<string, unknown>,
      now
    );
    broadcastState({ groups: nextGroups });
    pushSyncEvent(`新建空间分组「${name}」`, 'sse');
  };

  const handleRenameGroup = (id: string, name: string) => {
    const trimmed = name.trim();
    setRenamingGroupId(null);
    if (!trimmed) return;
    const now = Date.now();
    const nextGroups = groups.map((g) =>
      g.id === id ? { ...g, name: trimmed, updatedAtMs: now } : g
    );
    const updated = nextGroups.find((g) => g.id === id);
    setGroups(nextGroups);
    if (updated) {
      enqueueMutation(
        'groups',
        updated.id,
        'upsert',
        updated as unknown as Record<string, unknown>,
        now
      );
    }
    broadcastState({ groups: nextGroups });
    pushSyncEvent(`分组已重命名为「${trimmed}」`, 'sse');
    pushNotice(`已重命名为「${trimmed}」`);
  };

  const handleChangeGroupAccent = (id: string, accent: string) => {
    const now = Date.now();
    const nextGroups = groups.map((g) =>
      g.id === id ? { ...g, accent, updatedAtMs: now } : g
    );
    const updated = nextGroups.find((g) => g.id === id);
    setGroups(nextGroups);
    setContextMenu((curr) =>
      curr?.kind === 'group' && curr.group.id === id
        ? { ...curr, group: { ...curr.group, accent } }
        : curr
    );
    if (updated) {
      enqueueMutation(
        'groups',
        updated.id,
        'upsert',
        updated as unknown as Record<string, unknown>,
        now
      );
    }
    broadcastState({ groups: nextGroups });
    pushSyncEvent('已更新分组色标', 'sse');
  };

  const handleMoveGroup = (id: string, direction: 'left' | 'right') => {
    const idx = groups.findIndex((g) => g.id === id);
    if (idx === -1) return;
    const targetIdx = direction === 'left' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= groups.length) return;

    const now = Date.now();
    const moved = arrayMove(groups, idx, targetIdx);
    const prevOrder = targetIdx > 0 ? moved[targetIdx - 1]?.sortOrder : undefined;
    const nextOrder = targetIdx < moved.length - 1 ? moved[targetIdx + 1]?.sortOrder : undefined;
    const newOrder = midpointOrder(prevOrder, nextOrder);
    const nextGroups = moved.map((g) =>
      g.id === id ? { ...g, sortOrder: newOrder, updatedAtMs: now } : g
    );
    const updated = nextGroups.find((g) => g.id === id);
    setGroups(nextGroups);
    if (updated) {
      enqueueMutation(
        'groups',
        updated.id,
        'upsert',
        updated as unknown as Record<string, unknown>,
        now
      );
    }
    broadcastState({ groups: nextGroups });
    pushSyncEvent('已调整空间分组排序', 'sse');
  };

  const handleDeleteGroup = (id: string) => {
    if (groups.length <= 1) {
      pushNotice('至少需要保留 1 个空间分组');
      return;
    }
    const now = Date.now();
    const target = groups.find((g) => g.id === id);
    const remaining = groups.filter((g) => g.id !== id);
    const fallbackGroup = remaining[0];
    const affectedBookmarks = bookmarks.filter((b) => b.groupId === id);

    let nextBookmarks = bookmarks;
    if (affectedBookmarks.length > 0 && fallbackGroup) {
      nextBookmarks = bookmarks.map((b) =>
        b.groupId === id ? { ...b, groupId: fallbackGroup.id, updatedAtMs: now } : b
      );
      setBookmarks(nextBookmarks);
      for (const bm of affectedBookmarks) {
        const moved = { ...bm, groupId: fallbackGroup.id, updatedAtMs: now };
        enqueueMutation(
          'bookmarks',
          moved.id,
          'upsert',
          moved as unknown as Record<string, unknown>,
          now
        );
      }
    }

    setGroups(remaining);
    if (activeGroupId === id && fallbackGroup) {
      setActiveGroupId(fallbackGroup.id);
    }
    if (target) {
      enqueueMutation(
        'groups',
        target.id,
        'delete',
        { ...target, updatedAtMs: now, deletedAtMs: now } as unknown as Record<string, unknown>,
        now
      );
      broadcastState({ groups: remaining, bookmarks: nextBookmarks });
      pushSyncEvent(`已删除分组「${target.name}」`, 'sse');
      pushNotice(
        affectedBookmarks.length > 0 && fallbackGroup
          ? `已删除「${target.name}」，${affectedBookmarks.length} 个节点已移入「${fallbackGroup.name}」`
          : `已删除分组「${target.name}」`
      );
    }
  };

  const requestDeleteGroup = (id: string) => {
    if (groups.length <= 1) {
      pushNotice('至少需要保留 1 个空间分组');
      return;
    }
    const target = groups.find((g) => g.id === id);
    if (!target) return;
    const remaining = groups.filter((g) => g.id !== id);
    const fallbackGroup = remaining[0];
    const movedCount = bookmarks.filter((b) => b.groupId === id).length;

    setConfirmDialog({
      title: `删除空间分组「${target.name}」？`,
      description:
        movedCount > 0 && fallbackGroup
          ? `该分组下仍有 ${movedCount} 个快捷节点，删除分组后这些节点不会丢失，会自动迁移到「${fallbackGroup.name}」。`
          : '确认删除该空分组吗？删除后对应的分组壁纸配置也将一并移除。',
      confirmText: '确认删除',
      onConfirm: () => handleDeleteGroup(id),
    });
  };

  const handleSetGroupWallpaper = (groupId: string, url: string | undefined) => {
    const now = Date.now();
    const nextGroups = groups.map((g) =>
      g.id === groupId ? { ...g, wallpaperUrl: url, updatedAtMs: now } : g
    );
    const updated = nextGroups.find((g) => g.id === groupId);
    setGroups(nextGroups);
    if (updated) {
      enqueueMutation(
        'groups',
        updated.id,
        'upsert',
        updated as unknown as Record<string, unknown>,
        now
      );
    }
    broadcastState({ groups: nextGroups });
    pushSyncEvent(
      url
        ? `已更新「${updated?.name ?? '分组'}」专属背景图`
        : `「${updated?.name ?? '分组'}」已恢复跟随全局背景`,
      'sse'
    );
    pushNotice(url ? `已更新「${updated?.name ?? '当前分组'}」背景图` : '已恢复跟随全局背景');
  };

  const handleUploadWallpaper = (file: File, targetGroupId: string | 'global') => {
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
        const nextGallery = [galleryItem, ...wallpaperGallery];
        setWallpaperGallery(nextGallery);
        enqueueMutation(
          'wallpapers',
          galleryItem.id,
          'upsert',
          { ...galleryItem, thumbDataUrl } as unknown as Record<string, unknown>,
          now
        );
        broadcastState({ wallpapers: nextGallery });

        if (targetGroupId === 'global') {
          handleChangeAppearance({
            ...appearance,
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
  };

  const handleDeleteGalleryWallpaper = (id: string) => {
    const target = wallpaperGallery.find((w) => w.id === id);
    const now = Date.now();
    const nextGallery = wallpaperGallery.filter((w) => w.id !== id);
    setWallpaperGallery(nextGallery);
    if (target) {
      enqueueMutation(
        'wallpapers',
        target.id,
        'delete',
        { ...target, updatedAtMs: now, deletedAtMs: now } as unknown as Record<string, unknown>,
        now
      );
      broadcastState({ wallpapers: nextGallery });
    }
  };

  const handleCycleWallpaper = () => {
    if (wallpaperGallery.length === 0) return;
    const currIdx = wallpaperGallery.findIndex((w) => w.url === activeWallpaperUrl);
    const next = wallpaperGallery[(currIdx + 1) % wallpaperGallery.length];
    if (next) {
      handleSetGroupWallpaper(activeGroupId, next.url);
    }
  };

  const handleExportJson = () => {
    const payload = {
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      groups,
      bookmarks,
      engines,
      appearance,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ktab-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushNotice('已导出 ktab 全量 JSON 备份');
  };

  const handleImportJson = (file: File) => {
    const reader = new FileReader();
    reader.onerror = () => {
      pushNotice('读取备份文件失败，请重试');
    };
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Record<string, unknown>;
        if (!parsed || typeof parsed !== 'object') {
          pushNotice('JSON 文件格式无效');
          return;
        }

        let importedAny = false;

        if (Array.isArray(parsed.groups)) {
          const validGroups: GroupItem[] = parsed.groups
            .filter(
              (g): g is Record<string, unknown> =>
                Boolean(g) &&
                typeof g === 'object' &&
                typeof (g as Record<string, unknown>).id === 'string' &&
                Boolean((g as Record<string, unknown>).id) &&
                typeof (g as Record<string, unknown>).name === 'string' &&
                Boolean(String((g as Record<string, unknown>).name).trim())
            )
            .map((g, idx) => ({
              id: String(g.id),
              name: String(g.name).trim(),
              accent:
                typeof g.accent === 'string' && g.accent
                  ? g.accent
                  : GROUP_ACCENT_PALETTE[idx % GROUP_ACCENT_PALETTE.length],
              wallpaperUrl:
                typeof g.wallpaperUrl === 'string' && g.wallpaperUrl
                  ? g.wallpaperUrl
                  : undefined,
              sortOrder: typeof g.sortOrder === 'number' ? g.sortOrder : undefined,
              updatedAtMs: typeof g.updatedAtMs === 'number' ? g.updatedAtMs : Date.now(),
            }));
          if (validGroups.length > 0) {
            setGroups(withInitialOrders(validGroups));
            importedAny = true;
          }
        }

        if (Array.isArray(parsed.bookmarks)) {
          const validBookmarks: BookmarkItem[] = parsed.bookmarks
            .filter(
              (b): b is Record<string, unknown> =>
                Boolean(b) &&
                typeof b === 'object' &&
                typeof (b as Record<string, unknown>).id === 'string' &&
                Boolean((b as Record<string, unknown>).id) &&
                typeof (b as Record<string, unknown>).groupId === 'string' &&
                Boolean((b as Record<string, unknown>).groupId) &&
                typeof (b as Record<string, unknown>).title === 'string' &&
                Boolean(String((b as Record<string, unknown>).title).trim()) &&
                typeof (b as Record<string, unknown>).url === 'string' &&
                Boolean(String((b as Record<string, unknown>).url).trim())
            )
            .map((b) => ({
              id: String(b.id),
              groupId: String(b.groupId),
              title: String(b.title).trim(),
              url: String(b.url).trim(),
              environments: Array.isArray(b.environments)
                ? (b.environments as BookmarkItem['environments'])
                : undefined,
              iconType:
                b.iconType === 'brand' || b.iconType === 'uploaded' || b.iconType === 'letter'
                  ? b.iconType
                  : 'letter',
              iconValue:
                typeof b.iconValue === 'string' ? b.iconValue : String(b.title).slice(0, 2),
              accentColor:
                typeof b.accentColor === 'string' && b.accentColor ? b.accentColor : '#2563EB',
              sourceTag:
                typeof b.sourceTag === 'string'
                  ? (b.sourceTag as BookmarkItem['sourceTag'])
                  : 'L4 首字徽章',
              subtitle: typeof b.subtitle === 'string' ? b.subtitle : undefined,
              sortOrder: typeof b.sortOrder === 'number' ? b.sortOrder : undefined,
              updatedAtMs: typeof b.updatedAtMs === 'number' ? b.updatedAtMs : Date.now(),
            }));
          setBookmarks(withInitialOrders(validBookmarks));
          importedAny = true;
        }

        if (Array.isArray(parsed.engines)) {
          const validEngines: CustomSearchEngine[] = parsed.engines
            .filter(
              (e): e is Record<string, unknown> =>
                Boolean(e) &&
                typeof e === 'object' &&
                typeof (e as Record<string, unknown>).id === 'string' &&
                typeof (e as Record<string, unknown>).name === 'string' &&
                typeof (e as Record<string, unknown>).urlTemplate === 'string'
            )
            .map((e) => ({
              id: String(e.id),
              name: String(e.name),
              iconSrc: typeof e.iconSrc === 'string' ? e.iconSrc : undefined,
              urlTemplate: String(e.urlTemplate),
              placeholder:
                typeof e.placeholder === 'string'
                  ? e.placeholder
                  : `在 ${String(e.name)} 中搜索...`,
            }));
          if (validEngines.length > 0) {
            setEngines(validEngines);
            importedAny = true;
          }
        }

        if (parsed.appearance && typeof parsed.appearance === 'object') {
          setAppearance({
            ...DEFAULT_APPEARANCE,
            ...(parsed.appearance as Partial<AppearanceConfig>),
          });
          importedAny = true;
        }

        if (importedAny) {
          pushSyncEvent(`已从 ${file.name} 恢复全量备份`, 'local', true);
        } else {
          pushNotice('备份文件中未检测到有效的分组或节点数据');
        }
      } catch {
        pushNotice('JSON 文件格式无效');
      }
    };
    reader.readAsText(file);
  };

  const handleResetDemo = async () => {
    await resetAllWorkspaceData();
    pushSyncEvent('已重置全部本地数据', 'local', true);
    pushNotice('已恢复默认工作台数据');
  };

  return {
    handleChangeAppearance,
    handleChangeEngines,
    handleCopyUrl,
    handleReorderBookmarks,
    handleSelectGroup,
    handleSaveBookmark,
    handleSaveBookmarksBatch,
    handleDuplicateBookmark,
    handleMoveToGroup,
    requestDeleteBookmark,
    handleAddGroup,
    handleRenameGroup,
    handleChangeGroupAccent,
    handleMoveGroup,
    requestDeleteGroup,
    handleSetGroupWallpaper,
    handleUploadWallpaper,
    handleDeleteGalleryWallpaper,
    handleCycleWallpaper,
    handleExportJson,
    handleImportJson,
    handleResetDemo,
  };
}
