import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  defaultDropAnimationSideEffects,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
  type DropAnimation,
} from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy } from '@dnd-kit/sortable';
import { Check, ExternalLink, Plus } from 'lucide-react';
import {
  fetchAccountSecurity,
  fetchSystemStatus,
  getDefaultServerUrl,
  validateAndRefreshSession,
} from './auth/webauthnClient';
import { AuthPage } from './components/AuthPage';
import { CalendarWidget } from './components/CalendarWidget';
import { ConfirmDialog, type ConfirmDialogState } from './components/ConfirmDialog';
import { ContextMenu, type ContextMenuState } from './components/ContextMenu';
import { DaylightCanvas } from './components/DaylightCanvas';
import { GoldParticleCanvas } from './components/GoldParticleCanvas';
import { HeroClock } from './components/HeroClock';
import { PrismSearchBar } from './components/PrismSearchBar';
import { QuickCaptureModal } from './components/QuickCaptureModal';
import { SettingsModal } from './components/SettingsModal';
import { SetupWizardPage } from './components/SetupWizardPage';
import { DragOverlayTile, ShortcutCard } from './components/ShortcutCard';
import { ShortcutModal } from './components/ShortcutModal';
import { TopDock } from './components/TopDock';
import { EMPTY_SECURITY } from './data/seedData';
import { setMeta } from './db/localDb';
import { useExtensionBridgeSync } from './hooks/useExtensionBridgeSync';
import { useWorkspaceActions } from './hooks/useWorkspaceActions';
import { useWorkspacePersistence } from './hooks/useWorkspacePersistence';
import { useWorkspaceSync } from './hooks/useWorkspaceSync';
import type { RemoteMergedState } from './sync/syncEngine';
import type { BookmarkItem } from './types';
import { preloadWallpapers, useWallpaperTone } from './utils/wallpaperTone';

