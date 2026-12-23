import type {
  AppearanceConfig,
  BookmarkItem,
  CustomSearchEngine,
  GroupItem,
  LocalOutboxItem,
  SecuritySettings,
  UserSession,
  WallpaperGalleryItem,
} from '../types';

const DB_NAME = 'ktab_local_v1';
const DB_VERSION = 1;
const FAST_SNAPSHOT_KEY = 'ktab_fast_snapshot_v1';

const STORES = {
  groups: 'groups',
  bookmarks: 'bookmarks',
  wallpapers: 'wallpapers',
  settings: 'settings',
  outbox: 'outbox',
  meta: 'meta',
} as const;

export interface LocalWorkspaceSnapshot {
  groups: GroupItem[];
  bookmarks: BookmarkItem[];
  wallpapers: WallpaperGalleryItem[];
  appearance: AppearanceConfig;
  engines: CustomSearchEngine[];
  userSession: UserSession | null;
  security: SecuritySettings;
  activeGroupId: string;
  settingsUpdatedAtMs?: number;
}

interface SettingsDoc {
  key: string;
  value: unknown;
  updatedAtMs: number;
}

interface MetaDoc {
  key: string;
  value: unknown;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.groups)) {
        db.createObjectStore(STORES.groups, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.bookmarks)) {
        db.createObjectStore(STORES.bookmarks, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.wallpapers)) {
        db.createObjectStore(STORES.wallpapers, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.settings)) {
        db.createObjectStore(STORES.settings, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORES.outbox)) {
        db.createObjectStore(STORES.outbox, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.meta)) {
        db.createObjectStore(STORES.meta, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('Failed to open IndexedDB'));
    };
  });
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
}

/**
 * Strips huge base64 dataURLs only from the lightweight synchronous localStorage fast-paint cache
 * (full WebP dataURLs/blobs are ALWAYS preserved in IndexedDB!).
 */
function trimForFastSnapshot(snapshot: LocalWorkspaceSnapshot): LocalWorkspaceSnapshot {
  const MAX_INLINE_LEN = 180_000;
  const safeStr = (val: string | undefined | null): string | undefined => {
    if (!val) return undefined;
    if (val.startsWith('blob:')) return undefined;
    if (val.startsWith('data:') && val.length > MAX_INLINE_LEN) return undefined;
    return val;
  };

  return {
    ...snapshot,
    groups: snapshot.groups.map((g) => ({
      ...g,
      wallpaperUrl: safeStr(g.wallpaperUrl),
    })),
    bookmarks: snapshot.bookmarks.map((b) => ({
      ...b,
      iconValue:
        b.iconType === 'uploaded' && b.iconValue.length > MAX_INLINE_LEN
          ? b.title.slice(0, 2)
          : b.iconValue,
      iconType:
        b.iconType === 'uploaded' && b.iconValue.length > MAX_INLINE_LEN
          ? 'letter'
          : b.iconType,
    })),
    wallpapers: snapshot.wallpapers
      .filter((w) => !w.url.startsWith('blob:'))
      .map((w) => ({
        ...w,
        url: safeStr(w.url) ?? '/wallpapers/sunset-clouds.jpg',
      })),
    appearance: {
      ...snapshot.appearance,
      customWallpaperUrl:
        safeStr(snapshot.appearance.customWallpaperUrl) ??
        (snapshot.appearance.customWallpaperUrl?.startsWith('data:')
          ? null
          : snapshot.appearance.customWallpaperUrl),
    },
  };
}

/**
 * 0ms Synchronous Fast Snapshot for instant first-frame React paint before IndexedDB resolves.
 */
export function readFastSnapshot(): Partial<LocalWorkspaceSnapshot> | null {
  try {
    const raw = localStorage.getItem(FAST_SNAPSHOT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<LocalWorkspaceSnapshot>;
  } catch {
    return null;
  }
}

export function writeFastSnapshot(snapshot: LocalWorkspaceSnapshot): void {
  try {
    const trimmed = trimForFastSnapshot(snapshot);
    localStorage.setItem(FAST_SNAPSHOT_KEY, JSON.stringify(trimmed));
  } catch {
    // localStorage quota exceeded; IndexedDB still holds full data
  }
}

async function replaceStoreItems<T>(storeName: string, items: T[]): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  store.clear();
  for (const item of items) {
    store.put(item);
  }
  await txDone(tx);
}

async function readAllFromStore<T>(storeName: string): Promise<T[]> {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readonly');
  const store = tx.objectStore(storeName);
  return reqToPromise(store.getAll() as IDBRequest<T[]>);
}

/**
 * Persists full Local-First state (including full WebP wallpaper & icon DataURLs) into IndexedDB
 * and updates the 0ms fast-paint snapshot.
 */
