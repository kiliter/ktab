import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_APPEARANCE,
  EMPTY_SECURITY,
  INITIAL_SEARCH_ENGINES,
  INITIAL_WALLPAPER_GALLERY,
  createDefaultGroup,
} from '../data/seedData';
import {
  clearAllLocalData,
  hydrateWorkspaceFromDb,
  readFastSnapshot,
  saveWorkspaceToDb,
  type DirtyStoreFlags,
  type LocalWorkspaceSnapshot,
} from '../db/localDb';
import type {
  AppearanceConfig,
  BookmarkItem,
  CustomSearchEngine,
  GroupItem,
  SecuritySettings,
  UserSession,
  WallpaperGalleryItem,
} from '../types';

export function withInitialOrders<T extends { sortOrder?: number }>(list: T[]): T[] {
  return list.map((item, idx) =>
    item.sortOrder !== undefined ? item : { ...item, sortOrder: (idx + 1) * 1000 }
  );
}

/**
 * Detects legacy hardcoded mock snapshots left over from pre-v1.2 demo builds.
 */
function isLegacyMockSnapshot(snap: Partial<LocalWorkspaceSnapshot> | null): boolean {
  if (!snap) return false;
  const isFakeSession =
    Boolean(snap.userSession) &&
    !snap.userSession?.token &&
    snap.userSession?.email === 'kevin@ktab.dev';
  const hasFakeSeedBookmarks =
    Array.isArray(snap.bookmarks) &&
    snap.bookmarks.some((b) => /^ktabbm0000000(0[1-9]|[1-4][0-9])$/.test(b.id));
  const hasFakePasskeys =
    Array.isArray(snap.security?.passkeys) &&
    snap.security.passkeys.some((p) => p.id === 'pk-bitwarden' || p.id === 'pk-mac');
  return isFakeSession || hasFakeSeedBookmarks || hasFakePasskeys;
}