interface NoticeToast {
  id: number;
  text: string;
  badge?: string;
  kind: 'launch' | 'info';
}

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
    latestSnapshotRef,
    resetAllWorkspaceData,
  } = useWorkspacePersistence(() => {
    pushSyncEventRef.current?.('IndexedDB 本地全量数据已水合', 'local');
  });

  const handleRemoteStateMerged = useCallback(
    (merged: RemoteMergedState) => {
      if (merged.groups && merged.groups.length > 0) setGroups(merged.groups);
      if (merged.bookmarks) setBookmarks(merged.bookmarks);
      if (merged.wallpapers && merged.wallpapers.length > 0) {
        setWallpaperGallery(merged.wallpapers);
      }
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
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [toast, setToast] = useState<NoticeToast | null>(null);

  const quickUploadInputRef = useRef<HTMLInputElement>(null);
  const uploadTargetGroupIdRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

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
    // Run on initial mount and whenever auth token changes from null <-> non-null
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
      .catch(() => {
        // Keep existing state on transient network failure
      });
    return () => {
      cancelled = true;
    };
  }, [userSession?.serverUrl, userSession?.token, setSecurity]);

  useEffect(() => {
    preloadWallpapers([
      appearance.customWallpaperUrl,
      ...groups.map((g) => g.wallpaperUrl),
      ...wallpaperGallery.map((w) => w.url),
    ]);
  }, [groups, wallpaperGallery, appearance.customWallpaperUrl]);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--glass-blur', `${appearance.glassBlur}px`);
    root.style.setProperty('--glass-opacity', String(appearance.glassOpacity));
    root.style.setProperty('--halo-intensity', String(appearance.haloIntensity));
  }, [appearance.glassBlur, appearance.glassOpacity, appearance.haloIntensity]);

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

  const activeDragItem = useMemo(
    () => (activeDragId ? bookmarks.find((b) => b.id === activeDragId) ?? null : null),
    [activeDragId, bookmarks]
  );

  const pushNotice = useCallback(
    (text: string, kind: NoticeToast['kind'] = 'info', badge?: string) => {
      const id = Date.now();
      setToast({ id, text, badge, kind });
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => {
        toastTimerRef.current = null;
        setToast((curr) => (curr?.id === id ? null : curr));
      }, 2200);
    },
    []
  );

  const actions = useWorkspaceActions({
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
  });

  const handleSelectGroupWithWave = useCallback(
    (nextId: string) => {
      if (nextId === activeGroupId) return;
      actions.handleSelectGroup(nextId);
      setGridSwitchSeq((s) => s + 1);
    },
    [activeGroupId, actions]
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

  const handleTileContextMenu = useCallback((e: React.MouseEvent, bm: BookmarkItem) => {
    setContextMenu({
      kind: 'tile',
      x: e.clientX,
      y: e.clientY,
      item: bm,
    });
  }, []);

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(String(event.active.id));
    setContextMenu(null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveDragId(null);
    if (!over || active.id === over.id) return;
    actions.handleReorderBookmarks(String(active.id), String(over.id));
  };

  const requestLogout = () => {
    setConfirmDialog({
      title: '确认退出登录？',
      description: '退出后将暂停 PocketBase 云同步并前往登录页，本地缓存数据仍会保留。',
      confirmText: '退出登录',
      tone: 'warning',
      onConfirm: () => {
        setUserSession(null);
        setViewMode('auth');
        pushNotice('已退出当前云同步账号');
      },
    });
  };

  const requestResetDemo = () => {
    setConfirmDialog({
      title: '重置全部本地数据？',
      description: '将清空当前自定义分组、节点、上传壁纸与外观配置，并恢复到初始默认状态。',
      confirmText: '确认重置',
      onConfirm: () => void actions.handleResetDemo(),
    });
  };

  const gridClass =
    appearance.gridColumns === 8
      ? 'grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8'
      : appearance.gridColumns === 12
      ? 'grid-cols-4 sm:grid-cols-6 md:grid-cols-9 lg:grid-cols-12'
      : 'grid-cols-3 sm:grid-cols-5 md:grid-cols-8 lg:grid-cols-10';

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
        <div className="relative z-20 glass-pill rounded-full px-5 py-2.5 flex items-center gap-2.5 text-xs font-semibold text-[#5C4E3A]">
          <span className="w-3.5 h-3.5 rounded-full border-2 border-[#C8AE7C]/40 border-t-[#8E7347] animate-spin" />
          <span>正在检查系统初始化状态...</span>
        </div>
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
        <SetupWizardPage
          onSetupComplete={(session) => {
            void setMeta('lastSyncAtMs', 0).finally(() => {
              setUserSession(session);
              setBootPhase('ready');
              setViewMode('workspace');
              pushSyncEvent(`系统管理员 ${session.email} 初始化完成`, 'sse', true);
              pushNotice(`欢迎，管理员 ${session.displayName}`, 'info', '系统管理员');
            });
          }}
        />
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
        <AuthPage
          initialSession={userSession}
          security={security}
          canReturnToWorkspace={Boolean(userSession?.token)}
          onLoginSuccess={(session) => {
            void setMeta('lastSyncAtMs', 0).finally(() => {
              setUserSession(session);
              setBootPhase('ready');
              setViewMode('workspace');
              const labelMap = {
                passkey: 'Passkey 通行密钥',
                totp: 'TOTP 动态口令',
                password: '密码',
                'password+totp': '密码 + TOTP 2FA',
              };
              pushSyncEvent(
                `已通过 ${labelMap[session.authMethod]} 登录 ${session.email}`,
                'sse',
                true
              );
              pushNotice(`欢迎回来，${session.displayName}`, 'info', labelMap[session.authMethod]);
            });
          }}
          onContinueOffline={() => setViewMode('workspace')}
        />
      </div>
    );
  }

  return (
    <div
      data-wp-tone={wallpaperTone}
      className="h-screen w-screen overflow-hidden flex flex-col relative"
      onContextMenu={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest('input, textarea, [contenteditable="true"]')) return;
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
          onAddGroup={(name) => {
            actions.handleAddGroup(name);
            setGridSwitchSeq((s) => s + 1);
          }}
          onStartRenameGroup={(id) => setRenamingGroupId(id)}
          onCommitRenameGroup={actions.handleRenameGroup}
          onCancelRenameGroup={() => setRenamingGroupId(null)}
          onOpenGroupMenu={(e, group) => {
            const idx = groups.findIndex((g) => g.id === group.id);
            const bookmarkCount = bookmarks.filter((b) => b.groupId === group.id).length;
            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
            const isContextClick = e.type === 'contextmenu';
            setContextMenu({
              kind: 'group',
              x: isContextClick ? e.clientX : rect.left,
              y: isContextClick ? e.clientY : rect.bottom + 8,
              group,
              index: idx,
              total: groups.length,
              bookmarkCount,
            });
          }}
          syncing={syncing}
          syncState={syncState}
          syncLogs={syncLogs}
          onTriggerSync={() => void syncNow(true)}
          onOpenPopupDemo={() => setQuickCaptureOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          userSession={userSession}
          onOpenAuthPage={() => setViewMode('auth')}
          onLogout={requestLogout}
          onRefreshData={() => {
            void syncNow(true).then((ok) => {
              pushNotice(ok ? '工作台数据已刷新同步' : '已校验本地离线数据');
            });
          }}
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

      <main className="ktab-scroll relative z-10 flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
        <div className="w-full max-w-[1280px] mx-auto px-6 pt-[76px] pb-24">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={handleDragStart}
            onDragCancel={() => setActiveDragId(null)}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={visibleBookmarks.map((b) => b.id)}
              strategy={rectSortingStrategy}
            >
              <div
                key={gridSwitchSeq > 0 ? `${activeGroupId}-${gridSwitchSeq}` : 'initial-grid'}
                className={`grid gap-x-5 gap-y-4 ${gridClass}`}
              >
                {visibleBookmarks.map((item, idx) => {
                  const cols = appearance.gridColumns || 10;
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
                        index={idx}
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
                  className={
                    gridSwitchSeq > 0
                      ? tabSwitchDir === 1
                        ? 'tile-wave-next'
                        : 'tile-wave-prev'
                      : ''
                  }
                >
                  <button
                    type="button"
                    onClick={() => {
                      setEditingItem(null);
                      setModalOpen(true);
                    }}
                    className={`w-full rounded-[16px] border border-dashed flex flex-col items-center justify-center gap-1 transition-all duration-200 cursor-pointer group hover:-translate-y-1.5 ${
                      isDarkWp
                        ? 'border-[#C6AC7A]/50 bg-[#191815]/68 hover:bg-[#22201B]/84 hover:border-[#D4BA88] text-[#FAF7F0] shadow-[0_10px_22px_-10px_rgba(0,0,0,0.48)]'
                        : 'border-[#C8AE7C]/75 bg-white/62 hover:bg-white/82 hover:border-[#B89A62] text-[#4F4332] hover:text-[#221F1C] shadow-[0_8px_18px_-10px_rgba(112,90,52,0.14)]'
                    } ${appearance.compactCard ? 'h-[88px]' : 'h-[96px]'}`}
                  >
                    <div
                      className={`w-7 h-7 rounded-xl group-hover:scale-110 shadow-xs flex items-center justify-center transition-transform border ${
                        isDarkWp
                          ? 'bg-[#24211B] border-[#C6AC7A]/35'
                          : 'bg-[#FCFBF7] border-[#E0D4BD]'
                      }`}
                    >
                      <Plus className={`w-3.5 h-3.5 ${isDarkWp ? 'text-[#D4BA88]' : 'text-[#8E7347]'}`} />
                    </div>
                    <span className="text-[10.5px] font-semibold">添加节点</span>
                  </button>
                </div>
              </div>
            </SortableContext>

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
        </div>
      </main>

      {appearance.showCalendar && <CalendarWidget wallpaperTone={wallpaperTone} />}

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[460px] glass-popover rounded-full px-4 py-2 animate-card-enter flex items-center gap-2.5 pointer-events-none">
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
        onClose={() => setContextMenu(null)}
        onLaunch={handleLaunchUrl}
        onCopyUrl={actions.handleCopyUrl}
        onEditItem={handleEditBookmark}
        onDuplicateItem={actions.handleDuplicateBookmark}
        onMoveItemToGroup={actions.handleMoveToGroup}
        onDeleteItem={(id) => actions.requestDeleteBookmark(id, false)}
        onRenameGroup={(groupId) => setRenamingGroupId(groupId)}
        onChangeGroupAccent={actions.handleChangeGroupAccent}
        onUploadGroupWallpaper={(groupId) => {
          uploadTargetGroupIdRef.current = groupId;
          quickUploadInputRef.current?.click();
        }}
        onResetGroupWallpaper={(groupId) => actions.handleSetGroupWallpaper(groupId, undefined)}
        onMoveGroup={actions.handleMoveGroup}
        onDeleteGroup={actions.requestDeleteGroup}
        onAddNewNode={() => {
          setEditingItem(null);
          setModalOpen(true);
        }}
        onUploadCurrentTabWallpaper={() => {
          uploadTargetGroupIdRef.current = activeGroupId;
          quickUploadInputRef.current?.click();
        }}
        onCycleWallpaper={actions.handleCycleWallpaper}
        onOpenPopupDemo={() => setQuickCaptureOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenAuthPage={() => setViewMode('auth')}
      />

      <ShortcutModal
        open={modalOpen}
        editingItem={editingItem}
        groups={groups}
        defaultGroupId={activeGroupId}
        userSession={userSession}
        onClose={() => setModalOpen(false)}
        onSave={actions.handleSaveBookmark}
        onDelete={(id) => actions.requestDeleteBookmark(id, true)}
      />

      <SettingsModal
        open={settingsOpen}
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
        onTriggerSync={() => void syncNow(true)}
        onLogout={() => {
          setUserSession(null);
          clearSyncLogs();
          setViewMode('auth');
        }}
        onOpenAuthPage={() => setViewMode('auth')}
        onExportJson={actions.handleExportJson}
        onImportJson={actions.handleImportJson}
        onResetDemo={() => void actions.handleResetDemo()}
        onRequestConfirm={(dialog) => setConfirmDialog(dialog)}
        onClose={() => setSettingsOpen(false)}
      />

      <QuickCaptureModal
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
              : `批量收藏 ${items.length} 个浏览器标签页并写入同步队列`,
            'extension',
            true
          );
          pushNotice(
            items.length === 1
              ? `已收藏「${items[0].title}」`
              : `已批量收藏 ${items[0].title} 等 ${items.length} 个标签页`
          );
        }}
      />

      <ConfirmDialog
        dialog={confirmDialog}
        onCancel={() => setConfirmDialog(null)}
      />
    </div>
  );
}

export default App;
