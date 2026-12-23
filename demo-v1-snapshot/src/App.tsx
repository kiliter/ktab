import { useEffect, useMemo, useState } from 'react';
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
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
} from '@dnd-kit/sortable';
import {
  Check,
  Chrome,
  ExternalLink,
  LogIn,
  Pin,
  Plus,
  RotateCcw,
  Settings,
} from 'lucide-react';
import { AuthPage } from './components/AuthPage';
import { CalendarWidget } from './components/CalendarWidget';
import { ContextMenu, type ContextMenuState } from './components/ContextMenu';
import { DaylightCanvas } from './components/DaylightCanvas';
import { MockPopupModal } from './components/MockPopupModal';
import { PrismSearchBar } from './components/PrismSearchBar';
import { SettingsModal } from './components/SettingsModal';
import { DragOverlayTile, ShortcutCard } from './components/ShortcutCard';
import { ShortcutModal } from './components/ShortcutModal';
import { TopDock } from './components/TopDock';
import {
  createInitialMacEvents,
  type MacCalendarEvent,
} from './data/calendarData';
import {
  DEFAULT_APPEARANCE,
  DEFAULT_SECURITY,
  DEFAULT_USER_SESSION,
  INITIAL_BOOKMARKS,
  INITIAL_GROUPS,
  INITIAL_SEARCH_ENGINES,
} from './data/seedData';
import type {
  AppearanceConfig,
  BookmarkItem,
  CustomSearchEngine,
  GroupItem,
  SecuritySettings,
  SyncLogEntry,
  UserSession,
  WallpaperPresetId,
} from './types';

interface NoticeToast {
  id: number;
  text: string;
  badge?: string;
  kind: 'launch' | 'info';
}

const PRESET_ORDER: Array<Exclude<WallpaperPresetId, 'custom'>> = [
  'prism-glacier',
  'morning-peach',
  'clear-mint',
  'sunlit-horizon',
  'pure-porcelain',
];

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