export function useWorkspacePersistence(onHydrated?: () => void) {
  const rawFastSnap = useMemo(() => readFastSnapshot(), []);
  const fastSnap = useMemo(
    () => (isLegacyMockSnapshot(rawFastSnap) ? null : rawFastSnap),
    [rawFastSnap]
  );

  const [groups, setGroups] = useState<GroupItem[]>(() =>
    withInitialOrders(
      fastSnap?.groups && fastSnap.groups.length > 0 ? fastSnap.groups : [createDefaultGroup()]
    )
  );
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() =>
    withInitialOrders(fastSnap?.bookmarks ?? [])
  );
  const [appearance, setAppearance] = useState<AppearanceConfig>(() => ({
    ...DEFAULT_APPEARANCE,
    ...(fastSnap?.appearance ?? {}),
  }));
  const [wallpaperGallery, setWallpaperGallery] = useState<WallpaperGalleryItem[]>(() =>
    fastSnap?.wallpapers && fastSnap.wallpapers.length > 0
      ? fastSnap.wallpapers
      : INITIAL_WALLPAPER_GALLERY
  );
  const [engines, setEngines] = useState<CustomSearchEngine[]>(() =>
    fastSnap?.engines && fastSnap.engines.length > 0
      ? fastSnap.engines
      : INITIAL_SEARCH_ENGINES
  );
  const [userSession, setUserSession] = useState<UserSession | null>(() =>
    fastSnap?.userSession?.token ? fastSnap.userSession : null
  );
  const [security, setSecurity] = useState<SecuritySettings>(
    () => fastSnap?.security ?? EMPTY_SECURITY
  );
  const [settingsUpdatedAtMs, setSettingsUpdatedAtMs] = useState<number>(
    () => fastSnap?.settingsUpdatedAtMs ?? 0
  );
  const [activeGroupId, setActiveGroupId] = useState<string>(
    () => fastSnap?.activeGroupId || groups[0]?.id || ''
  );
  const [dbHydrated, setDbHydrated] = useState(false);

  const persistTimerRef = useRef<number | null>(null);
  const lastSavedSnapRef = useRef<LocalWorkspaceSnapshot | null>(null);
  const onHydratedRef = useRef(onHydrated);
  onHydratedRef.current = onHydrated;

  const latestSnapshotRef = useRef<LocalWorkspaceSnapshot>({
    groups,
    bookmarks,
    wallpapers: wallpaperGallery,
    appearance,
    engines,
    userSession,
    security,
    activeGroupId,
    settingsUpdatedAtMs,
  });
  latestSnapshotRef.current = {
    groups,
    bookmarks,
    wallpapers: wallpaperGallery,
    appearance,
    engines,
    userSession,
    security,
    activeGroupId,
    settingsUpdatedAtMs,
  };

  const commitDiffPersistence = useCallback(() => {
    const current = latestSnapshotRef.current;
    const prev = lastSavedSnapRef.current;
    lastSavedSnapRef.current = current;

    if (!prev) {
      void saveWorkspaceToDb(current);
      return;
    }

    const dirty: DirtyStoreFlags = {
      groups: prev.groups !== current.groups,
      bookmarks: prev.bookmarks !== current.bookmarks,
      wallpapers: prev.wallpapers !== current.wallpapers,
      settings:
        prev.appearance !== current.appearance ||
        prev.engines !== current.engines ||
        prev.userSession !== current.userSession ||
        prev.security !== current.security ||
        prev.activeGroupId !== current.activeGroupId ||
        prev.settingsUpdatedAtMs !== current.settingsUpdatedAtMs,
    };

    if (!dirty.groups && !dirty.bookmarks && !dirty.wallpapers && !dirty.settings) {
      return;
    }
    void saveWorkspaceToDb(current, dirty);
  }, []);

  // Async full hydration from IndexedDB (purging legacy pre-v1.2 mock snapshots automatically)
  useEffect(() => {
    let cancelled = false;
    void hydrateWorkspaceFromDb()
      .then(async (dbSnap) => {
        if (cancelled) return;
        if (isLegacyMockSnapshot(dbSnap)) {
          await clearAllLocalData();
          return;
        }
        if (dbSnap) {
          if (dbSnap.groups && dbSnap.groups.length > 0) setGroups(dbSnap.groups);
          if (dbSnap.bookmarks) setBookmarks(dbSnap.bookmarks);
          if (dbSnap.wallpapers && dbSnap.wallpapers.length > 0) {
            setWallpaperGallery(dbSnap.wallpapers);
          }
          if (dbSnap.appearance) {
            setAppearance((prev) => ({ ...prev, ...dbSnap.appearance }));
          }
          if (dbSnap.engines && dbSnap.engines.length > 0) {
            setEngines(dbSnap.engines);
          }
          if (dbSnap.userSession?.token) {
            setUserSession(dbSnap.userSession);
          } else {
            setUserSession(null);
          }
          if (dbSnap.security) setSecurity(dbSnap.security);
          if (dbSnap.activeGroupId) setActiveGroupId(dbSnap.activeGroupId);
          if (dbSnap.settingsUpdatedAtMs) setSettingsUpdatedAtMs(dbSnap.settingsUpdatedAtMs);
          onHydratedRef.current?.();
        }
      })
      .finally(() => {
        if (!cancelled) {
          setDbHydrated(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced (500ms) differential persistence to IndexedDB + fast snapshot AFTER hydration completes
  useEffect(() => {
    if (!dbHydrated) return;
    if (persistTimerRef.current) window.clearTimeout(persistTimerRef.current);
    persistTimerRef.current = window.setTimeout(() => {
      persistTimerRef.current = null;
      commitDiffPersistence();
    }, 500);
    return () => {
      if (persistTimerRef.current) {
        window.clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
    };
  }, [
    dbHydrated,
    groups,
    bookmarks,
    wallpaperGallery,
    appearance,
    engines,
    userSession,
    security,
    activeGroupId,
    settingsUpdatedAtMs,
    commitDiffPersistence,
  ]);

  // Flush pending debounced write on pagehide
  useEffect(() => {
    const flushPending = () => {
      if (dbHydrated && persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
        commitDiffPersistence();
      }
    };
    window.addEventListener('pagehide', flushPending);
    return () => window.removeEventListener('pagehide', flushPending);
  }, [dbHydrated, commitDiffPersistence]);

  // Keep activeGroupId valid whenever groups change
  useEffect(() => {
    if (groups.length > 0 && !groups.some((g) => g.id === activeGroupId)) {
      setActiveGroupId(groups[0].id);
    }
  }, [groups, activeGroupId]);

  const resetAllWorkspaceData = useCallback(async () => {
    await clearAllLocalData();
    lastSavedSnapRef.current = null;
    const freshGroup = createDefaultGroup();
    setGroups([freshGroup]);
    setBookmarks([]);
    setAppearance(DEFAULT_APPEARANCE);
    setWallpaperGallery(INITIAL_WALLPAPER_GALLERY);
    setEngines(INITIAL_SEARCH_ENGINES);
    setUserSession(null);
    setSecurity(EMPTY_SECURITY);
    setActiveGroupId(freshGroup.id);
    setSettingsUpdatedAtMs(0);
  }, []);

  return {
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
    settingsUpdatedAtMs,
    setSettingsUpdatedAtMs,
    activeGroupId,
    setActiveGroupId,
    dbHydrated,
    latestSnapshotRef,
    resetAllWorkspaceData,
  };
}
