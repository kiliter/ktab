import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  defaultDropAnimationSideEffects,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DropAnimation,
} from '@dnd-kit/core';
import { Check, ExternalLink } from 'lucide-react';
import {
  fetchSystemUpdateStatus,
  readCachedAdminUpdateHint,
} from './auth/updateClient';
import {
  fetchAccountSecurity,
  fetchSystemStatus,
  getDefaultServerUrl,
  validateAndRefreshSession,
} from './auth/webauthnClient';
import { consumeRestoredBackupNotice } from './db/localDb';
import { AssetUpdateBanner } from './components/AssetUpdateBanner';
import {
  BottomDock,
  BOTTOM_DOCK_DROPPABLE_ID,
  type DockPinnedSignal,
} from './components/BottomDock';
import { CalendarWidget } from './components/CalendarWidget';
import { ConfirmDialog, type ConfirmDialogState } from './components/ConfirmDialog';
import { ContextMenu, type ContextMenuState } from './components/ContextMenu';
import { DaylightCanvas } from './components/DaylightCanvas';
import { GoldParticleCanvas } from './components/GoldParticleCanvas';
import { HeroClock } from './components/HeroClock';
import { PrismSearchBar } from './components/PrismSearchBar';
import { DragOverlayTile, ShortcutCard } from './components/ShortcutCard';
import {
  DragOverlayFolder,
  SilkFolderFrame,
  parseFolderDroppableId,
  parseFolderSortableId,
  toFolderSortableId,
} from './components/SilkFolderFrame';
import { TopDock } from './components/TopDock';
import { isRunningInExtensionHost } from './bridge/extensionBridge';
import { EMPTY_SECURITY } from './data/seedData';
import { setMeta } from './db/localDb';
import { useExtensionBridgeSync } from './hooks/useExtensionBridgeSync';
import { useStaticAssetUpdatePrompt } from './hooks/useStaticAssetUpdatePrompt';
import { useTimeoutRef } from './hooks/useTimeoutRef';
import { useWorkspaceActions } from './hooks/useWorkspaceActions';
import { useWorkspacePersistence } from './hooks/useWorkspacePersistence';
import { useWorkspaceSync } from './hooks/useWorkspaceSync';
import type { RemoteMergedState } from './sync/syncEngine';
import type {
  AuthMethod,
  BookmarkItem,
  GridPosition,
  GroupItem,
  UserSession,
  WorkspaceFolder,
} from './types';
import { isEditableTarget } from './utils/browserIo';
import {
  computeFreeGridDropUpdate,
  resolveFreeGridLayout,
  type FreeGridItemSpec,
} from './utils/freeGrid';
import {
  clampFolderCols,
  clampFolderRows,
} from './hooks/actions/useFolderActions';
import {
  preloadWallpapers,
  seedWallpaperTones,
  useWallpaperTone,
} from './utils/wallpaperTone';

// 按需懒加载低频模态框与登录/初始化视图，配合按钮悬停预热实现 0ms 秒开且首屏主包减负 ~45%
const loadAuthPage = () =>
  import('./components/AuthPage').then((m) => ({ default: m.AuthPage }));
const loadSetupWizardPage = () =>
  import('./components/SetupWizardPage').then((m) => ({ default: m.SetupWizardPage }));
const loadShortcutModal = () =>
  import('./components/ShortcutModal').then((m) => ({ default: m.ShortcutModal }));
const loadCreateFolderModal = () =>
  import('./components/CreateFolderModal').then((m) => ({ default: m.CreateFolderModal }));
const loadSettingsModal = () =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }));
const loadQuickCaptureModal = () =>
  import('./components/QuickCaptureModal').then((m) => ({ default: m.QuickCaptureModal }));
const loadExtensionGuideModal = () =>
  import('./components/ExtensionGuideModal').then((m) => ({
    default: m.ExtensionGuideModal,
  }));

const LazyAuthPage = lazy(loadAuthPage);
const LazySetupWizardPage = lazy(loadSetupWizardPage);
const LazyShortcutModal = lazy(loadShortcutModal);
const LazyCreateFolderModal = lazy(loadCreateFolderModal);
const LazySettingsModal = lazy(loadSettingsModal);
const LazyQuickCaptureModal = lazy(loadQuickCaptureModal);
const LazyExtensionGuideModal = lazy(loadExtensionGuideModal);

interface NoticeToast {
  id: number;
  text: string;
  badge?: string;
  kind: 'launch' | 'info';
}

const AUTH_METHOD_LABELS: Record<AuthMethod, string> = {
  passkey: 'Passkey 通行密钥',
  totp: 'TOTP 动态口令',
  password: '密码',
  'password+totp': '密码 + TOTP 2FA',
};

const DROP_ANIMATION: DropAnimation = {
  duration: 240,
  easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
  sideEffects: defaultDropAnimationSideEffects({
    styles: {
      active: {
        opacity: '0.35',
      },
    },
  }),
};

const WORKSPACE_ROOT_DROPPABLE_ID = 'workspace-root-dropzone';
const FREE_GRID_GAP_X = 10; // gap-x-2.5
const FREE_GRID_GAP_Y = 16; // gap-y-4
const MAX_FREE_GRID_ROWS = 200;
const EMPTY_BOOKMARKS: BookmarkItem[] = [];

/**
 * 拖拽期 1:1 对齐虚化落点网格背景层（不传 freeDropTarget，消除鼠标跨格移动每帧数百个 DOM 槽位的 VDOM Diff）
 */
const FreeGridGuideLayer: React.FC<{
  rows: number;
  cols: number;
  compact: boolean;
}> = React.memo(({ rows, cols, compact }) => {
  const slotSizeClass = compact
    ? 'w-[50px] h-[50px] rounded-[14px]'
    : 'w-[58px] h-[58px] rounded-[16px]';
  const cells: React.ReactNode[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      cells.push(
        <div
          key={`guide-${r}-${c}`}
          aria-hidden="true"
          style={{
            gridColumn: `${c + 1} / span 1`,
            gridRow: `${r + 1} / span 1`,
          }}
          className="pointer-events-none z-0 flex justify-center items-start"
        >
          <div className={`free-grid-guide-slot ${slotSizeClass}`} />
        </div>
      );
    }
  }
  return <>{cells}</>;
});

FreeGridGuideLayer.displayName = 'FreeGridGuideLayer';

function resolveResponsiveGridCols(configuredCols: number, viewportWidth: number): number {
  if (viewportWidth >= 1024) return configuredCols || 14;
  if (viewportWidth >= 768) {
    if (configuredCols <= 8) return 6;
    if (configuredCols <= 10) return 8;
    if (configuredCols <= 12) return 9;
    if (configuredCols >= 16) return 12;
    return 11;
  }
  if (viewportWidth >= 640) {
    if (configuredCols <= 8) return 5;
    if (configuredCols <= 10) return 6;
    if (configuredCols <= 12) return 7;
    return 8;
  }
  if (configuredCols <= 8) return 3;
  if (configuredCols <= 12) return 4;
  return 5;
}

const WorkspaceRootDropZone: React.FC<{
  minHeightPx: number;
  children: React.ReactNode;
}> = ({ minHeightPx, children }) => {
  const { setNodeRef } = useDroppable({ id: WORKSPACE_ROOT_DROPPABLE_ID });
  return (
    <div
      ref={setNodeRef}
      style={{ minHeight: `${minHeightPx}px` }}
      className="workspace-root-dropzone rounded-2xl"
    >
      {children}
    </div>
  );
};

