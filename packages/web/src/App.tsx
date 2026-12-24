import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  defaultDropAnimationSideEffects,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  type DropAnimation,
} from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy } from '@dnd-kit/sortable';
import { Check, ExternalLink, Plus } from 'lucide-react';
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
import type { AuthMethod, BookmarkItem, GroupItem, UserSession } from './types';
import { isEditableTarget } from './utils/browserIo';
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
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<BookmarkItem | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [extensionGuideOpen, setExtensionGuideOpen] = useState(false);
  const inExtensionHost = useMemo(() => isRunningInExtensionHost(), []);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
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

  // Check real backend system initialization status on boot & validate saved session token
  useEffect(() => {
    let cancelled = false;
    const serverUrl = userSession?.serverUrl || getDefaultServerUrl();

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
        } else if (
          verified.session &&
          (verified.session.role !== userSession.role ||
            verified.session.token !== userSession.token ||
            verified.session.displayName !== userSession.displayName)
        ) {
          setUserSession(verified.session);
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

  // 稳定化 SortableContext ID 数组引用，防止 Toast / 同步心跳触发全部 ShortcutCard 重渲染
  const visibleBookmarkIds = useMemo(
    () => visibleBookmarks.map((b) => b.id),
    [visibleBookmarks]
  );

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

  const activeDragItem = useMemo(
    () => (activeDragId ? bookmarks.find((b) => b.id === activeDragId) ?? null : null),
    [activeDragId, bookmarks]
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
    },
    [latestSnapshotRef, actions]
  );

  const handleAddGroupWithWave = useCallback(
    (name: string) => {
      actions.handleAddGroup(name);
      setGridSwitchSeq((s) => s + 1);
    },
    [actions]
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
    setEditingItem(bm);
    setModalOpen(true);
  }, []);

  const handleOpenNewShortcutModal = useCallback(() => {
    setEditingItem(null);
    setModalOpen(true);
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

  // 仅当指针真正进入底部 Dock 框内才命中 Dock 投放区，其余网格拖拽严格使用 closestCenter
  const workspaceCollisionDetection = useCallback<CollisionDetection>((args) => {
    const pointerCollisions = pointerWithin(args);
    const dockHit = pointerCollisions.find((c) => c.id === BOTTOM_DOCK_DROPPABLE_ID);
    if (dockHit) return [dockHit];
    return closestCenter({
      ...args,
      droppableContainers: args.droppableContainers.filter(
        (c) => c.id !== BOTTOM_DOCK_DROPPABLE_ID
      ),
    });
  }, []);

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setActiveDragId(String(event.active.id));
    setContextMenu(null);
  }, []);

  const handleDragCancel = useCallback(() => setActiveDragId(null), []);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      setActiveDragId(null);
      if (!over || active.id === over.id) return;
      if (String(over.id) === BOTTOM_DOCK_DROPPABLE_ID) {
        handlePinToDockWithFx(String(active.id));
        return;
      }
      actions.handleReorderBookmarks(String(active.id), String(over.id));
    },
    [actions, handlePinToDockWithFx]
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
      description: '将清空当前自定义分组、节点、上传壁纸与外观配置，并恢复到初始默认状态。',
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
    if (!dbHydrated) return;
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

  const gridClass =
    appearance.gridColumns === 8
      ? 'grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8'
      : appearance.gridColumns === 10
      ? 'grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10'
      : appearance.gridColumns === 12
      ? 'grid-cols-4 sm:grid-cols-7 md:grid-cols-9 lg:grid-cols-12'
      : appearance.gridColumns === 16
      ? 'grid-cols-5 sm:grid-cols-8 md:grid-cols-12 lg:grid-cols-16'
      : 'grid-cols-5 sm:grid-cols-8 md:grid-cols-11 lg:grid-cols-14';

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
      onRefresh={() => void onRefreshStaticAssets()}
      onDismiss={onDismissAssetPrompt}
    />
  );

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
      </div>
    );
  }

  return (
    <div
      data-wp-tone={wallpaperTone}
      className="h-screen w-screen overflow-hidden flex flex-col relative"
      onContextMenu={(e) => {
        if (isEditableTarget(e.target)) return;
        e.preventDefault();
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
        collisionDetection={workspaceCollisionDetection}
        onDragStart={handleDragStart}
        onDragCancel={handleDragCancel}
        onDragEnd={handleDragEnd}
      >
        <main className="ktab-scroll relative z-10 flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
          <div
            className={`w-full max-w-[1260px] mx-auto px-6 pt-[68px] ${
              appearance.showBottomDock ? 'pb-32' : 'pb-24'
            }`}
          >
            <SortableContext
              items={visibleBookmarkIds}
              strategy={rectSortingStrategy}
            >
              <div
                key={gridSwitchSeq > 0 ? `${activeGroupId}-${gridSwitchSeq}` : 'initial-grid'}
                className={`grid gap-x-2.5 gap-y-5 ${gridClass}`}
              >
                {visibleBookmarks.map((item, idx) => {
                  const cols = appearance.gridColumns || 14;
                  const col = idx % cols;
                  const row = Math.floor(idx / cols);
                  const waveStep = tabSwitchDir === 1 ? col : Math.max(0, cols - 1 - col);
                  const delayMs = Math.min(200, waveStep * 20 + row * 28);
                  const waveClass =
                    gridSwitchSeq > 0
                      ? tabSwitchDir === 1
                        ? 'tile-wave-next'
                        : 'tile-wave-prev'
                      : '';

                  return (
                    <div
                      key={item.id}
                      style={{ '--tile-delay': `${delayMs}ms` } as React.CSSProperties}
                      className={waveClass}
                    >
                      <ShortcutCard
                        item={item}
                        compact={appearance.compactCard}
                        vividHover={appearance.hoverIntensity === 'vivid'}
                        wallpaperTone={wallpaperTone}
                        isAnyDragging={Boolean(activeDragId)}
                        onEdit={handleEditBookmark}
                        onLaunch={handleLaunchUrl}
                        onTileContextMenu={handleTileContextMenu}
                      />
                    </div>
                  );
                })}

                <div
                  style={
                    {
                      '--tile-delay': `${Math.min(220, visibleBookmarks.length * 16)}ms`,
                    } as React.CSSProperties
                  }
                  className={`flex flex-col items-center ${
                    gridSwitchSeq > 0
                      ? tabSwitchDir === 1
                        ? 'tile-wave-next'
                        : 'tile-wave-prev'
                      : ''
                  }`}
                >
                  <button
                    type="button"
                    onMouseEnter={prefetchShortcutModal}
                    onFocus={prefetchShortcutModal}
                    onClick={handleOpenNewShortcutModal}
                    className="flex flex-col items-center text-center cursor-pointer group"
                  >
                    <div
                      className={`border border-dashed flex items-center justify-center transition-all duration-200 group-hover:-translate-y-1.5 group-hover:scale-105 ${
                        appearance.compactCard
                          ? 'w-[50px] h-[50px] rounded-[14px]'
                          : 'w-[58px] h-[58px] rounded-[16px]'
                      } ${
                        isDarkWp
                          ? 'border-[#C6AC7A]/55 bg-[#191815]/68 group-hover:bg-[#22201B]/86 group-hover:border-[#D4BA88] shadow-[0_10px_22px_-10px_rgba(0,0,0,0.48)]'
                          : 'border-[#C8AE7C]/80 bg-white/68 group-hover:bg-white/90 group-hover:border-[#B89A62] shadow-[0_8px_18px_-10px_rgba(112,90,52,0.16)]'
                      }`}
                    >
                      <Plus
                        className={`w-5 h-5 transition-transform group-hover:scale-110 ${
                          isDarkWp ? 'text-[#DFC695]' : 'text-[#8E7347]'
                        }`}
                      />
                    </div>
                    <span
                      className={`mt-1.5 font-display text-[11px] font-semibold leading-tight ${
                        isDarkWp ? 'tile-label-dark' : 'tile-label-light'
                      }`}
                    >
                      添加节点
                    </span>
                  </button>
                </div>
              </div>
            </SortableContext>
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
            onAddNewNode={handleOpenNewShortcutModal}
            onPrefetchShortcutModal={prefetchShortcutModal}
          />
        )}

        {createPortal(
          <DragOverlay dropAnimation={DROP_ANIMATION} zIndex={110}>
            {activeDragItem ? (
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

      {appearance.showCalendar && <CalendarWidget wallpaperTone={wallpaperTone} />}

      {assetBannerNode}

      {toast && (
        <div
          className={`fixed ${
            appearance.showBottomDock ? 'bottom-[88px]' : 'bottom-6'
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
      )}

      <ContextMenu
        menu={contextMenu}
        groups={groups}
        activeGroupId={activeGroupId}
        dockIdSet={dockIdSet}
        onClose={() => setContextMenu(null)}
        onLaunch={handleLaunchUrl}
        onCopyUrl={actions.handleCopyUrl}
        onEditItem={handleEditBookmark}
        onDuplicateItem={actions.handleDuplicateBookmark}
        onMoveItemToGroup={actions.handleMoveToGroup}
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
        onAddNewNode={handleOpenNewShortcutModal}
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
            onClose={() => setModalOpen(false)}
            onSave={actions.handleSaveBookmark}
            onDelete={(id) => actions.requestDeleteBookmark(id, true)}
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
