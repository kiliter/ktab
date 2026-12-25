import type {
  AppearanceConfig,
  BookmarkItem,
  CustomSearchEngine,
  GroupItem,
  LocalOutboxItem,
  OutboxCollection,
  SecuritySettings,
  UserSession,
  WallpaperGalleryItem,
} from '../types';

const DB_NAME = 'ktab_local_v1';
const DB_VERSION = 1;
const FAST_SNAPSHOT_KEY = 'ktab_fast_snapshot_v1';
const RESTORED_BACKUP_NOTICE_KEY = 'ktab_restored_backup_file_v1';
export const SYNC_BROADCAST_CHANNEL_NAME = 'ktab-sync';

let persistenceFrozen = false;

/**
 * 冻结当前页面生命周期内的所有本地快照与 IndexedDB/Outbox 写入，
 * 防止服务端数据库回滚重载瞬间 pagehide 或 500ms 防抖将内存中旧数据反向写回本地库。
 */
export function freezeLocalPersistence(): void {
  persistenceFrozen = true;
}

export function markRestoredBackupNotice(fileName: string): void {
  if (typeof sessionStorage === 'undefined' || !fileName) return;
  try {
    sessionStorage.setItem(RESTORED_BACKUP_NOTICE_KEY, fileName);
  } catch {
    // ignore storage restrictions
  }
}

export function consumeRestoredBackupNotice(): string | null {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    const val = sessionStorage.getItem(RESTORED_BACKUP_NOTICE_KEY);
    if (val) sessionStorage.removeItem(RESTORED_BACKUP_NOTICE_KEY);
    return val;
  } catch {
    return null;
  }
}

export function broadcastDatabaseRestoredReload(): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const ch = new BroadcastChannel(SYNC_BROADCAST_CHANNEL_NAME);
    ch.postMessage({ type: 'DB_RESTORED_RELOAD' });
    ch.close();
  } catch {
    // ignore
  }
}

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

export interface DirtyStoreFlags {
  groups?: boolean;
  bookmarks?: boolean;
  wallpapers?: boolean;
  settings?: boolean;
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
    groups: snapshot.groups.map((g) => {
      const nextUrl = safeStr(g.wallpaperUrl);
      return nextUrl === g.wallpaperUrl ? g : { ...g, wallpaperUrl: nextUrl };
    }),
    bookmarks: snapshot.bookmarks.map((b) => {
      if (b.iconType === 'uploaded' && b.iconValue.length > MAX_INLINE_LEN) {
        return {
          ...b,
          iconValue: b.title.slice(0, 2),
          iconType: 'letter',
        };
      }
      return b;
    }),
    wallpapers: snapshot.wallpapers
      .filter((w) => !w.url.startsWith('blob:'))
      .map((w) => {
        const nextUrl = safeStr(w.url) ?? '/wallpapers/sunset-clouds.jpg';
        return nextUrl === w.url ? w : { ...w, url: nextUrl };
      }),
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
  if (persistenceFrozen) return;
  try {
    const trimmed = trimForFastSnapshot(snapshot);
    localStorage.setItem(FAST_SNAPSHOT_KEY, JSON.stringify(trimmed));
  } catch {
    // localStorage quota exceeded; IndexedDB still holds full data
  }
}

async function readAllFromStore<T>(storeName: string): Promise<T[]> {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readonly');
  const store = tx.objectStore(storeName);
  return reqToPromise(store.getAll() as IDBRequest<T[]>);
}

/**
 * Persists Local-First state into IndexedDB with differential store writes:
 * only object stores marked dirty (or all stores when `dirty` is omitted) are rewritten,
 * avoiding multi-MB wallpaper/bookmark store rewrites on lightweight tab switches.
 */