export function App() {
  const pushSyncEventRef = useRef<
    ((msg: string, ch?: 'local' | 'sse' | 'extension') => void) | null
  >(null);

  const {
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
    userSession,
    setUserSession,
    security,
    setSecurity,
    setSettingsUpdatedAtMs,
    activeGroupId,
    setActiveGroupId,
    dbHydrated,
    latestSnapshotRef,
    resetAllWorkspaceData,
  } = useWorkspacePersistence(() => {
    pushSyncEventRef.current?.('IndexedDB 本地全量数据已水合', 'local');
  });

  const handleRemoteStateMerged = useCallback(
    (merged: RemoteMergedState) => {
      if (merged.groups && merged.groups.length > 0) setGroups(merged.groups);
      if (merged.bookmarks !== undefined) setBookmarks(merged.bookmarks);
      if (merged.wallpapers !== undefined) setWallpaperGallery(merged.wallpapers);
      if (merged.appearance) {
        setAppearance((prev) => ({ ...prev, ...merged.appearance }));
      }
      if (merged.engines && merged.engines.length > 0) {
        setEngines(merged.engines);
      }
      if (merged.settingsUpdatedAtMs) {
        setSettingsUpdatedAtMs(merged.settingsUpdatedAtMs);
      }
    },
    [
      setGroups,
      setBookmarks,
      setWallpaperGallery,
      setAppearance,
      setEngines,
      setSettingsUpdatedAtMs,
    ]
  );

  const {
    syncPulseKey,
    syncing,
    syncState,
    syncLogs,
    pushSyncEvent,
    clearSyncLogs,
    enqueueMutation,
    broadcastState,
    syncNow,
  } = useWorkspaceSync({
    userSession,
    latestSnapshotRef,
    onRemoteStateMerged: handleRemoteStateMerged,
  });
  pushSyncEventRef.current = pushSyncEvent;

  const [bootPhase, setBootPhase] = useState<'checking' | 'setup' | 'ready'>('checking');
  const [viewMode, setViewMode] = useState<'workspace' | 'auth'>('workspace');
  const [tabSwitchDir, setTabSwitchDir] = useState<1 | -1>(1);
  const [gridSwitchSeq, setGridSwitchSeq] = useState(0);
  const [waveAnimating, setWaveAnimating] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<BookmarkItem | null>(null);
  const pendingTargetFolderIdRef = useRef<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [extensionGuideOpen, setExtensionGuideOpen] = useState(false);
  const inExtensionHost = useMemo(() => isRunningInExtensionHost(), []);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [activeDragFolderSize, setActiveDragFolderSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [dragPreview, setDragPreview] = useState<{
    bookmarkId: string;
    targetFolderId: string | null;
    overEntryId?: string;
  } | null>(null);
  const [freeDropTarget, setFreeDropTarget] = useState<{
    col: number;
    row: number;
    w: number;
    h: number;
  } | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440
  );
  const [overFolderId, setOverFolderId] = useState<string | null>(null);
  // 拖拽期与松手后短暂保底的画布行数（只扩不缩，松手后若仍在下方视口则保底防跳屏，随用户向上滚回自然收回）
  const [dragMinRows, setDragMinRows] = useState(0);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const desktopGridRef = useRef<HTMLDivElement | null>(null);
  const lastDragSnapshotRef = useRef<{
    activeId: string;
    overId: string | null;
    translated: { left: number; top: number; width: number; height: number } | null;
  } | null>(null);
  const latestFreeDropTargetRef = useRef<{
    col: number;
    row: number;
    w: number;
    h: number;
  } | null>(null);
  const pendingWheelDeltaRef = useRef(0);
  const compactColsMigratedRef = useRef(false);
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [toast, setToast] = useState<NoticeToast | null>(null);
  const [hasSystemUpdate, setHasSystemUpdate] = useState<boolean>(() =>
    Boolean(readCachedAdminUpdateHint()?.hasUpdate)
  );

  const {
    assetUpdatePrompt,
    assetReloading,
    onRefreshStaticAssets,
    onDismissAssetPrompt,
  } = useStaticAssetUpdatePrompt();

  const quickUploadInputRef = useRef<HTMLInputElement>(null);
  const uploadTargetGroupIdRef = useRef<string | null>(null);
  const toastTimer = useTimeoutRef();
  const waveTimer = useTimeoutRef();

  // Check real backend system initialization status on boot & validate saved session token
  useEffect(() => {
    let cancelled = false;
    const serverUrl = userSession?.serverUrl || getDefaultServerUrl();
    const restoredFile = consumeRestoredBackupNotice();

    void fetchSystemStatus(serverUrl).then(async (status) => {
      if (cancelled) return;
      if (status.reachable && !status.initialized) {
        setUserSession(null);
        setBootPhase('setup');
        return;
      }

      if (userSession?.token) {
        const verified = await validateAndRefreshSession(userSession);
        if (cancelled) return;
        if (!verified.valid) {
          setUserSession(null);
          if (restoredFile) {
            pushNotice(`已回滚至备份 ${restoredFile}，请使用该时间点的账号重新登录`);
          }
        } else {
          if (
            verified.session &&
            (verified.session.role !== userSession.role ||
              verified.session.token !== userSession.token ||
              verified.session.displayName !== userSession.displayName)
          ) {
            setUserSession(verified.session);
          }
          if (restoredFile) {
            pushNotice(`已从 WebDAV 备份 ${restoredFile} 恢复全站数据`);
          }
        }
      }
      setBootPhase('ready');
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(userSession?.token)]);

  // Load real Passkey & TOTP security status from PocketBase whenever a real session is active
  useEffect(() => {
    if (!userSession?.token || !userSession?.serverUrl) {
      setSecurity(EMPTY_SECURITY);
      return;
    }
    let cancelled = false;
    void fetchAccountSecurity(userSession.serverUrl, userSession.token)
      .then((sec) => {
        if (!cancelled) setSecurity(sec);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userSession?.serverUrl, userSession?.token, setSecurity]);

  // 管理员登录后空闲延迟读取本地 SQLite 缓存的更新提醒状态（10 分钟 sessionStorage 节流，0 阻塞、0 GitHub 实时请求）
  useEffect(() => {
    if (
      !userSession?.token ||
      !userSession?.serverUrl ||
      userSession.role !== 'admin'
    ) {
      setHasSystemUpdate(false);
      return;
    }
    const cached = readCachedAdminUpdateHint();
    if (cached) {
      setHasSystemUpdate(cached.hasUpdate);
      return;
    }
    const serverUrl = userSession.serverUrl;
    const token = userSession.token;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void fetchSystemUpdateStatus(serverUrl, token)
        .then((st) => {
          if (!cancelled) setHasSystemUpdate(Boolean(st.hasUpdate));
        })
        .catch(() => {});
    }, 1800);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [userSession?.serverUrl, userSession?.token, userSession?.role]);

  useEffect(() => {
    seedWallpaperTones(wallpaperGallery);
    preloadWallpapers([
      appearance.customWallpaperUrl,
      ...groups.map((g) => g.wallpaperUrl),
      ...wallpaperGallery.map((w) => w.url),
    ]);
  }, [groups, wallpaperGallery, appearance.customWallpaperUrl]);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--glass-opacity', String(appearance.glassOpacity));
    root.style.setProperty('--halo-intensity', String(appearance.haloIntensity));
  }, [appearance.glassOpacity, appearance.haloIntensity]);

  const wallpaperPool = useMemo(() => {
    const set = new Set<string>();
    if (appearance.wallpaperPreset === 'custom' && appearance.customWallpaperUrl) {
      set.add(appearance.customWallpaperUrl);
    }
    for (const g of groups) {
      if (g.wallpaperUrl) set.add(g.wallpaperUrl);
    }
    return Array.from(set);
  }, [groups, appearance.wallpaperPreset, appearance.customWallpaperUrl]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    })
  );

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId) ?? groups[0],
    [groups, activeGroupId]
  );

  const activeWallpaperUrl = useMemo(() => {
    if (activeGroup?.wallpaperUrl) return activeGroup.wallpaperUrl;
    if (appearance.wallpaperPreset === 'custom' && appearance.customWallpaperUrl) {
      return appearance.customWallpaperUrl;
    }
    return null;
  }, [activeGroup, appearance.wallpaperPreset, appearance.customWallpaperUrl]);

  const wallpaperTone = useWallpaperTone(activeWallpaperUrl);
  const isDarkWp = wallpaperTone === 'dark';

  useExtensionBridgeSync({
    userSession,
    groups,
    activeWallpaperUrl,
    wallpaperTone,
  });

  const visibleBookmarks = useMemo(
    () => bookmarks.filter((b) => b.groupId === activeGroupId),
    [bookmarks, activeGroupId]
  );

  // 当前空间分组下的《丝之歌》织者阵盘列表
  const activeGroupFolders = useMemo(
    () =>
      (appearance.folders ?? [])
        .filter((f) => f.groupId === activeGroupId)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [appearance.folders, activeGroupId]
  );

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const configuredGridCols = appearance.gridColumns || 14;
  const effectiveGridCols = useMemo(
    () => resolveResponsiveGridCols(configuredGridCols, viewportWidth),
    [configuredGridCols, viewportWidth]
  );
  const isResponsiveNarrow = effectiveGridCols < configuredGridCols;

  const rowHeightPx = appearance.compactCard ? 82 : 92;

  // 合并「桌面自由书签」与「丝之歌文件夹」的统一网格项类型
  type DesktopEntry =
    | { kind: 'bookmark'; id: string; sortOrder: number; item: BookmarkItem }
    | {
        kind: 'folder';
        id: string;
        folderId: string;
        sortOrder: number;
        folder: WorkspaceFolder;
      };

  // 第一层 useMemo：仅随持久态书签与文件夹变化重算，确保每个文件夹数组引用稳定（拖拽期 dragPreview 变化 0 重算）
  const {
    visibleById,
    baseFolderItemsMap,
    persistedBookmarkToFolderMap,
    baseDesktopEntries,
  } = useMemo(() => {
    const byId = new Map<string, BookmarkItem>();
    for (const bm of visibleBookmarks) byId.set(bm.id, bm);

    const assigned = new Set<string>();
    const byFolder = new Map<string, BookmarkItem[]>();
    const persistedBmToFolder = new Map<string, string>();

    for (const folder of activeGroupFolders) {
      const list: BookmarkItem[] = [];
      for (const bmId of folder.bookmarkIds) {
        if (assigned.has(bmId)) continue;
        const hit = byId.get(bmId);
        if (hit) {
          list.push(hit);
          assigned.add(bmId);
          persistedBmToFolder.set(bmId, folder.id);
        }
      }
      byFolder.set(folder.id, list);
    }

    const entries: DesktopEntry[] = [];
    let freeIdx = 0;
    for (const bm of visibleBookmarks) {
      if (assigned.has(bm.id)) continue;
      freeIdx++;
      entries.push({
        kind: 'bookmark',
        id: bm.id,
        sortOrder: bm.sortOrder ?? freeIdx * 1000,
        item: bm,
      });
    }
    for (const folder of activeGroupFolders) {
      entries.push({
        kind: 'folder',
        id: toFolderSortableId(folder.id),
        folderId: folder.id,
        sortOrder: folder.sortOrder,
        folder,
      });
    }
    entries.sort((a, b) => a.sortOrder - b.sortOrder);

    return {
      visibleById: byId,
      baseFolderItemsMap: byFolder,
      persistedBookmarkToFolderMap: persistedBmToFolder,
      baseDesktopEntries: entries,
    };
  }, [visibleBookmarks, activeGroupFolders]);

  // 第二层 useMemo：仅对受 dragPreview 影响的源/目标文件夹派生新数组，未受影响文件夹保持原数组引用命中 React.memo
  const { folderItemsMap, bookmarkToFolderMap, desktopEntries } = useMemo(() => {
    if (!dragPreview) {
      return {
        folderItemsMap: baseFolderItemsMap,
        bookmarkToFolderMap: persistedBookmarkToFolderMap,
        desktopEntries: baseDesktopEntries,
      };
    }

    const movingBm = visibleById.get(dragPreview.bookmarkId);
    if (!movingBm) {
      return {
        folderItemsMap: baseFolderItemsMap,
        bookmarkToFolderMap: persistedBookmarkToFolderMap,
        desktopEntries: baseDesktopEntries,
      };
    }

    const prevFolderId = persistedBookmarkToFolderMap.get(movingBm.id) ?? null;
    if (prevFolderId === dragPreview.targetFolderId) {
      return {
        folderItemsMap: baseFolderItemsMap,
        bookmarkToFolderMap: persistedBookmarkToFolderMap,
        desktopEntries: baseDesktopEntries,
      };
    }

    const nextByFolder = new Map(baseFolderItemsMap);
    const nextBmToFolder = new Map(persistedBookmarkToFolderMap);
    let nextEntries = baseDesktopEntries;

    // 1. 从旧归属实时腾出槽位
    if (prevFolderId !== null) {
      const oldList = nextByFolder.get(prevFolderId);
      if (oldList) {
        nextByFolder.set(
          prevFolderId,
          oldList.filter((b) => b.id !== movingBm.id)
        );
      }
      nextBmToFolder.delete(movingBm.id);
    } else {
      nextEntries = baseDesktopEntries.filter((e) => e.id !== movingBm.id);
    }

    // 2. 若拖入目标文件夹则插入预占槽；若从文件夹拖出到桌面（targetFolderId === null），桌面仅由金色落点框提示，不重复渲染双份实体卡片
    if (dragPreview.targetFolderId !== null) {
      const targetList = [
        ...(nextByFolder.get(dragPreview.targetFolderId) ?? EMPTY_BOOKMARKS),
      ];
      const anchorIdx = dragPreview.overEntryId
        ? targetList.findIndex((b) => b.id === dragPreview.overEntryId)
        : -1;
      if (anchorIdx >= 0) {
        targetList.splice(anchorIdx, 0, movingBm);
      } else {
        targetList.push(movingBm);
      }
      nextByFolder.set(dragPreview.targetFolderId, targetList);
      nextBmToFolder.set(movingBm.id, dragPreview.targetFolderId);
    }

    return {
      folderItemsMap: nextByFolder,
      bookmarkToFolderMap: nextBmToFolder,
      desktopEntries: nextEntries,
    };
  }, [
    visibleById,
    baseFolderItemsMap,
    persistedBookmarkToFolderMap,
    baseDesktopEntries,
    dragPreview,
  ]);

  // 稳定化桌面条目 ID 列表，并计算自由摆放网格的精确 (col, row, w, h) 坐标表
  const desktopEntryIds = useMemo(
    () => desktopEntries.map((entry) => entry.id),
    [desktopEntries]
  );

  const freeGridLayout = useMemo(() => {
    const specs: FreeGridItemSpec[] = desktopEntries.map((entry) =>
      entry.kind === 'folder'
        ? {
            id: entry.id,
            w: Math.max(1, Math.min(clampFolderCols(entry.folder.cols), effectiveGridCols)),
            h: clampFolderRows(entry.folder.rows),
          }
        : { id: entry.id, w: 1, h: 1 }
    );
    return resolveFreeGridLayout(specs, appearance.gridPositions, effectiveGridCols);
  }, [desktopEntries, appearance.gridPositions, effectiveGridCols]);

  const dockItems = useMemo(() => {
    const ids = appearance.dockBookmarkIds;
    if (!ids || ids.length === 0) return [];
    const byId = new Map<string, BookmarkItem>();
    for (const bm of bookmarks) byId.set(bm.id, bm);
    const resolved: BookmarkItem[] = [];
    for (const id of ids) {
      const hit = byId.get(id);
      if (hit) resolved.push(hit);
    }
    return resolved;
  }, [appearance.dockBookmarkIds, bookmarks]);

  const dockIdSet = useMemo(() => new Set(dockItems.map((b) => b.id)), [dockItems]);
  const [dockPinnedSignal, setDockPinnedSignal] = useState<DockPinnedSignal | null>(null);

  const activeDragFolderId = useMemo(
    () => (activeDragId ? parseFolderSortableId(activeDragId) : null),
    [activeDragId]
  );

  const activeDragFolder = useMemo(
    () =>
      activeDragFolderId
        ? activeGroupFolders.find((f) => f.id === activeDragFolderId) ?? null
        : null,
    [activeDragFolderId, activeGroupFolders]
  );

  const activeDragItem = useMemo(
    () =>
      activeDragId && !activeDragFolderId
        ? bookmarks.find((b) => b.id === activeDragId) ?? null
        : null,
    [activeDragId, activeDragFolderId, bookmarks]
  );

  const pushNotice = useCallback(
    (text: string, kind: NoticeToast['kind'] = 'info', badge?: string) => {
      const id = Date.now();
      setToast({ id, text, badge, kind });
      toastTimer.schedule(() => {
        setToast((curr) => (curr?.id === id ? null : curr));
      }, 2200);
    },
    [toastTimer]
  );

  const actions = useWorkspaceActions({
    latestSnapshotRef,
    setGroups,
    setBookmarks,
    setAppearance,
    setWallpaperGallery,
    setEngines,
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
  });

  const handleSelectGroupWithWave = useCallback(
    (nextId: string) => {
      if (nextId === latestSnapshotRef.current.activeGroupId) return;
      actions.handleSelectGroup(nextId);
      setGridSwitchSeq((s) => s + 1);
      setWaveAnimating(true);
      waveTimer.schedule(() => setWaveAnimating(false), 620);
    },
    [latestSnapshotRef, actions, waveTimer]
  );

  const handleAddGroupWithWave = useCallback(
    (name: string) => {
      actions.handleAddGroup(name);
      setGridSwitchSeq((s) => s + 1);
      setWaveAnimating(true);
      waveTimer.schedule(() => setWaveAnimating(false), 620);
    },
    [actions, waveTimer]
  );

  const handleStartRenameGroup = useCallback((id: string) => setRenamingGroupId(id), []);
  const handleCancelRenameGroup = useCallback(() => setRenamingGroupId(null), []);

  const handleOpenGroupMenu = useCallback(
    (e: React.MouseEvent, group: GroupItem) => {
      const { groups: currGroups, bookmarks: currBookmarks } = latestSnapshotRef.current;
      const idx = currGroups.findIndex((g) => g.id === group.id);
      let bookmarkCount = 0;
      for (const b of currBookmarks) {
        if (b.groupId === group.id) bookmarkCount++;
      }
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const isContextClick = e.type === 'contextmenu';
      setContextMenu({
        kind: 'group',
        x: isContextClick ? e.clientX : rect.left,
        y: isContextClick ? e.clientY : rect.bottom + 8,
        group,
        index: idx,
        total: currGroups.length,
        bookmarkCount,
      });
    },
    [latestSnapshotRef]
  );

  const handleLaunchUrl = useCallback(
    (title: string, url: string, badge?: string) => {
      if (latestSnapshotRef.current.appearance.openInNewTab) {
        window.open(url, '_blank', 'noopener,noreferrer');
      } else {
        window.location.href = url;
      }
      pushNotice(`已打开 ${title}`, 'launch', badge);
    },
    [latestSnapshotRef, pushNotice]
  );

  const handleEditBookmark = useCallback((bm: BookmarkItem) => {
    pendingTargetFolderIdRef.current = null;
    setEditingItem(bm);
    setModalOpen(true);
  }, []);

  const handleOpenNewShortcutModal = useCallback((targetFolderId?: string) => {
    pendingTargetFolderIdRef.current =
      typeof targetFolderId === 'string' && targetFolderId ? targetFolderId : null;
    setEditingItem(null);
    setModalOpen(true);
  }, []);

  const handleOpenNewDesktopShortcutModal = useCallback(() => {
    handleOpenNewShortcutModal();
  }, [handleOpenNewShortcutModal]);

  const handleOpenCreateFolderModal = useCallback(() => {
    setCreateFolderOpen(true);
  }, []);

  const handleTileContextMenu = useCallback((e: React.MouseEvent, bm: BookmarkItem) => {
    setContextMenu({
      kind: 'tile',
      x: e.clientX,
      y: e.clientY,
      item: bm,
    });
  }, []);

  const handleDockContextMenu = useCallback(
    (e: React.MouseEvent, bm: BookmarkItem, index: number) => {
      setContextMenu({
        kind: 'dock',
        x: e.clientX,
        y: e.clientY,
        item: bm,
        index,
        total: dockItems.length,
      });
    },
    [dockItems.length]
  );

  const handlePinToDockWithFx = useCallback(
    (bookmarkId: string) => {
      const added = actions.handlePinToDock(bookmarkId);
      if (added) {
        setDockPinnedSignal((prev) => ({ id: bookmarkId, seq: (prev?.seq ?? 0) + 1 }));
      }
    },
    [actions]
  );

  // 碰撞检测双模式（支持真·自由桌面摆放 + 文件夹内排序 + 底部 Dock）：
  // A) 拖动文件夹本身 -> 命中桌面自由画布，由 onDragMove 实时计算精确 (col, row) 坐标
  // B) 拖动 Link 卡片 -> ① 底部 Dock -> ② 指针命中的文件夹（含内部精准插队）-> ③ 桌面自由画布
  const workspaceCollisionDetection = useCallback<CollisionDetection>(
    (args) => {
      const activeId = String(args.active.id);
      if (parseFolderSortableId(activeId) !== null) {
        const rootContainer = args.droppableContainers.find(
          (c) => c.id === WORKSPACE_ROOT_DROPPABLE_ID
        );
        return rootContainer ? [{ id: rootContainer.id }] : [];
      }

      const pointerCollisions = pointerWithin(args);
      const dockHit = pointerCollisions.find((c) => c.id === BOTTOM_DOCK_DROPPABLE_ID);
      if (dockHit) return [dockHit];

      const folderHit = pointerCollisions.find(
        (c) => parseFolderDroppableId(String(c.id)) !== null
      );
      if (folderHit) {
        const hitFolderId = parseFolderDroppableId(String(folderHit.id))!;
        const innerItems = folderItemsMap.get(hitFolderId) ?? [];
        const innerIds = new Set(innerItems.map((b) => b.id));
        if (innerIds.size > 0) {
          const innerContainers = args.droppableContainers.filter((c) =>
            innerIds.has(String(c.id))
          );
          if (innerContainers.length > 0) {
            const innerHits = closestCenter({
              ...args,
              droppableContainers: innerContainers,
            });
            if (innerHits.length > 0) return innerHits;
          }
        }
        return [folderHit];
      }

      const rootContainer = args.droppableContainers.find(
        (c) => c.id === WORKSPACE_ROOT_DROPPABLE_ID
      );
      return rootContainer ? [{ id: rootContainer.id }] : [];
    },
    [folderItemsMap]
  );

  const buildCurrentGridSeedSnapshot = useCallback(():
    | Record<string, GridPosition>
    | undefined => {
    // 窄屏响应式降列（如 14 -> 5 列）时不固化其他未动兄弟的临时挤压坐标，避免拉回宽屏后原布局被破坏
    if (isResponsiveNarrow) return undefined;
    const snap: Record<string, GridPosition> = {};
    for (const [id, p] of freeGridLayout.placements.entries()) {
      snap[id] = { col: p.col, row: p.row };
    }
    return snap;
  }, [freeGridLayout, isResponsiveNarrow]);

  const recomputeFreeDropTarget = useCallback(
    (
      activeId: string,
      overId: string | null,
      translated: { left: number; top: number; width: number; height: number } | null
    ) => {
      const draggedFolderId = parseFolderSortableId(activeId);

      // 若悬停在 Dock 或文件夹内部（拖 Link 时），隐藏桌面自由预占框
      if (!draggedFolderId && overId) {
        if (
          overId === BOTTOM_DOCK_DROPPABLE_ID ||
          parseFolderDroppableId(overId) !== null ||
          bookmarkToFolderMap.has(overId)
        ) {
          latestFreeDropTargetRef.current = null;
          setFreeDropTarget((prev) => (prev ? null : prev));
          return;
        }
      }

      const gridEl = desktopGridRef.current;
      if (!gridEl || !translated) return;

      const gridRect = gridEl.getBoundingClientRect();
      if (gridRect.width <= 0) return;

      let movingW = 1;
      let movingH = 1;
      if (draggedFolderId) {
        const folder = activeGroupFolders.find((f) => f.id === draggedFolderId);
        if (folder) {
          movingW = Math.max(1, Math.min(clampFolderCols(folder.cols), effectiveGridCols));
          movingH = clampFolderRows(folder.rows);
        }
      }

      const cellW =
        (gridRect.width - FREE_GRID_GAP_X * Math.max(0, effectiveGridCols - 1)) /
        effectiveGridCols;
      const stepX = cellW + FREE_GRID_GAP_X;
      const stepY = rowHeightPx + FREE_GRID_GAP_Y;

      const anchorX =
        movingW === 1
          ? translated.left + translated.width / 2 - cellW / 2
          : translated.left;
      const anchorY =
        movingH === 1
          ? translated.top + translated.height / 2 - rowHeightPx / 2
          : translated.top;

      const col = Math.max(
        0,
        Math.min(effectiveGridCols - movingW, Math.round((anchorX - gridRect.left) / stepX))
      );
      const row = Math.max(
        0,
        Math.min(MAX_FREE_GRID_ROWS - movingH, Math.round((anchorY - gridRect.top) / stepY))
      );

      const nextTarget = { col, row, w: movingW, h: movingH };
      latestFreeDropTargetRef.current = nextTarget;
      const neededRows = row + movingH + 1;
      setDragMinRows((prev) =>
        neededRows > prev ? Math.min(MAX_FREE_GRID_ROWS, neededRows) : prev
      );
      setFreeDropTarget((prev) =>
        prev &&
        prev.col === col &&
        prev.row === row &&
        prev.w === movingW &&
        prev.h === movingH
          ? prev
          : nextTarget
      );
    },
    [activeGroupFolders, bookmarkToFolderMap, effectiveGridCols, rowHeightPx]
  );

  // 拖拽期与松手保底期均使用单调不回缩的 dragMinRows，配合 overflow-anchor: none 彻底杜绝向上移动或松手时画布跳动上翻
  const visibleGridRowCount = activeDragId
    ? Math.max(freeGridLayout.totalRows + 3, dragMinRows, 4)
    : Math.max(freeGridLayout.totalRows, dragMinRows, 4);

  // 当触底滚轮触发 visibleGridRowCount 增长并提交到 DOM 后，同步在绘制前消费溢出滚动量并重算落点
  useLayoutEffect(() => {
    if (!activeDragId) {
      pendingWheelDeltaRef.current = 0;
      return;
    }
    const remain = pendingWheelDeltaRef.current;
    if (Math.abs(remain) < 0.5) return;
    const el = mainScrollRef.current;
    if (!el) return;

    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
    const before = el.scrollTop;
    const nextTop = Math.max(0, Math.min(maxScroll, before + remain));
    const consumed = nextTop - before;
    el.scrollTop = nextTop;
    pendingWheelDeltaRef.current =
      visibleGridRowCount >= MAX_FREE_GRID_ROWS ? 0 : Math.max(0, remain - consumed);

    const snap = lastDragSnapshotRef.current;
    if (snap && snap.translated) {
      recomputeFreeDropTarget(snap.activeId, snap.overId, snap.translated);
    }
  }, [activeDragId, visibleGridRowCount, recomputeFreeDropTarget]);

  // 拖拽期间支持原生滚轮/触控板滚动（优先滚指针下方可滚动文件夹，否则滚主桌面并触底按需扩行；空闲态 0 监听）
  useEffect(() => {
    if (!activeDragId) {
      pendingWheelDeltaRef.current = 0;
      return;
    }

    const mainEl = mainScrollRef.current;

    const syncDropTargetAfterScroll = () => {
      const snap = lastDragSnapshotRef.current;
      if (snap && snap.translated) {
        recomputeFreeDropTarget(snap.activeId, snap.overId, snap.translated);
      }
    };

    const handleDragWheel = (e: WheelEvent) => {
      const el = mainScrollRef.current;
      if (!el) return;

      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 32;
      else if (e.deltaMode === 2) dy *= el.clientHeight || 600;
      if (dy === 0) return;

      // 1. 优先检查指针正下方是否处于可沿当前方向滚动的内层 .ktab-scroll（例如超容量的文件夹内部列表）
      const hitEls = document.elementsFromPoint(e.clientX, e.clientY);
      for (const hit of hitEls) {
        if (hit === el) break;
        if (hit instanceof HTMLElement && hit.classList.contains('ktab-scroll')) {
          const canDown = dy > 0 && hit.scrollTop + hit.clientHeight < hit.scrollHeight - 1;
          const canUp = dy < 0 && hit.scrollTop > 1;
          if (canDown || canUp) {
            e.preventDefault();
            hit.scrollTop += dy;
            return;
          }
        }
      }

      // 2. 驱动主工作台 <main> 滚轮滚动；向下触底时按需扩充画布行数，让空桌面也能一路往下滚摆图案
      e.preventDefault();
      const maxScrollBefore = Math.max(0, el.scrollHeight - el.clientHeight);
      const beforeTop = el.scrollTop;
      const targetTop = beforeTop + dy;

      if (dy > 0 && targetTop >= maxScrollBefore - rowHeightPx) {
        const extraNeed = Math.max(2, Math.ceil(dy / (rowHeightPx + FREE_GRID_GAP_Y)) + 1);
        setDragMinRows((prev) =>
          Math.min(
            MAX_FREE_GRID_ROWS,
            Math.max(prev, freeGridLayout.totalRows + 3, 4) + extraNeed
          )
        );
        // 若当前 scrollHeight 尚不足以吃下全部 dy，把溢出量交给 useLayoutEffect 在新行提交 DOM 后同步补滚
        const overflow = targetTop - maxScrollBefore;
        if (overflow > 0) {
          pendingWheelDeltaRef.current += overflow;
        }
      }

      el.scrollTop = Math.max(0, Math.min(targetTop, maxScrollBefore));
      syncDropTargetAfterScroll();
    };

    window.addEventListener('wheel', handleDragWheel, { passive: false });
    mainEl?.addEventListener('scroll', syncDropTargetAfterScroll, { passive: true });
    return () => {
      window.removeEventListener('wheel', handleDragWheel);
      mainEl?.removeEventListener('scroll', syncDropTargetAfterScroll);
      pendingWheelDeltaRef.current = 0;
    };
  }, [activeDragId, freeGridLayout.totalRows, recomputeFreeDropTarget, rowHeightPx]);

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      const id = String(event.active.id);
      waveTimer.clear();
      setWaveAnimating(false);
      setActiveDragId(id);
      setDragPreview(null);
      setFreeDropTarget(null);
      latestFreeDropTargetRef.current = null;
      setDragMinRows(Math.max(freeGridLayout.totalRows + 3, 4));
      const initRect = event.active.rect.current.initial;
      lastDragSnapshotRef.current = {
        activeId: id,
        overId: null,
        translated: initRect
          ? {
              left: initRect.left,
              top: initRect.top,
              width: initRect.width,
              height: initRect.height,
            }
          : null,
      };
      const folderId = parseFolderSortableId(id);
      if (folderId) {
        const rect = event.active.rect.current.initial;
        if (rect && rect.width > 0 && rect.height > 0) {
          setActiveDragFolderSize({ width: rect.width, height: rect.height });
        } else {
          const el = document.querySelector(`[data-folder-frame-id="${folderId}"]`);
          const domRect = el?.getBoundingClientRect();
          setActiveDragFolderSize(
            domRect ? { width: domRect.width, height: domRect.height } : null
          );
        }
      } else {
        setActiveDragFolderSize(null);
      }
      setOverFolderId(null);
      setContextMenu(null);
    },
    [freeGridLayout.totalRows, waveTimer]
  );

  const handleDragMove = useCallback(
    (event: DragMoveEvent) => {
      const activeId = String(event.active.id);
      const overId = event.over ? String(event.over.id) : null;
      const translated = event.active.rect.current.translated;
      const rectSnap = translated
        ? {
            left: translated.left,
            top: translated.top,
            width: translated.width,
            height: translated.height,
          }
        : null;
      lastDragSnapshotRef.current = {
        activeId,
        overId,
        translated: rectSnap,
      };
      recomputeFreeDropTarget(activeId, overId, rectSnap);
    },
    [recomputeFreeDropTarget]
  );

  const handleDragOver = useCallback(
    (event: DragOverEvent) => {
      const activeId = String(event.active.id);
      if (parseFolderSortableId(activeId) !== null) {
        setOverFolderId(null);
        return;
      }
      const overId = event.over ? String(event.over.id) : null;
      if (lastDragSnapshotRef.current && lastDragSnapshotRef.current.activeId === activeId) {
        lastDragSnapshotRef.current.overId = overId;
      }
      if (!overId) {
        setOverFolderId(null);
        return;
      }

      if (overId === activeId) {
        setOverFolderId(bookmarkToFolderMap.get(activeId) ?? null);
        return;
      }

      if (overId === BOTTOM_DOCK_DROPPABLE_ID) {
        setOverFolderId(null);
        latestFreeDropTargetRef.current = null;
        setFreeDropTarget(null);
        return;
      }

      const persistedFolderId = persistedBookmarkToFolderMap.get(activeId) ?? null;

      // A) 悬停在某个文件夹容器或文件夹内某张卡片上 -> 实时在目标文件夹腾出预占槽
      const directFolderId = parseFolderDroppableId(overId);
      const targetFolderId = directFolderId ?? bookmarkToFolderMap.get(overId) ?? null;
      if (targetFolderId) {
        setOverFolderId(targetFolderId);
        latestFreeDropTargetRef.current = null;
        setFreeDropTarget((prev) => (prev ? null : prev));
        if (persistedFolderId !== targetFolderId) {
          const nextOverEntryId = directFolderId ? undefined : overId;
          setDragPreview((prev) =>
            prev &&
            prev.bookmarkId === activeId &&
            prev.targetFolderId === targetFolderId &&
            prev.overEntryId === nextOverEntryId
              ? prev
              : {
                  bookmarkId: activeId,
                  targetFolderId,
                  overEntryId: nextOverEntryId,
                }
          );
        } else {
          setDragPreview((prev) => (prev ? null : prev));
        }
        return;
      }

      // B) 离开文件夹来到自由桌面画布 -> 若原本在文件夹内则实时从原文件夹预占去槽，桌面落点仅由 FreeGridDropGhost 显示
      setOverFolderId(null);
      if (persistedFolderId !== null) {
        setDragPreview((prev) =>
          prev && prev.bookmarkId === activeId && prev.targetFolderId === null
            ? prev
            : { bookmarkId: activeId, targetFolderId: null }
        );
      } else {
        setDragPreview((prev) => (prev ? null : prev));
      }
      if (lastDragSnapshotRef.current?.translated) {
        recomputeFreeDropTarget(activeId, overId, lastDragSnapshotRef.current.translated);
      }
    },
    [bookmarkToFolderMap, persistedBookmarkToFolderMap, recomputeFreeDropTarget]
  );

  // 切换分组时重置画布保底行数；非拖拽状态下当用户向上滚回顶部时自动收回多余保底空行
  useEffect(() => {
    setDragMinRows(0);
  }, [activeGroupId]);

  useEffect(() => {
    if (activeDragId || dragMinRows <= 0) return;
    const mainEl = mainScrollRef.current;
    if (!mainEl) {
      setDragMinRows(0);
      return;
    }

    const rowStep = rowHeightPx + FREE_GRID_GAP_Y;
    const trimFloorOnScroll = () => {
      if (mainEl.scrollTop <= 2) {
        setDragMinRows(0);
        return;
      }
      // 保留恰好撑住当前视口底部的行数，随用户向上滚回平滑收回，绝不跳屏
      const paddingOffset = 160;
      const neededForViewport = Math.ceil(
        Math.max(0, mainEl.scrollTop + mainEl.clientHeight - paddingOffset) / rowStep
      );
      if (neededForViewport <= freeGridLayout.totalRows) {
        setDragMinRows(0);
      } else {
        setDragMinRows((prev) => (neededForViewport < prev ? neededForViewport : prev));
      }
    };

    mainEl.addEventListener('scroll', trimFloorOnScroll, { passive: true });
    return () => {
      mainEl.removeEventListener('scroll', trimFloorOnScroll);
    };
  }, [activeDragId, dragMinRows, freeGridLayout.totalRows, rowHeightPx]);

  const computePostDropFloorRows = useCallback(() => {
    const mainEl = mainScrollRef.current;
    if (!mainEl || mainEl.scrollTop <= 2) return 0;
    const rowStep = rowHeightPx + FREE_GRID_GAP_Y;
    const paddingOffset = 160;
    const needed = Math.ceil(
      Math.max(0, mainEl.scrollTop + mainEl.clientHeight - paddingOffset) / rowStep
    );
    return needed > freeGridLayout.totalRows ? Math.min(MAX_FREE_GRID_ROWS, needed) : 0;
  }, [freeGridLayout.totalRows, rowHeightPx]);

  const handleDragCancel = useCallback(() => {
    setActiveDragId(null);
    setActiveDragFolderSize(null);
    setDragPreview(null);
    setFreeDropTarget(null);
    latestFreeDropTargetRef.current = null;
    setOverFolderId(null);
    setDragMinRows(computePostDropFloorRows());
    lastDragSnapshotRef.current = null;
  }, [computePostDropFloorRows]);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      const previewSnapshot = dragPreview;
      const dropSnapshot = latestFreeDropTargetRef.current ?? freeDropTarget;
      setActiveDragId(null);
      setActiveDragFolderSize(null);
      setDragPreview(null);
      setFreeDropTarget(null);
      latestFreeDropTargetRef.current = null;
      setOverFolderId(null);
      setDragMinRows(computePostDropFloorRows());
      lastDragSnapshotRef.current = null;

      const activeId = String(active.id);
      const overId = over ? String(over.id) : null;

      // 0. 拖动的是文件夹本身 -> 精准自由落位到桌面 (col, row)，周围其他图标纹丝不动
      const draggedFolderId = parseFolderSortableId(activeId);
      if (draggedFolderId) {
        if (dropSnapshot) {
          const seed = buildCurrentGridSeedSnapshot();
          const updates = computeFreeGridDropUpdate({
            placements: freeGridLayout.placements,
            movingId: activeId,
            movingW: dropSnapshot.w,
            movingH: dropSnapshot.h,
            targetCol: dropSnapshot.col,
            targetRow: dropSnapshot.row,
            maxCols: effectiveGridCols,
          });
          if (updates) {
            actions.handleCommitGridPositions(updates, seed);
          }
        }
        return;
      }

      // 1. 拖入底部 Dock
      if (overId === BOTTOM_DOCK_DROPPABLE_ID) {
        handlePinToDockWithFx(activeId);
        return;
      }

      const persistedSourceFolderId = persistedBookmarkToFolderMap.get(activeId) ?? null;

      // 2. 拖入指定文件夹空白/容器区域
      const directFolderId = overId ? parseFolderDroppableId(overId) : null;
      if (directFolderId) {
        actions.handleMoveBookmarkToFolder(activeId, directFolderId);
        return;
      }

      // 3. 拖到某文件夹内卡片上（含落在自己刚腾出的文件夹预占槽上）
      const targetCardFolderId =
        (overId ? bookmarkToFolderMap.get(overId) : null) ??
        (overId === activeId ? previewSnapshot?.targetFolderId ?? null : null);
      if (targetCardFolderId) {
        if (overId === activeId) {
          const list = folderItemsMap.get(targetCardFolderId) ?? [];
          const selfIdx = list.findIndex((b) => b.id === activeId);
          const nextSiblingId = selfIdx >= 0 ? list[selfIdx + 1]?.id : undefined;
          actions.handleMoveBookmarkToFolder(activeId, targetCardFolderId, nextSiblingId);
        } else if (overId) {
          actions.handleMoveBookmarkToFolder(activeId, targetCardFolderId, overId);
        }
        return;
      }

      // 4. 落在自由桌面画布的任意坐标 (col, row)（支持留白摆爱心、空位直落、撞单格 Link 互换、从文件夹拖出精准定位）
      if (dropSnapshot) {
        const seed = buildCurrentGridSeedSnapshot();
        const updates = computeFreeGridDropUpdate({
          placements: freeGridLayout.placements,
          movingId: activeId,
          movingW: 1,
          movingH: 1,
          targetCol: dropSnapshot.col,
          targetRow: dropSnapshot.row,
          maxCols: effectiveGridCols,
        });
        if (persistedSourceFolderId) {
          actions.handleExtractBookmarkToGridPos(
            activeId,
            updates ?? { [activeId]: { col: dropSnapshot.col, row: dropSnapshot.row } },
            seed
          );
        } else if (updates) {
          actions.handleCommitGridPositions(updates, seed);
        }
        return;
      }

      // 兜底：若从文件夹拖出但未产生网格坐标，正常移出到桌面
      if (persistedSourceFolderId && overId === WORKSPACE_ROOT_DROPPABLE_ID) {
        actions.handleRemoveBookmarkFromFolder(activeId);
      }
    },
    [
      actions,
      bookmarkToFolderMap,
      buildCurrentGridSeedSnapshot,
      computePostDropFloorRows,
      dragPreview,
      effectiveGridCols,
      folderItemsMap,
      freeDropTarget,
      freeGridLayout.placements,
      handlePinToDockWithFx,
      persistedBookmarkToFolderMap,
    ]
  );

  const performLogout = useCallback(() => {
    setUserSession(null);
    clearSyncLogs();
    setViewMode('auth');
  }, [setUserSession, clearSyncLogs]);

  const requestLogout = useCallback(() => {
    setConfirmDialog({
      title: '确认退出登录？',
      description: '退出后将暂停 PocketBase 云同步并前往登录页，本地缓存数据仍会保留。',
      confirmText: '退出登录',
      tone: 'warning',
      onConfirm: () => {
        performLogout();
        pushNotice('已退出当前云同步账号');
      },
    });
  }, [performLogout, pushNotice]);

  const requestResetDemo = useCallback(() => {
    setConfirmDialog({
      title: '重置全部本地数据？',
      description: '将清空当前自定义分组、Link、文件夹、上传壁纸与外观配置，并恢复到初始默认状态。',
      confirmText: '确认重置',
      onConfirm: () => void actions.handleResetDemo(),
    });
  }, [actions]);

  const handleTriggerSync = useCallback(() => {
    void syncNow(true);
  }, [syncNow]);

  const handleRefreshData = useCallback(() => {
    void syncNow(true).then((ok) => {
      pushNotice(ok ? '工作台数据已刷新同步' : '已校验本地离线数据');
    });
  }, [syncNow, pushNotice]);

  const handleOpenQuickCapture = useCallback(() => setQuickCaptureOpen(true), []);
  const handleOpenExtensionGuide = useCallback(() => setExtensionGuideOpen(true), []);
  const handleOpenSettings = useCallback(() => setSettingsOpen(true), []);
  const handleOpenAuthPage = useCallback(() => setViewMode('auth'), []);
  const prefetchQuickCapture = useCallback(() => {
    void loadQuickCaptureModal();
  }, []);
  const prefetchExtensionGuide = useCallback(() => {
    void loadExtensionGuideModal();
  }, []);
  const prefetchSettings = useCallback(() => {
    void loadSettingsModal();
  }, []);
  const prefetchShortcutModal = useCallback(() => {
    void loadShortcutModal();
  }, []);

  // 紧凑图标方砖版一次性自动升级默认列数至 14 列（并同步更新云端 user_settings，后续仍可在设置页自由切换 10/12/14/16 列）
  useEffect(() => {
    if (!dbHydrated || compactColsMigratedRef.current) return;
    compactColsMigratedRef.current = true;
    const MIGRATION_KEY = 'ktab_compact_cols_v1';
    try {
      if (window.localStorage.getItem(MIGRATION_KEY) === '1') return;
      window.localStorage.setItem(MIGRATION_KEY, '1');
      if (appearance.gridColumns <= 10) {
        actions.handleChangeAppearance({
          ...appearance,
          gridColumns: 14,
        });
      }
    } catch {
      // ignore storage restriction
    }
  }, [dbHydrated, appearance, actions]);

  // 离开 workspace 视图（如会话过期或手动切换登录页）时复位拖拽态，防止残留 grabbing 光标或临时预占态
  const isWorkspaceActive =
    bootPhase === 'ready' && viewMode === 'workspace' && Boolean(userSession?.token);

  useEffect(() => {
    if (!isWorkspaceActive && activeDragId !== null) {
      setActiveDragId(null);
      setActiveDragFolderSize(null);
      setDragPreview(null);
      setFreeDropTarget(null);
      latestFreeDropTargetRef.current = null;
      setOverFolderId(null);
      setDragMinRows(0);
      lastDragSnapshotRef.current = null;
      pendingWheelDeltaRef.current = 0;
    }
  }, [isWorkspaceActive, activeDragId]);

  const handleSessionEstablished = useCallback(
    (session: UserSession, isSetupAdmin: boolean) => {
      setSettingsUpdatedAtMs(0);
      void setMeta('lastSyncAtMs', 0).finally(() => {
        setUserSession(session);
        setBootPhase('ready');
        setViewMode('workspace');
        if (isSetupAdmin) {
          pushSyncEvent(`系统管理员 ${session.email} 初始化完成`, 'sse', true);
          pushNotice(`欢迎，管理员 ${session.displayName}`, 'info', '系统管理员');
        } else {
          const methodLabel = AUTH_METHOD_LABELS[session.authMethod];
          pushSyncEvent(`已通过 ${methodLabel} 登录 ${session.email}`, 'sse', true);
          pushNotice(`欢迎回来，${session.displayName}`, 'info', methodLabel);
        }
      });
    },
    [setUserSession, pushSyncEvent, pushNotice]
  );

  const bootLoadingPill = (
    <div className="relative z-20 glass-pill rounded-full px-5 py-2.5 flex items-center gap-2.5 text-xs font-semibold text-[#5C4E3A]">
      <span className="w-3.5 h-3.5 rounded-full border-2 border-[#C8AE7C]/40 border-t-[#8E7347] animate-spin" />
      <span>正在检查系统初始化状态...</span>
    </div>
  );

  const assetBannerNode = (
    <AssetUpdateBanner
      prompt={assetUpdatePrompt}
      reloading={assetReloading}
      onRefresh={onRefreshStaticAssets}
      onDismiss={onDismissAssetPrompt}
    />
  );

  const toastNode = toast ? (
    <div
      className={`fixed ${
        viewMode === 'workspace' && userSession?.token && appearance.showBottomDock
          ? 'bottom-[88px]'
          : 'bottom-6'
      } left-1/2 -translate-x-1/2 z-50 max-w-[460px] glass-popover rounded-full px-4 py-2 animate-card-enter flex items-center gap-2.5 pointer-events-none`}
    >
      <span className="w-6 h-6 rounded-full bg-[#171512] text-[#F5E1A4] ring-1 ring-[#D4AF37]/55 flex items-center justify-center shrink-0">
        {toast.kind === 'launch' ? (
          <ExternalLink className="w-3.5 h-3.5" />
        ) : (
          <Check className="w-3.5 h-3.5" />
        )}
      </span>
      <span className="text-xs font-semibold text-[#1C1917] truncate">
        {toast.text}
      </span>
      {toast.badge && (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#D4AF37]/18 text-[#7A5B22] shrink-0">
          {toast.badge}
        </span>
      )}
    </div>
  ) : null;

  // 1. First-boot admin initialization check
  if (bootPhase === 'checking' && !userSession?.token) {
    return (
      <div className="h-screen w-screen relative overflow-hidden flex items-center justify-center">
        <DaylightCanvas
          config={appearance}
          activeWallpaperUrl={activeWallpaperUrl}
          wallpaperPool={wallpaperPool}
          radarPulseKey={syncPulseKey}
        />
        {bootLoadingPill}
      </div>
    );
  }

  // 2. Uninitialized backend (0 users): redirect to First-Boot Admin Setup Wizard
  if (bootPhase === 'setup') {
    return (
      <div className="min-h-screen relative">
        <DaylightCanvas
          config={appearance}
          activeWallpaperUrl={activeWallpaperUrl}
          wallpaperPool={wallpaperPool}
          radarPulseKey={syncPulseKey}
        />
        <Suspense fallback={null}>
          <LazySetupWizardPage
            onSetupComplete={(session) => handleSessionEstablished(session, true)}
          />
        </Suspense>
        {assetBannerNode}
      </div>
    );
  }

  // 3. Initialized system requiring authentication (or switching accounts): render clean Login Page
  if (viewMode === 'auth' || !userSession?.token) {
    return (
      <div className="min-h-screen relative">
        <DaylightCanvas
          config={appearance}
          activeWallpaperUrl={activeWallpaperUrl}
          wallpaperPool={wallpaperPool}
          radarPulseKey={syncPulseKey}
        />
        <GoldParticleCanvas burstKey={0} burstDirection={1} />
        <Suspense fallback={null}>
          <LazyAuthPage
            initialSession={userSession}
            canReturnToWorkspace={Boolean(userSession?.token)}
            onLoginSuccess={(session) => handleSessionEstablished(session, false)}
            onContinueOffline={() => setViewMode('workspace')}
          />
        </Suspense>
        {assetBannerNode}
        {toastNode}
      </div>
    );
  }

  return (
    <div
      data-wp-tone={wallpaperTone}
      data-ktab-dragging={activeDragId ? 'true' : undefined}
      className="h-screen w-screen overflow-hidden flex flex-col relative"
      onContextMenu={(e) => {
        if (isEditableTarget(e.target)) return;
        e.preventDefault();
        void loadCreateFolderModal();
        void loadShortcutModal();
        setContextMenu({ kind: 'canvas', x: e.clientX, y: e.clientY });
      }}
    >
      <input
        ref={quickUploadInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          const targetId = uploadTargetGroupIdRef.current ?? activeGroupId;
          uploadTargetGroupIdRef.current = null;
          if (f) actions.handleUploadWallpaper(f, targetId);
          e.target.value = '';
        }}
      />

      <DaylightCanvas
        config={appearance}
        activeWallpaperUrl={activeWallpaperUrl}
        wallpaperPool={wallpaperPool}
        radarPulseKey={syncPulseKey}
        switchDirection={tabSwitchDir}
      />

      <GoldParticleCanvas
        burstKey={gridSwitchSeq}
        burstDirection={tabSwitchDir}
      />

      <div className="relative z-30 shrink-0">
        <TopDock
          groups={groups}
          activeGroupId={activeGroupId}
          renamingGroupId={renamingGroupId}
          wallpaperTone={wallpaperTone}
          onSelectGroup={handleSelectGroupWithWave}
          onAddGroup={handleAddGroupWithWave}
          onStartRenameGroup={handleStartRenameGroup}
          onCommitRenameGroup={actions.handleRenameGroup}
          onCancelRenameGroup={handleCancelRenameGroup}
          onOpenGroupMenu={handleOpenGroupMenu}
          syncing={syncing}
          syncState={syncState}
          syncLogs={syncLogs}
          onTriggerSync={handleTriggerSync}
          showExtensionEntry={!inExtensionHost}
          onOpenExtensionGuide={handleOpenExtensionGuide}
          onPrefetchExtensionGuide={prefetchExtensionGuide}
          onOpenPopupDemo={handleOpenQuickCapture}
          onOpenSettings={handleOpenSettings}
          hasSystemUpdate={hasSystemUpdate}
          onPrefetchPopup={prefetchQuickCapture}
          onPrefetchSettings={prefetchSettings}
          userSession={userSession}
          onOpenAuthPage={handleOpenAuthPage}
          onLogout={requestLogout}
          onRefreshData={handleRefreshData}
          onResetDemo={requestResetDemo}
        />

        <div className="w-full max-w-[850px] mx-auto px-5 pt-4 pb-2 flex flex-col items-center">
          {appearance.showClock && (
            <HeroClock showSeconds={appearance.showSeconds} wallpaperTone={wallpaperTone} />
          )}

          <section className={`w-full ${appearance.showClock ? 'mb-0' : 'mt-5 mb-1'}`}>
            <PrismSearchBar
              bookmarks={bookmarks}
              engines={engines}
              defaultEngineId={appearance.defaultEngineId}
              autoFocus={appearance.autoFocusSearch}
              wallpaperTone={wallpaperTone}
              onLaunchUrl={handleLaunchUrl}
            />
          </section>
        </div>
      </div>

      <DndContext
        sensors={sensors}
        autoScroll={false}
        collisionDetection={workspaceCollisionDetection}
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragOver={handleDragOver}
        onDragCancel={handleDragCancel}
        onDragEnd={handleDragEnd}
      >
        <main
          ref={mainScrollRef}
          className="ktab-scroll relative z-10 flex-1 min-h-0 overflow-y-auto overflow-x-hidden"
        >
          <div
            className={`w-full max-w-[1260px] mx-auto px-6 pt-[68px] ${
              appearance.showBottomDock ? 'pb-32' : 'pb-24'
            }`}
          >
            <WorkspaceRootDropZone
              minHeightPx={
                Math.max(visibleGridRowCount + (activeDragId ? 1 : 0), 5) *
                (rowHeightPx + FREE_GRID_GAP_Y)
              }
            >
              <div
                ref={desktopGridRef}
                key={gridSwitchSeq > 0 ? `${activeGroupId}-${gridSwitchSeq}` : 'initial-grid'}
                data-dragging={activeDragId ? 'true' : 'false'}
                style={{
                  gridTemplateColumns: `repeat(${effectiveGridCols}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${visibleGridRowCount}, ${rowHeightPx}px)`,
                  gridAutoRows: `${rowHeightPx}px`,
                }}
                className="free-grid-canvas grid content-start gap-x-2.5 gap-y-4 rounded-2xl relative"
              >
                {/* 仅在拖拽期间浮现的 1:1 对齐虚化落点网格（空闲态 0 DOM 节点，React.memo 隔离鼠标移动 0 diff） */}
                {activeDragId && (
                  <FreeGridGuideLayer
                    rows={visibleGridRowCount}
                    cols={effectiveGridCols}
                    compact={appearance.compactCard}
                  />
                )}

                {/* 自由摆放拖拽期单节点金色虚线落地预占框（0 空闲 DOM） */}
                {activeDragId && freeDropTarget && (
                  <div
                    aria-hidden="true"
                    style={{
                      gridColumn: `${freeDropTarget.col + 1} / span ${freeDropTarget.w}`,
                      gridRow: `${freeDropTarget.row + 1} / span ${freeDropTarget.h}`,
                    }}
                    className="pointer-events-none z-20 flex flex-col items-center justify-start"
                  >
                    {freeDropTarget.w === 1 && freeDropTarget.h === 1 ? (
                      <div
                        className={`border-2 border-dashed flex items-center justify-center ${
                          appearance.compactCard
                            ? 'w-[50px] h-[50px] rounded-[14px]'
                            : 'w-[58px] h-[58px] rounded-[16px]'
                        } ${
                          isDarkWp
                            ? 'border-[#E6C67C]/85 bg-[#D4AF37]/12'
                            : 'border-[#B88938]/85 bg-[#FAF0D7]/65'
                        }`}
                      >
                        <span className="w-2 h-2 rotate-45 bg-[#D4AF37]" />
                      </div>
                    ) : (
                      <div
                        className={`w-full h-full rounded-2xl border-2 border-dashed flex items-center justify-center ${
                          isDarkWp
                            ? 'border-[#E6C67C]/80 bg-[#D4AF37]/10 text-[#F5E1A4]'
                            : 'border-[#B88938]/80 bg-[#FAF0D7]/50 text-[#8E6A28]'
                        }`}
                      >
                        <span className="font-mono-tech text-xs font-semibold px-2 py-0.5 rounded-full border border-current/35">
                          {freeDropTarget.h}×{freeDropTarget.w} 落点
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {desktopEntries.map((entry) => {
                  const placed = freeGridLayout.placements.get(entry.id);
                  const col = placed?.col ?? 0;
                  const row = placed?.row ?? 0;
                  const waveStep =
                    tabSwitchDir === 1 ? col : Math.max(0, effectiveGridCols - 1 - col);
                  const delayMs = Math.min(200, waveStep * 20 + row * 28);
                  const waveClass = waveAnimating
                    ? tabSwitchDir === 1
                      ? 'tile-wave-next'
                      : 'tile-wave-prev'
                    : '';

                  if (entry.kind === 'folder') {
                    return (
                      <SilkFolderFrame
                        key={entry.id}
                        folder={entry.folder}
                        items={folderItemsMap.get(entry.folderId) ?? EMPTY_BOOKMARKS}
                        maxGridCols={effectiveGridCols}
                        gridCol={col}
                        gridRow={row}
                        compact={appearance.compactCard}
                        vividHover={appearance.hoverIntensity === 'vivid'}
                        wallpaperTone={wallpaperTone}
                        isAnyDragging={Boolean(activeDragId)}
                        isDropTarget={!activeDragFolderId && overFolderId === entry.folderId}
                        waveClass={waveClass}
                        waveDelayMs={delayMs}
                        onEditItem={handleEditBookmark}
                        onLaunchItem={handleLaunchUrl}
                        onTileContextMenu={handleTileContextMenu}
                        onRenameFolder={actions.handleRenameFolder}
                        onResizeFolder={actions.handleResizeFolder}
                        onToggleAccent={actions.handleToggleFolderAccent}
                        onDeleteFolder={actions.requestDeleteFolder}
                        onQuickAddNode={handleOpenNewShortcutModal}
                      />
                    );
                  }

                  return (
                    <div
                      key={entry.id}
                      style={
                        {
                          gridColumn: `${col + 1} / span 1`,
                          gridRow: `${row + 1} / span 1`,
                          '--tile-delay': `${delayMs}ms`,
                        } as React.CSSProperties
                      }
                      className={waveClass}
                    >
                      <ShortcutCard
                        item={entry.item}
                        compact={appearance.compactCard}
                        vividHover={appearance.hoverIntensity === 'vivid'}
                        wallpaperTone={wallpaperTone}
                        isAnyDragging={Boolean(activeDragId)}
                        hideOriginPlaceholder
                        onEdit={handleEditBookmark}
                        onLaunch={handleLaunchUrl}
                        onTileContextMenu={handleTileContextMenu}
                      />
                    </div>
                  );
                })}
              </div>
            </WorkspaceRootDropZone>
          </div>
        </main>

        {appearance.showBottomDock && (
          <BottomDock
            items={dockItems}
            activeGroupId={activeGroupId}
            vividHover={appearance.hoverIntensity === 'vivid'}
            wallpaperTone={wallpaperTone}
            isAnyDragging={Boolean(activeDragId)}
            pinnedSignal={dockPinnedSignal}
            onLaunch={handleLaunchUrl}
            onDockContextMenu={handleDockContextMenu}
            onAddNewNode={handleOpenNewDesktopShortcutModal}
            onPrefetchShortcutModal={prefetchShortcutModal}
          />
        )}

        {createPortal(
          <DragOverlay
            dropAnimation={DROP_ANIMATION}
            zIndex={110}
            className="pointer-events-none"
            style={{ pointerEvents: 'none' }}
          >
            {activeDragFolder ? (
              <DragOverlayFolder
                folder={activeDragFolder}
                items={folderItemsMap.get(activeDragFolder.id) ?? EMPTY_BOOKMARKS}
                compact={appearance.compactCard}
                width={activeDragFolderSize?.width}
                height={activeDragFolderSize?.height}
                wallpaperTone={wallpaperTone}
              />
            ) : activeDragItem ? (
              <DragOverlayTile
                item={activeDragItem}
                compact={appearance.compactCard}
                wallpaperTone={wallpaperTone}
              />
            ) : null}
          </DragOverlay>,
          document.body
        )}
      </DndContext>

      {appearance.showCalendar && (
        <CalendarWidget
          wallpaperTone={wallpaperTone}
          vividHover={appearance.hoverIntensity === 'vivid'}
          isAnyDragging={Boolean(activeDragId)}
        />
      )}

      {assetBannerNode}

      {toastNode}

      <ContextMenu
        menu={contextMenu}
        groups={groups}
        activeGroupId={activeGroupId}
        activeGroupFolders={activeGroupFolders}
        dockIdSet={dockIdSet}
        onClose={() => setContextMenu(null)}
        onLaunch={handleLaunchUrl}
        onCopyUrl={actions.handleCopyUrl}
        onEditItem={handleEditBookmark}
        onDuplicateItem={actions.handleDuplicateBookmark}
        onMoveItemToGroup={actions.handleMoveToGroup}
        onMoveItemToFolder={actions.handleMoveBookmarkToFolder}
        onRemoveItemFromFolder={actions.handleRemoveBookmarkFromFolder}
        onCreateFolder={handleOpenCreateFolderModal}
        onAutoTidyGrid={() => actions.handleAutoTidyGroupGrid(desktopEntryIds)}
        onDeleteItem={(id) => actions.requestDeleteBookmark(id, false)}
        onPinToDock={handlePinToDockWithFx}
        onUnpinFromDock={actions.handleUnpinFromDock}
        onMoveDockItem={actions.handleMoveDockItem}
        onLocateItemGroup={handleSelectGroupWithWave}
        onRenameGroup={handleStartRenameGroup}
        onChangeGroupAccent={actions.handleChangeGroupAccent}
        onUploadGroupWallpaper={(groupId) => {
          uploadTargetGroupIdRef.current = groupId;
          quickUploadInputRef.current?.click();
        }}
        onResetGroupWallpaper={(groupId) => actions.handleSetGroupWallpaper(groupId, undefined)}
        onMoveGroup={actions.handleMoveGroup}
        onDeleteGroup={actions.requestDeleteGroup}
        onAddNewNode={handleOpenNewDesktopShortcutModal}
        onUploadCurrentTabWallpaper={() => {
          uploadTargetGroupIdRef.current = activeGroupId;
          quickUploadInputRef.current?.click();
        }}
        onCycleWallpaper={actions.handleCycleWallpaper}
        onOpenPopupDemo={handleOpenQuickCapture}
        onOpenSettings={handleOpenSettings}
        onOpenAuthPage={handleOpenAuthPage}
      />

      {modalOpen && (
        <Suspense fallback={null}>
          <LazyShortcutModal
            open={modalOpen}
            editingItem={editingItem}
            groups={groups}
            defaultGroupId={activeGroupId}
            userSession={userSession}
            onClose={() => {
              pendingTargetFolderIdRef.current = null;
              setModalOpen(false);
            }}
            onSave={(item) => {
              actions.handleSaveBookmark(item);
              const targetFolderId = pendingTargetFolderIdRef.current;
              if (targetFolderId && !editingItem) {
                const targetFolder = (
                  latestSnapshotRef.current.appearance.folders ?? []
                ).find((f) => f.id === targetFolderId);
                if (targetFolder && targetFolder.groupId === item.groupId) {
                  actions.handleMoveBookmarkToFolder(item.id, targetFolderId);
                }
              }
            }}
            onDelete={(id) => actions.requestDeleteBookmark(id, true)}
          />
        </Suspense>
      )}

      {createFolderOpen && (
        <Suspense fallback={null}>
          <LazyCreateFolderModal
            open={createFolderOpen}
            defaultTitle={`文件夹 ${activeGroupFolders.length + 1}`}
            onClose={() => setCreateFolderOpen(false)}
            onCreate={(folderTitle, cols, rows, accent) => {
              actions.handleCreateFolder(folderTitle, cols, rows, accent);
            }}
          />
        </Suspense>
      )}

      {settingsOpen && (
        <Suspense fallback={null}>
          <LazySettingsModal
            open={settingsOpen}
            hasSystemUpdate={hasSystemUpdate}
            onUpdateAvailabilityChange={setHasSystemUpdate}
            config={appearance}
            groups={groups}
            activeGroupId={activeGroupId}
            wallpaperGallery={wallpaperGallery}
            engines={engines}
            userSession={userSession}
            security={security}
            syncLogs={syncLogs}
            onChangeConfig={actions.handleChangeAppearance}
            onSetGroupWallpaper={actions.handleSetGroupWallpaper}
            onUploadWallpaper={actions.handleUploadWallpaper}
            onDeleteGalleryWallpaper={actions.handleDeleteGalleryWallpaper}
            onChangeEngines={actions.handleChangeEngines}
            onChangeSecurity={setSecurity}
            onTriggerSync={handleTriggerSync}
            onLogout={performLogout}
            onOpenAuthPage={handleOpenAuthPage}
            onExportJson={actions.handleExportJson}
            onImportJson={actions.handleImportJson}
            onResetDemo={() => void actions.handleResetDemo()}
            onOpenExtensionGuide={() => {
              setSettingsOpen(false);
              setExtensionGuideOpen(true);
            }}
            onRequestConfirm={setConfirmDialog}
            onClose={() => setSettingsOpen(false)}
          />
        </Suspense>
      )}

      {quickCaptureOpen && (
        <Suspense fallback={null}>
          <LazyQuickCaptureModal
            open={quickCaptureOpen}
            groups={groups}
            activeGroupId={activeGroupId}
            userSession={userSession}
            onClose={() => setQuickCaptureOpen(false)}
            onCaptureBookmarks={(items) => {
              actions.handleSaveBookmarksBatch(items);
              pushSyncEvent(
                items.length === 1
                  ? `快捷收藏「${items[0].title}」并写入同步队列`
                  : `快捷批量收藏 ${items.length} 个浏览器标签页并写入同步队列`,
                'extension',
                true
              );
              pushNotice(
                items.length === 1
                  ? `已收藏「${items[0].title}」`
                  : `已批量收藏 ${items.length} 个标签页`
              );
            }}
          />
        </Suspense>
      )}

      {extensionGuideOpen && (
        <Suspense fallback={null}>
          <LazyExtensionGuideModal
            open={extensionGuideOpen}
            userSession={userSession}
            onClose={() => setExtensionGuideOpen(false)}
          />
        </Suspense>
      )}

      <ConfirmDialog
        dialog={confirmDialog}
        onCancel={() => setConfirmDialog(null)}
      />
    </div>
  );
}

export default App;
