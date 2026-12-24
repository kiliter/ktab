import { useMemo, useRef } from 'react';
import type { ConfirmDialogState } from '../components/ConfirmDialog';
import type { ContextMenuState } from '../components/ContextMenu';
import type { LocalWorkspaceSnapshot } from '../db/localDb';
import type { RemoteMergedState } from '../sync/syncEngine';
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
} from '../types';
import { useBackupActions } from './actions/useBackupActions';
import { useBookmarkActions } from './actions/useBookmarkActions';
import { useFolderActions } from './actions/useFolderActions';
import { useGroupWallpaperActions } from './actions/useGroupWallpaperActions';

interface Params {
  latestSnapshotRef: React.MutableRefObject<LocalWorkspaceSnapshot>;
  setGroups: React.Dispatch<React.SetStateAction<GroupItem[]>>;
  setBookmarks: React.Dispatch<React.SetStateAction<BookmarkItem[]>>;
  setAppearance: React.Dispatch<React.SetStateAction<AppearanceConfig>>;
  setWallpaperGallery: React.Dispatch<React.SetStateAction<WallpaperGalleryItem[]>>;
  setEngines: React.Dispatch<React.SetStateAction<CustomSearchEngine[]>>;
  setActiveGroupId: React.Dispatch<React.SetStateAction<string>>;
  activeWallpaperUrl: string | null;
  setSettingsUpdatedAtMs: React.Dispatch<React.SetStateAction<number>>;
  setRenamingGroupId: React.Dispatch<React.SetStateAction<string | null>>;
  setContextMenu: React.Dispatch<React.SetStateAction<ContextMenuState | null>>;
  setConfirmDialog: React.Dispatch<React.SetStateAction<ConfirmDialogState | null>>;
  setModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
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
  resetAllWorkspaceData: () => Promise<void>;
}

/**
 * Composes stable, domain-cohesive workspace mutation hooks (bookmarks, groups/wallpapers, JSON backup)
 * backed by `latestSnapshotRef` so returned callbacks never invalidate child `React.memo` trees.
 */
export function useWorkspaceActions(params: Params) {
  const activeWallpaperUrlRef = useRef(params.activeWallpaperUrl);
  activeWallpaperUrlRef.current = params.activeWallpaperUrl;

  const bookmarkActions = useBookmarkActions({
    latestSnapshotRef: params.latestSnapshotRef,
    setBookmarks: params.setBookmarks,
    setAppearance: params.setAppearance,
    setSettingsUpdatedAtMs: params.setSettingsUpdatedAtMs,
    setActiveGroupId: params.setActiveGroupId,
    setConfirmDialog: params.setConfirmDialog,
    setModalOpen: params.setModalOpen,
    enqueueMutation: params.enqueueMutation,
    broadcastState: params.broadcastState,
    pushSyncEvent: params.pushSyncEvent,
    pushNotice: params.pushNotice,
  });

  const groupWallpaperActions = useGroupWallpaperActions({
    latestSnapshotRef: params.latestSnapshotRef,
    activeWallpaperUrlRef,
    setGroups: params.setGroups,
    setBookmarks: params.setBookmarks,
    setAppearance: params.setAppearance,
    setWallpaperGallery: params.setWallpaperGallery,
    setEngines: params.setEngines,
    setActiveGroupId: params.setActiveGroupId,
    setSettingsUpdatedAtMs: params.setSettingsUpdatedAtMs,
    setRenamingGroupId: params.setRenamingGroupId,
    setContextMenu: params.setContextMenu,
    setConfirmDialog: params.setConfirmDialog,
    setTabSwitchDir: params.setTabSwitchDir,
    enqueueMutation: params.enqueueMutation,
    broadcastState: params.broadcastState,
    pushSyncEvent: params.pushSyncEvent,
    pushNotice: params.pushNotice,
  });

  const folderActions = useFolderActions({
    latestSnapshotRef: params.latestSnapshotRef,
    setAppearance: params.setAppearance,
    setSettingsUpdatedAtMs: params.setSettingsUpdatedAtMs,
    setConfirmDialog: params.setConfirmDialog,
    enqueueMutation: params.enqueueMutation,
    broadcastState: params.broadcastState,
    pushSyncEvent: params.pushSyncEvent,
    pushNotice: params.pushNotice,
  });

  const backupActions = useBackupActions({
    latestSnapshotRef: params.latestSnapshotRef,
    setGroups: params.setGroups,
    setBookmarks: params.setBookmarks,
    setAppearance: params.setAppearance,
    setEngines: params.setEngines,
    setActiveGroupId: params.setActiveGroupId,
    setSettingsUpdatedAtMs: params.setSettingsUpdatedAtMs,
    enqueueMutation: params.enqueueMutation,
    broadcastState: params.broadcastState,
    pushSyncEvent: params.pushSyncEvent,
    pushNotice: params.pushNotice,
    resetAllWorkspaceData: params.resetAllWorkspaceData,
  });

  return useMemo(
    () => ({
      ...bookmarkActions,
      ...groupWallpaperActions,
      ...folderActions,
      ...backupActions,
    }),
    [bookmarkActions, groupWallpaperActions, folderActions, backupActions]
  );
}