export async function saveWorkspaceToDb(
  snapshot: LocalWorkspaceSnapshot,
  dirty?: DirtyStoreFlags
): Promise<void> {
  if (persistenceFrozen) return;
  writeFastSnapshot(snapshot);

  const writeGroups = dirty ? Boolean(dirty.groups) : true;
  const writeBookmarks = dirty ? Boolean(dirty.bookmarks) : true;
  const writeWallpapers = dirty ? Boolean(dirty.wallpapers) : true;
  const writeSettings = dirty ? Boolean(dirty.settings) : true;

  const targetStores: string[] = [];
  if (writeGroups) targetStores.push(STORES.groups);
  if (writeBookmarks) targetStores.push(STORES.bookmarks);
  if (writeWallpapers) targetStores.push(STORES.wallpapers);
  if (writeSettings) targetStores.push(STORES.settings);
  if (targetStores.length === 0) return;

  try {
    const db = await openDb();
    const now = Date.now();
    const tx = db.transaction(targetStores, 'readwrite');

    if (writeGroups) {
      const groupStore = tx.objectStore(STORES.groups);
      groupStore.clear();
      snapshot.groups.forEach((g, idx) => {
        groupStore.put(
          g.sortOrder !== undefined ? g : { ...g, sortOrder: (idx + 1) * 1000 }
        );
      });
    }

    if (writeBookmarks) {
      const bmStore = tx.objectStore(STORES.bookmarks);
      bmStore.clear();
      snapshot.bookmarks.forEach((b, idx) => {
        bmStore.put(
          b.sortOrder !== undefined ? b : { ...b, sortOrder: (idx + 1) * 1000 }
        );
      });
    }

    if (writeWallpapers) {
      const wpStore = tx.objectStore(STORES.wallpapers);
      wpStore.clear();
      for (const w of snapshot.wallpapers) {
        wpStore.put(w);
      }
    }

    if (writeSettings) {
      const settingsStore = tx.objectStore(STORES.settings);
      const settingsTs = snapshot.settingsUpdatedAtMs ?? now;
      const entries: SettingsDoc[] = [
        { key: 'appearance', value: snapshot.appearance, updatedAtMs: settingsTs },
        { key: 'engines', value: snapshot.engines, updatedAtMs: settingsTs },
        { key: 'userSession', value: snapshot.userSession, updatedAtMs: now },
        { key: 'security', value: snapshot.security, updatedAtMs: now },
        { key: 'activeGroupId', value: snapshot.activeGroupId, updatedAtMs: now },
      ];
      for (const doc of entries) {
        settingsStore.put(doc);
      }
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
    const db = await openDb();
    const tx = db.transaction(
      [STORES.groups, STORES.bookmarks, STORES.wallpapers, STORES.settings],
      'readonly'
    );
    const [groups, bookmarks, wallpapers, settingsDocs] = await Promise.all([
      reqToPromise(tx.objectStore(STORES.groups).getAll() as IDBRequest<GroupItem[]>),
      reqToPromise(tx.objectStore(STORES.bookmarks).getAll() as IDBRequest<BookmarkItem[]>),
      reqToPromise(
        tx.objectStore(STORES.wallpapers).getAll() as IDBRequest<WallpaperGalleryItem[]>
      ),
      reqToPromise(tx.objectStore(STORES.settings).getAll() as IDBRequest<SettingsDoc[]>),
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

    const sortedGroups = [...groups].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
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
    const res = await reqToPromise(
      tx.objectStore(STORES.meta).get(key) as IDBRequest<MetaDoc | undefined>
    );
    return res ? (res.value as T) : null;
  } catch {
    return null;
  }
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  if (persistenceFrozen) return;
  try {
    const db = await openDb();
    const tx = db.transaction(STORES.meta, 'readwrite');
    tx.objectStore(STORES.meta).put({ key, value } satisfies MetaDoc);
    await txDone(tx);
  } catch {
    // ignore
  }
}

export async function enqueueOutbox<C extends OutboxCollection>(
  item: Omit<LocalOutboxItem<C>, 'id' | 'retries'>
): Promise<LocalOutboxItem<C>> {
  const full: LocalOutboxItem<C> = {
    ...item,
    // Coalesce pending mutations for the same collection + recordId so rapid edits send once
    id: `${item.collection}:${item.recordId}`,
    retries: 0,
  };
  if (persistenceFrozen) return full;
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
  await clearWorkspaceCacheKeepSession(null);
}

/**
 * 清空本地工作台缓存、壁纸、设置、同步游标与 Outbox（可选仅保留当前登录会话），
 * 用于重置本地数据或服务端 SQLite 备份恢复后强制以服务端数据库为准，防止旧本地缓存或 Outbox 反向覆盖。
 */
export async function clearWorkspaceCacheKeepSession(
  session: UserSession | null
): Promise<void> {
  try {
    localStorage.removeItem(FAST_SNAPSHOT_KEY);
    const db = await openDb();
    const allStoreNames = [
      STORES.groups,
      STORES.bookmarks,
      STORES.wallpapers,
      STORES.settings,
      STORES.outbox,
      STORES.meta,
    ];
    const tx = db.transaction(allStoreNames, 'readwrite');
    for (const name of allStoreNames) {
      tx.objectStore(name).clear();
    }
    if (session) {
      tx.objectStore(STORES.settings).put({
        key: 'userSession',
        value: session,
        updatedAtMs: 0,
      } satisfies SettingsDoc);
    }
    await txDone(tx);
  } catch {
    // ignore
  }
}