export async function saveWorkspaceToDb(snapshot: LocalWorkspaceSnapshot): Promise<void> {
  writeFastSnapshot(snapshot);

  try {
    const db = await openDb();
    const now = Date.now();
    const tx = db.transaction(
      [STORES.groups, STORES.bookmarks, STORES.wallpapers, STORES.settings],
      'readwrite'
    );

    const groupStore = tx.objectStore(STORES.groups);
    groupStore.clear();
    snapshot.groups.forEach((g, idx) => {
      groupStore.put({ ...g, sortOrder: g.sortOrder ?? (idx + 1) * 1000 });
    });

    const bmStore = tx.objectStore(STORES.bookmarks);
    bmStore.clear();
    snapshot.bookmarks.forEach((b, idx) => {
      bmStore.put({ ...b, sortOrder: b.sortOrder ?? (idx + 1) * 1000 });
    });

    const wpStore = tx.objectStore(STORES.wallpapers);
    wpStore.clear();
    snapshot.wallpapers.forEach((w) => {
      wpStore.put(w);
    });

    const settingsStore = tx.objectStore(STORES.settings);
    const entries: SettingsDoc[] = [
      { key: 'appearance', value: snapshot.appearance, updatedAtMs: snapshot.settingsUpdatedAtMs ?? now },
      { key: 'engines', value: snapshot.engines, updatedAtMs: snapshot.settingsUpdatedAtMs ?? now },
      { key: 'userSession', value: snapshot.userSession, updatedAtMs: now },
      { key: 'security', value: snapshot.security, updatedAtMs: now },
      { key: 'activeGroupId', value: snapshot.activeGroupId, updatedAtMs: now },
    ];
    for (const doc of entries) {
      settingsStore.put(doc);
    }

    await txDone(tx);
  } catch {
    // Graceful fallback if IndexedDB is blocked in private mode
  }
}

/**
 * Full async hydration from IndexedDB (restores high-res WebP wallpapers, icons, and tombstones).
 */
export async function hydrateWorkspaceFromDb(): Promise<Partial<LocalWorkspaceSnapshot> | null> {
  try {
    const [groups, bookmarks, wallpapers, settingsDocs] = await Promise.all([
      readAllFromStore<GroupItem>(STORES.groups),
      readAllFromStore<BookmarkItem>(STORES.bookmarks),
      readAllFromStore<WallpaperGalleryItem>(STORES.wallpapers),
      readAllFromStore<SettingsDoc>(STORES.settings),
    ]);

    if (
      groups.length === 0 &&
      bookmarks.length === 0 &&
      wallpapers.length === 0 &&
      settingsDocs.length === 0
    ) {
      return null;
    }

    const settingsMap = new Map<string, SettingsDoc>();
    for (const doc of settingsDocs) {
      settingsMap.set(doc.key, doc);
    }

    const sortedGroups = [...groups].sort(
      (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
    );
    const sortedBookmarks = [...bookmarks].sort(
      (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
    );

    const appearanceDoc = settingsMap.get('appearance');
    const enginesDoc = settingsMap.get('engines');
    const sessionDoc = settingsMap.get('userSession');
    const securityDoc = settingsMap.get('security');
    const activeGroupDoc = settingsMap.get('activeGroupId');

    return {
      groups: sortedGroups.length > 0 ? sortedGroups : undefined,
      bookmarks: sortedBookmarks.length > 0 ? sortedBookmarks : undefined,
      wallpapers: wallpapers.length > 0 ? wallpapers : undefined,
      appearance: appearanceDoc?.value as AppearanceConfig | undefined,
      engines: enginesDoc?.value as CustomSearchEngine[] | undefined,
      userSession: sessionDoc ? (sessionDoc.value as UserSession | null) : undefined,
      security: securityDoc?.value as SecuritySettings | undefined,
      activeGroupId: activeGroupDoc?.value as string | undefined,
      settingsUpdatedAtMs: appearanceDoc?.updatedAtMs,
    };
  } catch {
    return null;
  }
}

export async function getMeta<T>(key: string): Promise<T | null> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORES.meta, 'readonly');
    const res = await reqToPromise(tx.objectStore(STORES.meta).get(key) as IDBRequest<MetaDoc | undefined>);
    return res ? (res.value as T) : null;
  } catch {
    return null;
  }
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORES.meta, 'readwrite');
    tx.objectStore(STORES.meta).put({ key, value } satisfies MetaDoc);
    await txDone(tx);
  } catch {
    // ignore
  }
}

export async function enqueueOutbox(item: Omit<LocalOutboxItem, 'id' | 'retries'>): Promise<LocalOutboxItem> {
  const full: LocalOutboxItem = {
    ...item,
    // Coalesce pending mutations for the same collection + recordId so rapid edits send once
    id: `${item.collection}:${item.recordId}`,
    retries: 0,
  };
  try {
    const db = await openDb();
    const tx = db.transaction(STORES.outbox, 'readwrite');
    tx.objectStore(STORES.outbox).put(full);
    await txDone(tx);
  } catch {
    // ignore
  }
  return full;
}

export async function getOutboxItems(): Promise<LocalOutboxItem[]> {
  try {
    const items = await readAllFromStore<LocalOutboxItem>(STORES.outbox);
    return items.sort((a, b) => a.updatedAtMs - b.updatedAtMs);
  } catch {
    return [];
  }
}

export async function removeOutboxItems(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    const db = await openDb();
    const tx = db.transaction(STORES.outbox, 'readwrite');
    const store = tx.objectStore(STORES.outbox);
    for (const id of ids) {
      store.delete(id);
    }
    await txDone(tx);
  } catch {
    // ignore
  }
}

export async function clearAllLocalData(): Promise<void> {
  try {
    localStorage.removeItem(FAST_SNAPSHOT_KEY);
    await Promise.all([
      replaceStoreItems(STORES.groups, []),
      replaceStoreItems(STORES.bookmarks, []),
      replaceStoreItems(STORES.wallpapers, []),
      replaceStoreItems(STORES.settings, []),
      replaceStoreItems(STORES.outbox, []),
      replaceStoreItems(STORES.meta, []),
    ]);
  } catch {
    // ignore
  }
}