function nowTimeStr() {
  return new Date().toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function App() {
  const [groups, setGroups] = useState<GroupItem[]>(() =>
    loadJson('ktab_demo_groups_v7', INITIAL_GROUPS)
  );
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() =>
    loadJson('ktab_demo_bookmarks_v7', INITIAL_BOOKMARKS)
  );
  const [appearance, setAppearance] = useState<AppearanceConfig>(() =>
    loadJson('ktab_demo_appearance_v10', DEFAULT_APPEARANCE)
  );
  const [calendarEvents, setCalendarEvents] = useState<MacCalendarEvent[]>(() =>
    loadJson('ktab_demo_calendar_v9', createInitialMacEvents())
  );
  const [engines, setEngines] = useState<CustomSearchEngine[]>(() =>
    loadJson('ktab_demo_engines_v7', INITIAL_SEARCH_ENGINES)
  );
  const [userSession, setUserSession] = useState<UserSession | null>(() =>
    loadJson('ktab_demo_session_v7', DEFAULT_USER_SESSION)
  );
  const [security, setSecurity] = useState<SecuritySettings>(() =>
    loadJson('ktab_demo_security_v8', DEFAULT_SECURITY)
  );
  const [viewMode, setViewMode] = useState<'workspace' | 'auth'>('workspace');

  const [activeGroupId, setActiveGroupId] = useState<string>(
    () => groups[0]?.id ?? 'workspace'
  );
  const [syncPulseKey, setSyncPulseKey] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [syncLogs, setSyncLogs] = useState<SyncLogEntry[]>([
    {
      id: 'init-1',
      time: nowTimeStr(),
      message: 'Local-First 缓存加载完成（0ms 渲染）',
      channel: 'local',
    },
    {
      id: 'init-2',
      time: nowTimeStr(),
      message: 'PocketBase SSE 通道已建立 · 多端实时同步就绪',
      channel: 'sse',
    },
  ]);

  const [clock, setClock] = useState(() => new Date());
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<BookmarkItem | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [popupDemoOpen, setPopupDemoOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [toast, setToast] = useState<NoticeToast | null>(null);

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('ktab_demo_groups_v7', JSON.stringify(groups));
      localStorage.setItem('ktab_demo_bookmarks_v7', JSON.stringify(bookmarks));
      localStorage.setItem('ktab_demo_engines_v7', JSON.stringify(engines));
      localStorage.setItem('ktab_demo_session_v7', JSON.stringify(userSession));
      localStorage.setItem('ktab_demo_security_v8', JSON.stringify(security));
      const safeAppearance =
        appearance.customWallpaperUrl?.startsWith('blob:')
          ? { ...appearance, wallpaperPreset: 'prism-glacier' as const, customWallpaperUrl: null }
          : appearance;
      localStorage.setItem('ktab_demo_appearance_v10', JSON.stringify(safeAppearance));
      localStorage.setItem('ktab_demo_calendar_v9', JSON.stringify(calendarEvents));
    } catch {
      // ignore storage errors
    }
  }, [groups, bookmarks, engines, userSession, security, appearance, calendarEvents]);

  // Apply CSS custom properties for optical glass tuning
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--glass-blur', `${appearance.glassBlur}px`);
    root.style.setProperty('--glass-opacity', String(appearance.glassOpacity));
    root.style.setProperty('--halo-intensity', String(appearance.haloIntensity));
  }, [appearance.glassBlur, appearance.glassOpacity, appearance.haloIntensity]);

  // Live clock tick
  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    })
  );

  const visibleBookmarks = useMemo(
    () => bookmarks.filter((b) => b.groupId === activeGroupId),
    [bookmarks, activeGroupId]
  );

  const pushNotice = (text: string, kind: NoticeToast['kind'] = 'info', badge?: string) => {
    const id = Date.now();
    setToast({ id, text, badge, kind });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 2200);
  };

  const pushSyncEvent = (
    message: string,
    channel: SyncLogEntry['channel'] = 'sse',
    withPulse = false
  ) => {
    setSyncing(true);
    if (withPulse) setSyncPulseKey((k) => k + 1);
    setSyncLogs((prev) => [
      { id: `${Date.now()}-${Math.random()}`, time: nowTimeStr(), message, channel },
      ...prev.slice(0, 12),
    ]);
    setTimeout(() => setSyncing(false), 520);
  };

  const handleLaunchUrl = (title: string, url: string, badge?: string) => {
    if (appearance.openInNewTab) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      window.location.href = url;
    }
    pushNotice(`已打开 ${title}`, 'launch', badge);
  };

  const handleCopyUrl = (url: string) => {
    navigator.clipboard?.writeText(url).catch(() => {});
    pushNotice(`已复制地址：${url}`, 'info');
  };

  const activeDragItem = useMemo(
    () => (activeDragId ? bookmarks.find((b) => b.id === activeDragId) ?? null : null),
    [activeDragId, bookmarks]
  );

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(String(event.active.id));
    setContextMenu(null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveDragId(null);
    if (!over || active.id === over.id) return;

    setBookmarks((prev) => {
      const oldIndex = prev.findIndex((b) => b.id === active.id);
      const newIndex = prev.findIndex((b) => b.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
    pushSyncEvent('拖拽排序已更新（分数索引单条同步）', 'local');
  };

  const handleSaveBookmark = (item: BookmarkItem) => {
    setBookmarks((prev) => {
      const exists = prev.some((b) => b.id === item.id);
      if (exists) {
        return prev.map((b) => (b.id === item.id ? item : b));
      }
      return [...prev, item];
    });
    setActiveGroupId(item.groupId);
    pushSyncEvent(`已同步「${item.title}」至云服务器`, 'sse');
  };

  const handleDuplicateBookmark = (item: BookmarkItem) => {
    const copy: BookmarkItem = {
      ...item,
      id: `bm-${Date.now()}`,
      title: `${item.title} 副本`,
      environments: item.environments?.map((e, i) => ({
        ...e,
        id: `env-${Date.now()}-${i}`,
      })),
    };
    setBookmarks((prev) => [...prev, copy]);
    pushSyncEvent(`已创建副本「${copy.title}」`, 'local');
    pushNotice(`已创建「${copy.title}」`);
  };

  const handleMoveToGroup = (itemId: string, targetGroupId: string) => {
    const targetGroup = groups.find((g) => g.id === targetGroupId);
    setBookmarks((prev) =>
      prev.map((b) => (b.id === itemId ? { ...b, groupId: targetGroupId } : b))
    );
    if (targetGroup) {
      pushSyncEvent(`已移动节点至「${targetGroup.name}」`, 'sse');
      pushNotice(`已移动到「${targetGroup.name}」`);
    }
  };

  const handleDeleteBookmark = (id: string) => {
    const target = bookmarks.find((b) => b.id === id);
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
    if (target) {
      pushSyncEvent(`已删除「${target.title}」（写入 Tombstone）`, 'sse');
      pushNotice(`已删除「${target.title}」`);
    }
  };

  const handleAddGroup = (name: string) => {
    const palette = ['#2563EB', '#0EA5E9', '#10B981', '#8B5CF6', '#EC4899', '#F59E0B'];
    const id = `grp-${Date.now()}`;
    setGroups((prev) => [
      ...prev,
      { id, name, accent: palette[prev.length % palette.length] },
    ]);
    setActiveGroupId(id);
    pushSyncEvent(`新建空间分组「${name}」`, 'sse');
  };

  const handleCycleWallpaper = () => {
    const currIdx = PRESET_ORDER.indexOf(
      appearance.wallpaperPreset === 'custom'
        ? 'prism-glacier'
        : appearance.wallpaperPreset
    );
    const nextPreset = PRESET_ORDER[(currIdx + 1) % PRESET_ORDER.length];
    setAppearance((prev) => ({ ...prev, wallpaperPreset: nextPreset }));
    setSyncPulseKey((k) => k + 1);
    pushNotice('已切换下一款亮色光影主题');
  };

  const handleExportJson = () => {
    const payload = {
      schemaVersion: 1,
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
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (Array.isArray(parsed.groups)) setGroups(parsed.groups);
        if (Array.isArray(parsed.bookmarks)) setBookmarks(parsed.bookmarks);
        if (Array.isArray(parsed.engines)) setEngines(parsed.engines);
        if (parsed.appearance) setAppearance({ ...DEFAULT_APPEARANCE, ...parsed.appearance });
        pushSyncEvent(`已从 ${file.name} 恢复全量备份`, 'local', true);
      } catch {
        pushNotice('JSON 文件格式无效');
      }
    };
    reader.readAsText(file);
  };

  const handleResetDemo = () => {
    localStorage.removeItem('ktab_demo_groups_v7');
    localStorage.removeItem('ktab_demo_bookmarks_v7');
    localStorage.removeItem('ktab_demo_appearance_v10');
    localStorage.removeItem('ktab_demo_calendar_v9');
    localStorage.removeItem('ktab_demo_engines_v7');
    localStorage.removeItem('ktab_demo_session_v7');
    localStorage.removeItem('ktab_demo_security_v8');
    setGroups(INITIAL_GROUPS);
    setBookmarks(INITIAL_BOOKMARKS);
    setAppearance(DEFAULT_APPEARANCE);
    setCalendarEvents(createInitialMacEvents());
    setEngines(INITIAL_SEARCH_ENGINES);
    setUserSession(DEFAULT_USER_SESSION);
    setSecurity(DEFAULT_SECURITY);
    setActiveGroupId('workspace');
    pushSyncEvent('已重置全部演示数据', 'local', true);
    pushNotice('已恢复默认演示数据');
  };

  const gridClass =
    appearance.gridColumns === 7
      ? 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7'
      : appearance.gridColumns === 8
      ? 'grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8'
      : 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6';

  const hours = String(clock.getHours()).padStart(2, '0');
  const minutes = String(clock.getMinutes()).padStart(2, '0');
  const seconds = clock.getSeconds();
  const dateLabel = clock.toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });

  // Full-screen Spatial Light-Mode Auth View
  if (viewMode === 'auth') {
    return (
      <div className="min-h-screen relative">
        <DaylightCanvas config={appearance} radarPulseKey={syncPulseKey} />
        <AuthPage
          initialSession={userSession}
          security={security}
          onLoginSuccess={(session) => {
            setUserSession(session);
            setViewMode('workspace');
            const labelMap = {
              passkey: 'Passkey 通行密钥',
              totp: 'TOTP 动态口令',
              password: '密码',
              'password+totp': '密码 + TOTP 2FA',
            };
            pushSyncEvent(`已通过 ${labelMap[session.authMethod]} 登录 ${session.email}`, 'sse', true);
            pushNotice(`欢迎回来，${session.displayName}`, 'info', labelMap[session.authMethod]);
          }}
          onContinueOffline={() => {
            setViewMode('workspace');
          }}
        />
      </div>
    );
  }

  return (
    <div
      className="min-h-screen flex flex-col relative"
      onContextMenu={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest('input, textarea, [contenteditable="true"]')) return;
        e.preventDefault();
        setContextMenu({ kind: 'canvas', x: e.clientX, y: e.clientY });
      }}
    >
      {/* 3D Interactive Spatial Light Sci-Fi Canvas */}
      <DaylightCanvas config={appearance} radarPulseKey={syncPulseKey} />

      {/* Subtle Aerospace Viewport Bottom HUD Marks */}
      <div className="fixed inset-x-5 bottom-4 pointer-events-none select-none z-0 hidden lg:flex items-center justify-between font-mono-tech text-[10px] tracking-[0.14em] text-slate-500/50">
        <div className="flex items-center gap-2">
          <span className="text-sky-500/80">+</span>
          <span>KTAB.SPATIAL // LOCAL-FIRST · RIGHT-CLICK ENABLED</span>
        </div>
        <div className="flex items-center gap-2">
          <span>GRID.{appearance.gridColumns}X // {bookmarks.length} NODES</span>
          <span className="text-sky-500/80">+</span>
        </div>
      </div>

      {/* Floating Top Navigation Dock */}
      <TopDock
        groups={groups}
        activeGroupId={activeGroupId}
        onSelectGroup={setActiveGroupId}
        onAddGroup={handleAddGroup}
        syncing={syncing}
        syncLogs={syncLogs}
        onTriggerSync={() =>
          pushSyncEvent('手动拉取 PocketBase 增量：全端数据一致', 'sse', true)
        }
        onOpenPopupDemo={() => setPopupDemoOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        userSession={userSession}
        onOpenAuthPage={() => setViewMode('auth')}
      />

      {/* Main Centered Spatial Cockpit Stage */}
      <main className="flex-1 w-full max-w-[1110px] mx-auto px-5 pt-5 pb-24 flex flex-col items-center">
        {/* Aerospace Light HUD Clock + Flanking Live Telemetry Wings */}
        {appearance.showClock && (
          <section className="w-full flex items-center justify-center gap-6 md:gap-12 mb-6 select-none">
            {/* Left HUD Wing: Extension Bridge Status */}
            <button
              type="button"
              onClick={() => setPopupDemoOpen(true)}
              title="点击模拟 Chrome 扩展一键收藏弹窗"
              className="hidden md:flex items-center gap-3 px-3.5 py-2 rounded-2xl glass-pill hover:bg-white/95 transition-all cursor-pointer text-left group"
            >
              <div className="w-7 h-7 rounded-xl bg-sky-500/12 text-sky-600 flex items-center justify-center">
                <Chrome className="w-4 h-4" />
              </div>
              <div>
                <div className="font-mono-tech text-[9.5px] tracking-wider text-slate-400 uppercase">
                  EXT.BRIDGE // MV3
                </div>
                <div className="text-xs font-semibold text-slate-800 group-hover:text-sky-700 transition-colors">
                  扩展桥接已就绪
                </div>
              </div>
            </button>

            {/* Centerpiece: Oversized Sculptural Prism Clock */}
            <div className="text-center">
              <div className="inline-flex items-baseline justify-center font-display font-extrabold text-[62px] sm:text-[74px] leading-none tracking-[-0.05em] tabular-nums">
                <span className="prism-clock-text">{hours}</span>
                <span className="text-sky-500 mx-0.5 animate-pulse">:</span>
                <span className="prism-clock-text">{minutes}</span>
                {appearance.showSeconds && (
                  <span className="ml-2 font-mono-tech text-sm font-semibold text-sky-600/85 self-end mb-2">
                    {String(seconds).padStart(2, '0')}
                  </span>
                )}
              </div>
              {appearance.showSeconds && (
                <div className="w-36 h-[2px] mx-auto mt-1.5 rounded-full bg-white/75 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-400 via-indigo-500 to-fuchsia-400 transition-all duration-700"
                    style={{ width: `${Math.max(4, (seconds / 59) * 100)}%` }}
                  />
                </div>
              )}
              <div className="mt-2 font-mono-tech text-[11px] tracking-wide text-slate-500">
                {dateLabel}
              </div>
            </div>

            {/* Right HUD Wing: PocketBase SSE Sync Pulse */}
            <button
              type="button"
              onClick={() =>
                pushSyncEvent('手动触发 PocketBase SSE 同步校验：全端一致', 'sse', true)
              }
              title="点击触发实时同步脉冲校验"
              className="hidden md:flex items-center gap-3 px-3.5 py-2 rounded-2xl glass-pill hover:bg-white/95 transition-all cursor-pointer text-left group"
            >
              <div className="text-right">
                <div className="font-mono-tech text-[9.5px] tracking-wider text-slate-400 uppercase">
                  SYNC.SSE // 0MS
                </div>
                <div className="text-xs font-semibold text-slate-800 group-hover:text-emerald-700 transition-colors">
                  {!userSession ? '本地离线模式' : syncing ? '增量同步中' : '云端已同步'}
                </div>
              </div>
              <span className="relative flex h-2.5 w-2.5">
                {userSession && (
                  <span
                    className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"
                    style={{
                      animation: 'pulse-ring 2.2s cubic-bezier(0,0,0.2,1) infinite',
                    }}
                  />
                )}
                <span
                  className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                    userSession ? 'bg-emerald-500' : 'bg-slate-400'
                  }`}
                />
              </span>
            </button>
          </section>
        )}

        {/* Precision Machined Command Search Bar */}
        <section className={`w-full ${appearance.showClock ? 'mb-8' : 'mt-6 mb-9'}`}>
          <PrismSearchBar
            bookmarks={bookmarks}
            engines={engines}
            defaultEngineId={appearance.defaultEngineId}
            autoFocus={appearance.autoFocusSearch}
            onLaunchUrl={handleLaunchUrl}
          />
        </section>

        {/* 2-Zone Spatial Layout: Left Compact Glossy Tile Matrix + Right Holiday & macOS Calendar */}
        <section className="w-full flex flex-col xl:flex-row items-start gap-5">
          <div className="flex-1 min-w-0 w-full">
            <div className="flex items-center justify-between mb-3 px-1">
              <div className="flex items-center gap-2">
                <span className="font-mono-tech text-[11px] font-semibold tracking-wider text-slate-700 uppercase">
                  {groups.find((g) => g.id === activeGroupId)?.name}
                </span>
                <span className="font-mono-tech text-[10px] px-2 py-0.5 rounded-full bg-white/75 text-sky-700 border border-white/90">
                  {visibleBookmarks.length} NODES
                </span>
                <span className="hidden md:inline text-[11px] text-slate-400">
                  · 悬停多环境直达 · 右键呼出菜单 · 拖拽排序
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  setEditingItem(null);
                  setModalOpen(true);
                }}
                className="glass-pill rounded-full px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-white flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-sky-600" />
                新增节点
              </button>
            </div>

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
                <div className={`grid gap-2.5 ${gridClass}`}>
                  {visibleBookmarks.map((item, idx) => (
                    <ShortcutCard
                      key={item.id}
                      item={item}
                      index={idx}
                      compact={appearance.compactCard}
                      vividHover={appearance.hoverIntensity === 'vivid'}
                      isAnyDragging={Boolean(activeDragId)}
                      onEdit={(bm) => {
                        setEditingItem(bm);
                        setModalOpen(true);
                      }}
                      onLaunch={handleLaunchUrl}
                      onTileContextMenu={(e, bm) => {
                        setContextMenu({
                          kind: 'tile',
                          x: e.clientX,
                          y: e.clientY,
                          item: bm,
                        });
                      }}
                    />
                  ))}

                  {/* Compact Ghost Add Tile */}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingItem(null);
                      setModalOpen(true);
                    }}
                    className={`rounded-[18px] border border-dashed border-sky-400/45 bg-white/32 hover:bg-white/70 hover:border-sky-500/75 hover:-translate-y-1.5 backdrop-blur-md flex flex-col items-center justify-center gap-1 text-slate-500 hover:text-sky-700 transition-all duration-300 cursor-pointer group ${
                      appearance.compactCard ? 'h-[90px]' : 'h-[98px]'
                    }`}
                  >
                    <div className="w-7 h-7 rounded-xl bg-white/90 group-hover:scale-115 shadow-xs flex items-center justify-center transition-transform">
                      <Plus className="w-3.5 h-3.5 text-sky-600" />
                    </div>
                    <span className="text-[10.5px] font-semibold">添加节点</span>
                  </button>
                </div>
              </SortableContext>

              <DragOverlay dropAnimation={DROP_ANIMATION} zIndex={110}>
                {activeDragItem ? (
                  <DragOverlayTile
                    item={activeDragItem}
                    compact={appearance.compactCard}
                  />
                ) : null}
              </DragOverlay>
            </DndContext>
          </div>

          {appearance.showCalendar && (
            <div className="w-full xl:w-[314px] shrink-0 xl:mt-[34px]">
              <CalendarWidget
                events={calendarEvents}
                onAddEvent={(ev) => {
                  setCalendarEvents((prev) => [...prev, ev]);
                  pushNotice(`已添加日程「${ev.title}」`);
                }}
                onSyncMacCalendar={() => {
                  pushSyncEvent('已拉取 iCloud CalDAV / .ics 订阅并更新缓存（方案 A）', 'sse', true);
                  pushNotice('iCloud 日历日程已刷新');
                }}
              />
            </div>
          )}
        </section>
      </main>

      {/* Floating Magnetic Liquid-Glass Bottom Dock */}
      {appearance.showBottomDock && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30">
          <div className="magnetic-dock rounded-full px-2.5 py-1.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setModalOpen(true);
              }}
              title="新增快捷节点"
              className="dock-btn h-9 px-3.5 rounded-full bg-gradient-to-tr from-sky-500 to-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-sky-500/25 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">新增节点</span>
            </button>

            <button
              type="button"
              onClick={() => setPopupDemoOpen(true)}
              title="模拟扩展一键收藏当前页"
              className="dock-btn w-9 h-9 rounded-full bg-white/85 hover:bg-white text-slate-800 flex items-center justify-center shadow-xs cursor-pointer"
            >
              <Pin className="w-4 h-4 text-sky-600" />
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title="打开系统设置中心"
              className="dock-btn w-9 h-9 rounded-full bg-white/85 hover:bg-white text-slate-800 flex items-center justify-center shadow-xs cursor-pointer"
            >
              <Settings className="w-4 h-4 text-indigo-600" />
            </button>

            <button
              type="button"
              onClick={() => setViewMode('auth')}
              title="预览登录页 / 账号同步"
              className="dock-btn w-9 h-9 rounded-full bg-white/85 hover:bg-white text-slate-800 flex items-center justify-center shadow-xs cursor-pointer"
            >
              <LogIn className="w-4 h-4 text-fuchsia-600" />
            </button>

            <div className="w-px h-5 bg-slate-300/60 mx-0.5" />

            <button
              type="button"
              onClick={handleResetDemo}
              title="重置演示数据"
              className="dock-btn w-9 h-9 rounded-full bg-white/65 hover:bg-white text-slate-500 hover:text-slate-900 flex items-center justify-center cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Non-blocking Quick Feedback Pill */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 max-w-[460px] glass-popover rounded-full px-4 py-2 animate-card-enter flex items-center gap-2.5 pointer-events-none">
          <span className="w-6 h-6 rounded-full bg-sky-500/12 text-sky-700 flex items-center justify-center shrink-0">
            {toast.kind === 'launch' ? (
              <ExternalLink className="w-3.5 h-3.5" />
            ) : (
              <Check className="w-3.5 h-3.5" />
            )}
          </span>
          <span className="text-xs font-semibold text-slate-900 truncate">
            {toast.text}
          </span>
          {toast.badge && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/12 text-emerald-700 shrink-0">
              {toast.badge}
            </span>
          )}
        </div>
      )}

      {/* Custom Spatial Glass Right-Click Context Menu */}
      <ContextMenu
        menu={contextMenu}
        groups={groups}
        onClose={() => setContextMenu(null)}
        onLaunch={handleLaunchUrl}
        onCopyUrl={handleCopyUrl}
        onEditItem={(bm) => {
          setEditingItem(bm);
          setModalOpen(true);
        }}
        onDuplicateItem={handleDuplicateBookmark}
        onMoveItemToGroup={handleMoveToGroup}
        onDeleteItem={handleDeleteBookmark}
        onAddNewNode={() => {
          setEditingItem(null);
          setModalOpen(true);
        }}
        onCycleWallpaper={handleCycleWallpaper}
        onOpenPopupDemo={() => setPopupDemoOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenAuthPage={() => setViewMode('auth')}
      />

      {/* Modals */}
      <ShortcutModal
        open={modalOpen}
        editingItem={editingItem}
        groups={groups}
        defaultGroupId={activeGroupId}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveBookmark}
        onDelete={handleDeleteBookmark}
      />

      <SettingsModal
        open={settingsOpen}
        config={appearance}
        engines={engines}
        userSession={userSession}
        security={security}
        syncLogs={syncLogs}
        onChangeConfig={setAppearance}
        onChangeEngines={setEngines}
        onChangeSecurity={setSecurity}
        onTriggerSync={() =>
          pushSyncEvent('手动同步完成：所有设备已最新', 'sse', true)
        }
        onLogout={() => {
          setUserSession(null);
          setViewMode('auth');
        }}
        onOpenAuthPage={() => setViewMode('auth')}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
        onResetDemo={handleResetDemo}
        onClose={() => setSettingsOpen(false)}
      />

      <MockPopupModal
        open={popupDemoOpen}
        groups={groups}
        onClose={() => setPopupDemoOpen(false)}
        onCaptureBookmark={(item) => {
          handleSaveBookmark(item);
          pushSyncEvent(`扩展 Popup 一键抓取「${item.title}」并推送 SSE`, 'extension', true);
        }}
      />
    </div>
  );
}

export default App;
