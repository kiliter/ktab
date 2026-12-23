import { useEffect, useMemo, useRef, useState } from 'react';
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
  ExternalLink,
  Plus,
} from 'lucide-react';
import { AuthPage } from './components/AuthPage';
import { CalendarWidget } from './components/CalendarWidget';
import { ConfirmDialog, type ConfirmDialogState } from './components/ConfirmDialog';
import { ContextMenu, type ContextMenuState } from './components/ContextMenu';
import { DaylightCanvas } from './components/DaylightCanvas';
import { MockPopupModal } from './components/MockPopupModal';
import { PrismSearchBar } from './components/PrismSearchBar';
import { SettingsModal } from './components/SettingsModal';
import { DragOverlayTile, ShortcutCard } from './components/ShortcutCard';
import { ShortcutModal } from './components/ShortcutModal';
import { TopDock } from './components/TopDock';
import { preloadWallpapers, useWallpaperTone } from './utils/wallpaperTone';
import {
  DEFAULT_APPEARANCE,
  DEFAULT_SECURITY,
  DEFAULT_USER_SESSION,
  INITIAL_BOOKMARKS,
  INITIAL_GROUPS,
  INITIAL_SEARCH_ENGINES,
  INITIAL_WALLPAPER_GALLERY,
} from './data/seedData';
import type {
  AppearanceConfig,
  BookmarkItem,
  CustomSearchEngine,
  GroupItem,
  SecuritySettings,
  SyncLogEntry,
  UserSession,
  WallpaperGalleryItem,
} from './types';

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
    loadJson('ktab_demo_groups_v12', INITIAL_GROUPS)
  );
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() =>
    loadJson('ktab_demo_bookmarks_v13', INITIAL_BOOKMARKS)
  );
  const [appearance, setAppearance] = useState<AppearanceConfig>(() =>
    loadJson('ktab_demo_appearance_v17', DEFAULT_APPEARANCE)
  );
  const [wallpaperGallery, setWallpaperGallery] = useState<WallpaperGalleryItem[]>(() =>
    loadJson('ktab_demo_wallpapers_v12', INITIAL_WALLPAPER_GALLERY)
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
  const [tabSwitchDir, setTabSwitchDir] = useState<1 | -1>(1);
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
      message: 'PocketBase SSE 通道已建立 · 分组壁纸已缓存',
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
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [toast, setToast] = useState<NoticeToast | null>(null);

  const quickUploadInputRef = useRef<HTMLInputElement>(null);
  const uploadTargetGroupIdRef = useRef<string | null>(null);

  // Persist to localStorage (keep dataURLs / static URLs; strip ephemeral blob: URLs)
  useEffect(() => {
    try {
      const safeGroups = groups.map((g) =>
        g.wallpaperUrl?.startsWith('blob:') ? { ...g, wallpaperUrl: undefined } : g
      );
      const safeGallery = wallpaperGallery.filter((w) => !w.url.startsWith('blob:'));
      const safeAppearance = appearance.customWallpaperUrl?.startsWith('blob:')
        ? { ...appearance, customWallpaperUrl: '/wallpapers/sunset-clouds.jpg' }
        : appearance;

      localStorage.setItem('ktab_demo_groups_v12', JSON.stringify(safeGroups));
      localStorage.setItem('ktab_demo_bookmarks_v13', JSON.stringify(bookmarks));
      localStorage.setItem('ktab_demo_wallpapers_v12', JSON.stringify(safeGallery));
      localStorage.setItem('ktab_demo_engines_v7', JSON.stringify(engines));
      localStorage.setItem('ktab_demo_session_v7', JSON.stringify(userSession));
      localStorage.setItem('ktab_demo_security_v8', JSON.stringify(security));
      localStorage.setItem('ktab_demo_appearance_v17', JSON.stringify(safeAppearance));
    } catch {
      // ignore quota errors on very large uploaded dataURLs
    }
  }, [
    groups,
    bookmarks,
    wallpaperGallery,
    engines,
    userSession,
    security,
    appearance,
  ]);

  // Pre-decode all group & gallery wallpapers in background so tab switching is 0ms stutter-free
  useEffect(() => {
    preloadWallpapers([
      appearance.customWallpaperUrl,
      ...groups.map((g) => g.wallpaperUrl),
      ...wallpaperGallery.map((w) => w.url),
    ]);
  }, [groups, wallpaperGallery, appearance.customWallpaperUrl]);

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

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId) ?? groups[0],
    [groups, activeGroupId]
  );

  // Per-Tab Wallpaper Resolution: Group-specific wallpaper -> Global default wallpaper
  const activeWallpaperUrl = useMemo(() => {
    if (activeGroup?.wallpaperUrl) return activeGroup.wallpaperUrl;
    if (appearance.wallpaperPreset === 'custom' && appearance.customWallpaperUrl) {
      return appearance.customWallpaperUrl;
    }
    return null;
  }, [activeGroup, appearance.wallpaperPreset, appearance.customWallpaperUrl]);

  // Automatic Wallpaper Luminance Detection ('light' vs 'dark' adaptive ink!)
  const wallpaperTone = useWallpaperTone(activeWallpaperUrl);
  const isDarkWp = wallpaperTone === 'dark';

  const visibleBookmarks = useMemo(
    () => bookmarks.filter((b) => b.groupId === activeGroupId),
    [bookmarks, activeGroupId]
  );

  const activeDragItem = useMemo(
    () => (activeDragId ? bookmarks.find((b) => b.id === activeDragId) ?? null : null),
    [activeDragId, bookmarks]
  );

  const pushNotice = (
    text: string,
    kind: NoticeToast['kind'] = 'info',
    badge?: string
  ) => {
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

  const handleSelectGroup = (nextId: string) => {
    if (nextId === activeGroupId) return;
    const oldIdx = groups.findIndex((g) => g.id === activeGroupId);
    const newIdx = groups.findIndex((g) => g.id === nextId);
    setTabSwitchDir(newIdx >= oldIdx ? 1 : -1);
    setActiveGroupId(nextId);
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
    const palette = ['#2563EB', '#0EA5E9', '#10B981', '#8B5CF6', '#EC4899', '#F59E0B'];
    const id = `grp-${Date.now()}`;
    setGroups((prev) => [
      ...prev,
      { id, name, accent: palette[prev.length % palette.length] },
    ]);
    setActiveGroupId(id);
    pushSyncEvent(`新建空间分组「${name}」`, 'sse');
  };

  const handleRenameGroup = (id: string, name: string) => {
    const trimmed = name.trim();
    setRenamingGroupId(null);
    if (!trimmed) return;
    setGroups((prev) => prev.map((g) => (g.id === id ? { ...g, name: trimmed } : g)));
    pushSyncEvent(`分组已重命名为「${trimmed}」`, 'sse');
    pushNotice(`已重命名为「${trimmed}」`);
  };

  const handleChangeGroupAccent = (id: string, accent: string) => {
    setGroups((prev) => prev.map((g) => (g.id === id ? { ...g, accent } : g)));
    setContextMenu((curr) =>
      curr?.kind === 'group' && curr.group.id === id
        ? { ...curr, group: { ...curr.group, accent } }
        : curr
    );
    pushSyncEvent('已更新分组色标', 'sse');
  };

  const handleMoveGroup = (id: string, direction: 'left' | 'right') => {
    setGroups((prev) => {
      const idx = prev.findIndex((g) => g.id === id);
      if (idx === -1) return prev;
      const targetIdx = direction === 'left' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      return arrayMove(prev, idx, targetIdx);
    });
    pushSyncEvent('已调整空间分组排序', 'sse');
  };

  const handleDeleteGroup = (id: string) => {
    if (groups.length <= 1) {
      pushNotice('至少需要保留 1 个空间分组');
      return;
    }
    const target = groups.find((g) => g.id === id);
    const remaining = groups.filter((g) => g.id !== id);
    const fallbackGroup = remaining[0];
    const movedCount = bookmarks.filter((b) => b.groupId === id).length;

    if (movedCount > 0 && fallbackGroup) {
      setBookmarks((prev) =>
        prev.map((b) => (b.groupId === id ? { ...b, groupId: fallbackGroup.id } : b))
      );
    }
    setGroups(remaining);
    if (activeGroupId === id && fallbackGroup) {
      setActiveGroupId(fallbackGroup.id);
    }
    if (target) {
      pushSyncEvent(`已删除分组「${target.name}」`, 'sse');
      pushNotice(
        movedCount > 0 && fallbackGroup
          ? `已删除「${target.name}」，${movedCount} 个节点已移入「${fallbackGroup.name}」`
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
      title: '重置全部演示数据？',
      description: '将清空当前自定义分组、节点、上传壁纸与外观配置，并恢复到初始默认状态。',
      confirmText: '确认重置',
      onConfirm: handleResetDemo,
    });
  };

  const handleSetGroupWallpaper = (groupId: string, url: string | undefined) => {
    setGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, wallpaperUrl: url } : g))
    );
    const g = groups.find((x) => x.id === groupId);
    pushSyncEvent(
      url
        ? `已更新「${g?.name ?? '分组'}」专属背景图`
        : `「${g?.name ?? '分组'}」已恢复跟随全局背景`,
      'sse'
    );
    pushNotice(url ? `已更新「${g?.name ?? '当前分组'}」背景图` : '已恢复跟随全局背景');
  };

  // Compress uploaded image smoothly via Canvas to WebP DataURL (just like real PocketBase upload!)
  const handleUploadWallpaper = (file: File, targetGroupId: string | 'global') => {
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = String(reader.result);
      const img = new Image();
      img.onload = () => {
        // Resize max width to 1920px & encode WebP for smooth localStorage & fast rendering
        const maxW = 1920;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        let finalUrl = rawUrl;
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          try {
            finalUrl = canvas.toDataURL('image/webp', 0.84);
          } catch {
            finalUrl = rawUrl;
          }
        }

        const cleanName = file.name.replace(/\.[^.]+$/, '').slice(0, 14) || '自定义壁纸';
        const galleryItem: WallpaperGalleryItem = {
          id: `wp-${Date.now()}`,
          name: cleanName,
          url: finalUrl,
        };
        setWallpaperGallery((prev) => [galleryItem, ...prev]);

        if (targetGroupId === 'global') {
          setAppearance((prev) => ({
            ...prev,
            wallpaperPreset: 'custom',
            customWallpaperUrl: finalUrl,
          }));
          pushSyncEvent(`已上传壁纸「${cleanName}」并设为全局默认（WebP 压缩）`, 'sse');
          pushNotice(`已上传并设为全局背景：${cleanName}`);
        } else {
          handleSetGroupWallpaper(targetGroupId, finalUrl);
        }
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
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
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (Array.isArray(parsed.groups)) setGroups(parsed.groups);
        if (Array.isArray(parsed.bookmarks)) setBookmarks(parsed.bookmarks);
        if (Array.isArray(parsed.engines)) setEngines(parsed.engines);
        if (parsed.appearance)
          setAppearance({ ...DEFAULT_APPEARANCE, ...parsed.appearance });
        pushSyncEvent(`已从 ${file.name} 恢复全量备份`, 'local', true);
      } catch {
        pushNotice('JSON 文件格式无效');
      }
    };
    reader.readAsText(file);
  };

  const handleResetDemo = () => {
    localStorage.removeItem('ktab_demo_groups_v12');
    localStorage.removeItem('ktab_demo_bookmarks_v13');
    localStorage.removeItem('ktab_demo_appearance_v17');
    localStorage.removeItem('ktab_demo_wallpapers_v12');
    localStorage.removeItem('ktab_demo_engines_v7');
    localStorage.removeItem('ktab_demo_session_v7');
    localStorage.removeItem('ktab_demo_security_v8');
    setGroups(INITIAL_GROUPS);
    setBookmarks(INITIAL_BOOKMARKS);
    setAppearance(DEFAULT_APPEARANCE);
    setWallpaperGallery(INITIAL_WALLPAPER_GALLERY);
    setEngines(INITIAL_SEARCH_ENGINES);
    setUserSession(DEFAULT_USER_SESSION);
    setSecurity(DEFAULT_SECURITY);
    setActiveGroupId('workspace');
    pushSyncEvent('已重置全部演示数据', 'local', true);
    pushNotice('已恢复默认演示数据');
  };

  const gridClass =
    appearance.gridColumns === 8
      ? 'grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8'
      : appearance.gridColumns === 12
      ? 'grid-cols-4 sm:grid-cols-6 md:grid-cols-9 lg:grid-cols-12'
      : 'grid-cols-3 sm:grid-cols-5 md:grid-cols-8 lg:grid-cols-10';

  const hours = String(clock.getHours()).padStart(2, '0');
  const minutes = String(clock.getMinutes()).padStart(2, '0');
  const seconds = clock.getSeconds();

  // Full-screen Spatial Light-Mode Auth View
  if (viewMode === 'auth') {
    return (
      <div className="min-h-screen relative">
        <DaylightCanvas
          config={appearance}
          activeWallpaperUrl={activeWallpaperUrl}
          radarPulseKey={syncPulseKey}
        />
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
            pushSyncEvent(
              `已通过 ${labelMap[session.authMethod]} 登录 ${session.email}`,
              'sse',
              true
            );
            pushNotice(
              `欢迎回来，${session.displayName}`,
              'info',
              labelMap[session.authMethod]
            );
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
      data-wp-tone={wallpaperTone}
      className="h-screen w-screen overflow-hidden flex flex-col relative"
      onContextMenu={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest('input, textarea, [contenteditable="true"]')) return;
        e.preventDefault();
        setContextMenu({ kind: 'canvas', x: e.clientX, y: e.clientY });
      }}
    >
      {/* Hidden native file picker for instant per-tab wallpaper upload */}
      <input
        ref={quickUploadInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          const targetId = uploadTargetGroupIdRef.current ?? activeGroupId;
          uploadTargetGroupIdRef.current = null;
          if (f) handleUploadWallpaper(f, targetId);
          e.target.value = '';
        }}
      />

      {/* LAYER 0 (z-0): Fixed Full-Viewport GPU-Accelerated Wallpaper Background */}
      <DaylightCanvas
        config={appearance}
        activeWallpaperUrl={activeWallpaperUrl}
        radarPulseKey={syncPulseKey}
        switchDirection={tabSwitchDir}
      />

      {/* LAYER 1 (z-30): Fixed Top Navigation + Fixed Clock & Command Search Stage */}
      <div className="relative z-30 shrink-0">
        <TopDock
          groups={groups}
          activeGroupId={activeGroupId}
          renamingGroupId={renamingGroupId}
          wallpaperTone={wallpaperTone}
          onSelectGroup={handleSelectGroup}
          onAddGroup={handleAddGroup}
          onStartRenameGroup={(id) => setRenamingGroupId(id)}
          onCommitRenameGroup={handleRenameGroup}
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
          syncLogs={syncLogs}
          onTriggerSync={() =>
            pushSyncEvent('手动拉取 PocketBase 增量：全端数据一致', 'sse', true)
          }
          onOpenPopupDemo={() => setPopupDemoOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          userSession={userSession}
          onOpenAuthPage={() => setViewMode('auth')}
          onLogout={requestLogout}
          onRefreshData={() => {
            pushSyncEvent('已刷新同步全端工作台数据', 'sse', true);
            pushNotice('工作台数据已刷新同步');
          }}
          onResetDemo={requestResetDemo}
        />

        <div className="w-full max-w-[850px] mx-auto px-5 pt-4 pb-2 flex flex-col items-center">
          {/* Fixed Clean Centered Hero Clock (adaptive ink for bright/dark wallpapers) */}
          {appearance.showClock && (
            <section className="w-full flex items-center justify-center mb-4 select-none">
              <div className="text-center">
                <div className="inline-flex items-baseline justify-center font-display font-extrabold text-[62px] sm:text-[74px] leading-none tabular-nums">
                  <span className="prism-clock-text tracking-[-0.045em]">{hours}</span>
                  <span
                    className={`text-amber-400 mx-0.5 animate-pulse ${
                      isDarkWp
                        ? 'drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)]'
                        : 'drop-shadow-[0_0_10px_rgba(255,255,255,0.95)]'
                    }`}
                  >
                    :
                  </span>
                  <span className="prism-clock-text tracking-[-0.045em]">{minutes}</span>
                  {appearance.showSeconds && (
                    <span
                      className={`ml-2.5 font-mono-tech text-[15px] font-bold tracking-[0.06em] tabular-nums self-end mb-2 transition-colors ${
                        isDarkWp
                          ? 'text-white/95 drop-shadow-[0_1px_8px_rgba(0,0,0,0.7)]'
                          : 'text-slate-900/90 drop-shadow-[0_0_8px_rgba(255,255,255,0.95)]'
                      }`}
                    >
                      {String(seconds).padStart(2, '0')}
                    </span>
                  )}
                </div>
                {appearance.showSeconds && (
                  <div
                    className={`w-36 h-[2.5px] mx-auto mt-2 rounded-full overflow-hidden ${
                      isDarkWp ? 'bg-white/20' : 'bg-slate-900/12'
                    }`}
                  >
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-400 via-orange-500 to-amber-500 transition-all duration-700"
                      style={{ width: `${Math.max(4, (seconds / 59) * 100)}%` }}
                    />
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Fixed Command Search Bar (engine switcher unfolds into dedicated 52px corridor above Row 1!) */}
          <section className={`w-full ${appearance.showClock ? 'mb-0' : 'mt-5 mb-1'}`}>
            <PrismSearchBar
              bookmarks={bookmarks}
              engines={engines}
              defaultEngineId={appearance.defaultEngineId}
              autoFocus={appearance.autoFocusSearch}
              onLaunchUrl={handleLaunchUrl}
            />
          </section>
        </div>
      </div>

      {/* LAYER 2 (z-10): Dedicated Independently Scrollable Wide Rectangular Matrix with Optical Edge Feathering */}
      <main className="ktab-scroll ktab-scroll-mask relative z-10 flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
        <div className="w-full max-w-[1280px] mx-auto px-6 pt-11 pb-24">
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
              <div className={`grid gap-x-5 gap-y-4 ${gridClass}`}>
                {visibleBookmarks.map((item, idx) => (
                  <ShortcutCard
                    key={item.id}
                    item={item}
                    index={idx}
                    compact={appearance.compactCard}
                    vividHover={appearance.hoverIntensity === 'vivid'}
                    wallpaperTone={wallpaperTone}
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

                {/* Compact V1 Ghost Add Tile (adaptive for dark/light wallpaper) */}
                <button
                  type="button"
                  onClick={() => {
                    setEditingItem(null);
                    setModalOpen(true);
                  }}
                  className={`rounded-[18px] border border-dashed backdrop-blur-xs flex flex-col items-center justify-center gap-1 transition-all duration-300 cursor-pointer group hover:-translate-y-1.5 ${
                    isDarkWp
                      ? 'border-white/35 bg-slate-950/44 hover:bg-slate-900/60 hover:border-amber-400/75 text-white drop-shadow-[0_1px_5px_rgba(0,0,0,0.75)]'
                      : 'border-slate-900/18 bg-white/15 hover:bg-white/45 hover:border-amber-500/60 text-slate-800 hover:text-slate-950'
                  } ${appearance.compactCard ? 'h-[88px]' : 'h-[96px]'}`}
                >
                  <div
                    className={`w-7 h-7 rounded-xl group-hover:scale-115 shadow-xs flex items-center justify-center transition-transform ${
                      isDarkWp ? 'bg-white/18' : 'bg-white/75'
                    }`}
                  >
                    <Plus className={`w-3.5 h-3.5 ${isDarkWp ? 'text-amber-300' : 'text-amber-600'}`} />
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
      </main>

      {/* LAYER 3 (z-30): Fixed Bottom-Left Holiday Calendar Widget */}
      {appearance.showCalendar && <CalendarWidget wallpaperTone={wallpaperTone} />}

      {/* Non-blocking Quick Feedback Pill */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[460px] glass-popover rounded-full px-4 py-2 animate-card-enter flex items-center gap-2.5 pointer-events-none">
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
        onDeleteItem={(id) => requestDeleteBookmark(id, false)}
        onRenameGroup={(groupId) => setRenamingGroupId(groupId)}
        onChangeGroupAccent={handleChangeGroupAccent}
        onUploadGroupWallpaper={(groupId) => {
          uploadTargetGroupIdRef.current = groupId;
          quickUploadInputRef.current?.click();
        }}
        onResetGroupWallpaper={(groupId) => handleSetGroupWallpaper(groupId, undefined)}
        onMoveGroup={handleMoveGroup}
        onDeleteGroup={requestDeleteGroup}
        onAddNewNode={() => {
          setEditingItem(null);
          setModalOpen(true);
        }}
        onUploadCurrentTabWallpaper={() => {
          uploadTargetGroupIdRef.current = activeGroupId;
          quickUploadInputRef.current?.click();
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
        onDelete={(id) => requestDeleteBookmark(id, true)}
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
        onChangeConfig={setAppearance}
        onSetGroupWallpaper={handleSetGroupWallpaper}
        onUploadWallpaper={handleUploadWallpaper}
        onDeleteGalleryWallpaper={(id) =>
          setWallpaperGallery((prev) => prev.filter((w) => w.id !== id))
        }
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
        onRequestConfirm={(dialog) => setConfirmDialog(dialog)}
        onClose={() => setSettingsOpen(false)}
      />

      <MockPopupModal
        open={popupDemoOpen}
        groups={groups}
        onClose={() => setPopupDemoOpen(false)}
        onCaptureBookmark={(item) => {
          handleSaveBookmark(item);
          pushSyncEvent(
            `扩展 Popup 一键抓取「${item.title}」并推送 SSE`,
            'extension',
            true
          );
        }}
      />

      {/* Global Secondary Confirmation Dialog (z-[150], above all modals & menus) */}
      <ConfirmDialog
        dialog={confirmDialog}
        onCancel={() => setConfirmDialog(null)}
      />
    </div>
  );
}

export default App;
