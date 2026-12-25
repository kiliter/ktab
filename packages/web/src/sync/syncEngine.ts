import type PocketBase from 'pocketbase';
import type { RecordModel } from 'pocketbase';
import {
  PB_COLLECTIONS,
  PB_FIELD_LIMITS,
  clampText,
  compactTombstones,
  dataUrlToBlob,
  deriveDeterministicBadge,
  filterActiveRecords,
  isValidPbId,
  mergeAppearanceOnConflict,
  mergeRecordsLWW,
  mimeToIconFilename,
  sanitizeAppearanceReferences,
  type AppearanceConfig,
  type BookmarkRecord,
  type CustomSearchEngine,
  type GroupRecord,
  type ProjectEnvItem,
  type WallpaperRecord,
} from '@ktab/shared';
import { createAuthedPbClient, getPbErrorStatus } from '../api/ktabHttpClient';
import { INITIAL_WALLPAPER_GALLERY } from '../data/seedData';
import {
  SYNC_BROADCAST_CHANNEL_NAME,
  enqueueOutbox,
  freezeLocalPersistence,
  getMeta,
  getOutboxItems,
  removeOutboxItems,
  setMeta,
} from '../db/localDb';
import type {
  BookmarkItem,
  GroupItem,
  LocalOutboxItem,
  OutboxCollection,
  OutboxOp,
  OutboxPayloadMap,
  SyncConnectionState,
  SyncLogEntry,
  UserSession,
  WallpaperGalleryItem,
} from '../types';

const LAST_SYNC_META_KEY = 'lastSyncAtMs';
const USER_SETTINGS_ID_META_KEY = 'userSettingsRecordId';

export interface RemoteMergedState {
  groups?: GroupItem[];
  bookmarks?: BookmarkItem[];
  wallpapers?: WallpaperGalleryItem[];
  appearance?: AppearanceConfig;
  engines?: CustomSearchEngine[];
  settingsUpdatedAtMs?: number;
}

export interface SyncCallbacks {
  getLocalState: () => {
    groups: GroupItem[];
    bookmarks: BookmarkItem[];
    wallpapers: WallpaperGalleryItem[];
    appearance: AppearanceConfig;
    engines: CustomSearchEngine[];
    settingsUpdatedAtMs: number;
  };
  onRemoteStateMerged: (merged: RemoteMergedState, source: 'pull' | 'sse' | 'broadcast') => void;
  onStatusChange: (state: SyncConnectionState) => void;
  onLog: (message: string, channel: SyncLogEntry['channel'], withPulse?: boolean) => void;
}

function toGroupRecord(g: GroupItem, fallbackOrder: number): GroupRecord {
  return {
    id: g.id,
    name: g.name,
    accent: g.accent,
    wallpaperUrl: g.wallpaperUrl,
    wallpaperFile: g.wallpaperFile,
    sortOrder: g.sortOrder ?? fallbackOrder,
    updatedAtMs: g.updatedAtMs ?? 0,
    deletedAtMs: g.deletedAtMs,
  };
}

function toBookmarkRecord(b: BookmarkItem, fallbackOrder: number): BookmarkRecord {
  return {
    id: b.id,
    groupId: b.groupId,
    title: b.title,
    url: b.url,
    environments: b.environments,
    iconType: b.iconType,
    iconValue: b.iconValue,
    iconFile: b.iconFile,
    accentColor: b.accentColor,
    sourceTag: b.sourceTag,
    subtitle: b.subtitle,
    sortOrder: b.sortOrder ?? fallbackOrder,
    updatedAtMs: b.updatedAtMs ?? 0,
    deletedAtMs: b.deletedAtMs,
  };
}

function toWallpaperRecord(w: WallpaperGalleryItem): WallpaperRecord {
  return {
    id: w.id,
    name: w.name,
    url: w.url,
    imageFile: w.imageFile,
    thumbFile: w.thumbFile,
    dominantTone: w.dominantTone,
    updatedAtMs: w.updatedAtMs ?? 0,
    deletedAtMs: w.deletedAtMs,
  };
}

function mapPbGroup(pb: PocketBase, rec: RecordModel): GroupRecord {
  const wallpaperFile =
    typeof rec.wallpaper_file === 'string' && rec.wallpaper_file ? rec.wallpaper_file : undefined;
  const wallpaperUrl = wallpaperFile
    ? pb.files.getURL(rec, wallpaperFile)
    : typeof rec.wallpaper_url === 'string' && rec.wallpaper_url
    ? rec.wallpaper_url
    : undefined;
  return {
    id: rec.id,
    name: String(rec.name ?? ''),
    accent: String(rec.accent ?? '#2563EB'),
    wallpaperUrl,
    wallpaperFile,
    sortOrder: Number(rec.sort_order ?? 1000),
    updatedAtMs: Number(rec.updated_at_ms ?? Date.now()),
    deletedAtMs: Number(rec.deleted_at_ms ?? 0) > 0 ? Number(rec.deleted_at_ms) : undefined,
  };
}

function mapPbBookmark(pb: PocketBase, rec: RecordModel): BookmarkRecord {
  const iconFile = typeof rec.icon_file === 'string' && rec.icon_file ? rec.icon_file : undefined;
  const iconType =
    (rec.icon_type as BookmarkRecord['iconType']) || (iconFile ? 'uploaded' : 'brand');
  const iconValue = iconFile ? pb.files.getURL(rec, iconFile) : String(rec.icon_value ?? '');
  const envs = Array.isArray(rec.environments)
    ? (rec.environments as ProjectEnvItem[])
    : undefined;

  return {
    id: rec.id,
    groupId: String(rec.group_id ?? ''),
    title: String(rec.title ?? ''),
    url: String(rec.url ?? ''),
    environments: envs && envs.length > 0 ? envs : undefined,
    iconType,
    iconValue,
    iconFile,
    accentColor: String(rec.accent_color ?? '#2563EB'),
    sourceTag: (rec.source_tag as BookmarkRecord['sourceTag']) || 'L1 品牌库',
    subtitle: typeof rec.subtitle === 'string' && rec.subtitle ? rec.subtitle : undefined,
    sortOrder: Number(rec.sort_order ?? 1000),
    updatedAtMs: Number(rec.updated_at_ms ?? Date.now()),
    deletedAtMs: Number(rec.deleted_at_ms ?? 0) > 0 ? Number(rec.deleted_at_ms) : undefined,
  };
}

function mapPbWallpaper(pb: PocketBase, rec: RecordModel): WallpaperRecord {
  const imageFile =
    typeof rec.image_file === 'string' && rec.image_file ? rec.image_file : undefined;
  const thumbFile =
    typeof rec.thumb_file === 'string' && rec.thumb_file ? rec.thumb_file : undefined;
  const url = imageFile ? pb.files.getURL(rec, imageFile) : '';
  return {
    id: rec.id,
    name: String(rec.name ?? '自定义壁纸'),
    url,
    imageFile,
    thumbFile,
    dominantTone: rec.dominant_tone === 'dark' ? 'dark' : 'light',
    updatedAtMs: Number(rec.updated_at_ms ?? Date.now()),
    deletedAtMs: Number(rec.deleted_at_ms ?? 0) > 0 ? Number(rec.deleted_at_ms) : undefined,
  };
}

function isUntouchedDefaultGroup(
  groups: readonly GroupItem[],
  bookmarks: readonly BookmarkItem[]
): boolean {
  if (groups.length !== 1) return false;
  const g = groups[0]!;
  return (
    g.name === '常用工作台' &&
    g.wallpaperUrl === '/wallpapers/sunset-clouds.jpg' &&
    !bookmarks.some((b) => b.groupId === g.id)
  );
}

export class KtabSyncEngine {
  private pb: PocketBase | null = null;
  private session: UserSession | null = null;
  private callbacks: SyncCallbacks;
  private flushTimer: number | null = null;
  private isFlushing = false;
  private subscribed = false;
  private channel: BroadcastChannel | null = null;
  private instanceId = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  constructor(callbacks: SyncCallbacks) {
    this.callbacks = callbacks;
    this.initBroadcastChannel();
  }

  private initBroadcastChannel(): void {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      this.channel = new BroadcastChannel(SYNC_BROADCAST_CHANNEL_NAME);
      this.channel.onmessage = (event: MessageEvent) => {
        const msg = event.data as {
          senderId?: string;
          type?: string;
          state?: RemoteMergedState;
        } | null;
        if (!msg || msg.senderId === this.instanceId) return;
        if (msg.type === 'DB_RESTORED_RELOAD') {
          freezeLocalPersistence();
          window.location.reload();
          return;
        }
        if (msg.type === 'STATE_PATCH' && msg.state) {
          this.callbacks.onRemoteStateMerged(msg.state, 'broadcast');
        }
      };
    } catch {
      this.channel = null;
    }
  }

  /**
   * Broadcasts local mutations immediately to all other open ktab tabs on the same machine (0ms).
   */
  public broadcastLocalState(state: RemoteMergedState): void {
    if (!this.channel) return;
    try {
      this.channel.postMessage({
        senderId: this.instanceId,
        type: 'STATE_PATCH',
        state,
      });
    } catch {
      // ignore structured clone errors
    }
  }

  /**
   * Connects or disconnects the PocketBase sync engine according to the active user session.
   */
  public async configure(session: UserSession | null): Promise<void> {
    await this.unsubscribeAll();
    this.session = session;

    if (!session || !session.serverUrl || !session.token || session.offlineMode) {
      this.pb = null;
      this.callbacks.onStatusChange(session ? 'offline' : 'local-only');
      return;
    }

    this.pb = createAuthedPbClient(
      session.serverUrl,
      session.token,
      session.userId ? { id: session.userId, email: session.email } : null
    );

    this.callbacks.onStatusChange('syncing');
    await this.syncNow(false);
    await this.subscribeRealtime();
  }

  /**
   * Queues a strongly-typed offline-safe mutation into IndexedDB outbox and schedules a 300ms debounced flush.
   */
  public async enqueueMutation<C extends OutboxCollection>(
    collection: C,
    recordId: string,
    op: OutboxOp,
    payload: OutboxPayloadMap[C],
    updatedAtMs: number
  ): Promise<void> {
    await enqueueOutbox({
      collection,
      recordId,
      op,
      payload,
      updatedAtMs,
    });
    this.scheduleFlush();
  }

  public scheduleFlush(delayMs = 300): void {
    if (this.flushTimer) window.clearTimeout(this.flushTimer);
    this.flushTimer = window.setTimeout(() => {
      this.flushTimer = null;
      void this.flushOutbox();
    }, delayMs);
  }

  /**
   * Full bidirectional incremental sync: flush local outbox -> pull remote changes -> LWW + Tombstone merge.
   */
  public async syncNow(manual = true): Promise<boolean> {
    if (!this.pb || !this.session?.token || this.session.offlineMode) {
      if (manual) {
        this.callbacks.onLog('当前处于离线 Local-First 模式，数据已保存在本机 IndexedDB', 'local');
      }
      this.callbacks.onStatusChange(this.session ? 'offline' : 'local-only');
      return false;
    }

    this.callbacks.onStatusChange('syncing');
    try {
      await this.flushOutbox();
      await this.pullIncremental(manual);
      this.callbacks.onStatusChange('online');
      return true;
    } catch {
      this.callbacks.onStatusChange('offline');
      if (manual) {
        this.callbacks.onLog('PocketBase 节点暂不可达，已切换为离线队列模式', 'local');
      }
      return false;
    }
  }

  /**
   * Flushes pending IndexedDB outbox mutations to PocketBase.
   */
  public async flushOutbox(): Promise<number> {
    if (this.isFlushing || !this.pb || !this.session?.token || this.session.offlineMode) {
      return 0;
    }
    this.isFlushing = true;
    let pushed = 0;

    try {
      const items = await getOutboxItems();
      if (items.length === 0) return 0;

      const userId = this.session.userId || this.pb.authStore.record?.id || '';
      const completedIds: string[] = [];

      for (const item of items) {
        try {
          await this.pushSingleOutboxItem(item, userId);
          completedIds.push(item.id);
          pushed += 1;
        } catch (err: unknown) {
          const status = getPbErrorStatus(err);
          // Stop flushing on network error (status === 0) so we retry cleanly when back online
          if (status === 0) {
            this.callbacks.onStatusChange('offline');
            break;
          }
          if (status === 400 || status === 404) {
            completedIds.push(item.id);
          }
        }
      }

      if (completedIds.length > 0) {
        await removeOutboxItems(completedIds);
      }
    } finally {
      this.isFlushing = false;
    }

    return pushed;
  }

  private async pushSingleOutboxItem(item: LocalOutboxItem, userId: string): Promise<void> {
    if (!this.pb) return;

    if (item.collection === PB_COLLECTIONS.userSettings) {
      const payload = item.payload as OutboxPayloadMap['user_settings'];
      const body = {
        user: userId,
        appearance: payload.appearance,
        engines: payload.engines,
        schema_version: 2,
        updated_at_ms: item.updatedAtMs,
      };
      const existingList = await this.pb.collection(PB_COLLECTIONS.userSettings).getList(1, 1);
      if (existingList.items[0]) {
        const remoteRec = existingList.items[0];
        await setMeta(USER_SETTINGS_ID_META_KEY, remoteRec.id);
        const remoteTs = Number(remoteRec.updated_at_ms ?? 0);
        if (remoteTs > item.updatedAtMs) {
          // 远端 user_settings 较新（如 Agent API 刚修改了 Dock），对本地未同步的 folders 与 gridPositions 执行字段级 LWW 合并
          if (remoteRec.appearance && typeof remoteRec.appearance === 'object') {
            const lastSyncAt = (await getMeta<number>(LAST_SYNC_META_KEY)) ?? 0;
            const remoteApp = remoteRec.appearance as AppearanceConfig;
            const { appearance: mergedApp, hasLocalAdditions } = mergeAppearanceOnConflict(
              payload.appearance,
              item.updatedAtMs,
              remoteApp,
              lastSyncAt
            );
            if (hasLocalAdditions) {
              const mergedTs = Math.max(Date.now(), remoteTs + 1);
              const remoteEngines = Array.isArray(remoteRec.engines)
                ? (remoteRec.engines as CustomSearchEngine[])
                : payload.engines;
              await this.pb.collection(PB_COLLECTIONS.userSettings).update(remoteRec.id, {
                user: userId,
                appearance: mergedApp,
                engines: remoteEngines,
                schema_version: 2,
                updated_at_ms: mergedTs,
              });
              this.callbacks.onRemoteStateMerged(
                {
                  appearance: mergedApp,
                  engines: remoteEngines,
                  settingsUpdatedAtMs: mergedTs,
                },
                'pull'
              );
            }
          }
          return;
        }
        await this.pb.collection(PB_COLLECTIONS.userSettings).update(remoteRec.id, body);
      } else {
        const created = await this.pb.collection(PB_COLLECTIONS.userSettings).create(body);
        await setMeta(USER_SETTINGS_ID_META_KEY, created.id);
      }
      return;
    }

    const col = this.pb.collection(item.collection);

    if (item.collection === PB_COLLECTIONS.groups) {
      const g = item.payload as OutboxPayloadMap['groups'];
      const form = new FormData();
      form.set('user', userId);
      form.set('name', clampText(g.name || '未命名', PB_FIELD_LIMITS.groupName));
      form.set('accent', g.accent || '#2563EB');
      form.set('sort_order', String(g.sortOrder ?? 1000));
      form.set('updated_at_ms', String(item.updatedAtMs));
      form.set(
        'deleted_at_ms',
        String(item.op === 'delete' ? item.updatedAtMs : g.deletedAtMs ?? 0)
      );

      if (g.wallpaperUrl?.startsWith('data:')) {
        const blob = dataUrlToBlob(g.wallpaperUrl);
        if (blob) form.set('wallpaper_file', blob, 'wallpaper.webp');
        form.set('wallpaper_url', '');
      } else {
        form.set('wallpaper_url', clampText(g.wallpaperUrl, PB_FIELD_LIMITS.url));
      }

      await this.upsertPbRecord(col, item.recordId, form);
      return;
    }

    if (item.collection === PB_COLLECTIONS.bookmarks) {
      const b = item.payload as OutboxPayloadMap['bookmarks'];
      const form = new FormData();
      const rawIconValue = (b.iconValue || '').trim();
      const isDataUri = rawIconValue.startsWith('data:');

      form.set('user', userId);
      form.set('group_id', b.groupId || '');
      form.set('title', clampText(b.title || '未命名 Link', PB_FIELD_LIMITS.title));
      form.set('url', clampText(b.url, PB_FIELD_LIMITS.url));
      form.set('environments', JSON.stringify(b.environments ?? []));
      form.set('icon_type', b.iconType || 'brand');
      form.set('accent_color', b.accentColor || '#2563EB');
      form.set('source_tag', b.sourceTag || 'L1 品牌库');
      form.set('subtitle', clampText(b.subtitle, PB_FIELD_LIMITS.subtitle));
      form.set('sort_order', String(b.sortOrder ?? 1000));
      form.set('updated_at_ms', String(item.updatedAtMs));
      form.set(
        'deleted_at_ms',
        String(item.op === 'delete' ? item.updatedAtMs : b.deletedAtMs ?? 0)
      );

      if (b.iconType === 'uploaded' && isDataUri) {
        const blob = dataUrlToBlob(rawIconValue);
        if (blob) {
          form.set('icon_file', blob, mimeToIconFilename(blob.type));
          form.set('icon_value', '');
        } else {
          // 未能转为合法图标文件（如超大 >256KB SVG 或损坏 DataURI）：禁止 clampText 拦腰截断，安全回退为首字徽章
          const fallbackBadge = deriveDeterministicBadge(b.title || b.url);
          form.set('icon_type', 'letter');
          form.set('icon_value', fallbackBadge.letters);
          form.set('source_tag', 'L4 首字徽章');
        }
      } else if (isDataUri && rawIconValue.length > PB_FIELD_LIMITS.iconValue) {
        const fallbackBadge = deriveDeterministicBadge(b.title || b.url);
        form.set('icon_type', 'letter');
        form.set('icon_value', fallbackBadge.letters);
        form.set('source_tag', 'L4 首字徽章');
      } else {
        form.set('icon_value', clampText(rawIconValue, PB_FIELD_LIMITS.iconValue));
      }

      await this.upsertPbRecord(col, item.recordId, form);
      return;
    }

    if (item.collection === PB_COLLECTIONS.wallpapers) {
      const w = item.payload as OutboxPayloadMap['wallpapers'];
      const form = new FormData();
      form.set('user', userId);
      form.set('name', clampText(w.name || '自定义壁纸', PB_FIELD_LIMITS.wallpaperName));
      form.set('dominant_tone', w.dominantTone ?? 'light');
      form.set('updated_at_ms', String(item.updatedAtMs));
      form.set(
        'deleted_at_ms',
        String(item.op === 'delete' ? item.updatedAtMs : w.deletedAtMs ?? 0)
      );

      if (w.url?.startsWith('data:')) {
        const blob = dataUrlToBlob(w.url);
        if (blob) form.set('image_file', blob, 'wallpaper.webp');
      }
      if (w.thumbDataUrl?.startsWith('data:')) {
        const thumbBlob = dataUrlToBlob(w.thumbDataUrl);
        if (thumbBlob) form.set('thumb_file', thumbBlob, 'thumb.webp');
      }

      await this.upsertPbRecord(col, item.recordId, form);
    }
  }

  private async upsertPbRecord(
    col: ReturnType<PocketBase['collection']>,
    recordId: string,
    form: FormData
  ): Promise<void> {
    if (isValidPbId(recordId)) {
      try {
        await col.update(recordId, form);
        return;
      } catch (err: unknown) {
        const status = getPbErrorStatus(err);
        if (status !== 404) throw err;
        form.set('id', recordId);
        await col.create(form);
        return;
      }
    }
    await col.create(form);
  }

  /**
   * Incremental pull (`updated_at_ms > lastSyncAt`) merged via @ktab/shared `mergeRecordsLWW`.
   * Preserves offline-created local groups & bookmarks on initial sign-in while discarding untouched seed placeholder group.
   */
  public async pullIncremental(manual = false): Promise<void> {
    if (!this.pb) return;
    const lastSyncAt = (await getMeta<number>(LAST_SYNC_META_KEY)) ?? 0;
    const filter = lastSyncAt > 0 ? `updated_at_ms > ${lastSyncAt}` : '';
    const queryOpts = filter ? { filter } : undefined;

    const [pbGroups, pbBookmarks, pbWallpapers, pbSettingsList] = await Promise.all([
      this.pb.collection(PB_COLLECTIONS.groups).getFullList(queryOpts),
      this.pb.collection(PB_COLLECTIONS.bookmarks).getFullList(queryOpts),
      this.pb.collection(PB_COLLECTIONS.wallpapers).getFullList(queryOpts),
      this.pb.collection(PB_COLLECTIONS.userSettings).getList(1, 1),
    ]);

    const local = this.callbacks.getLocalState();
    const mergedPatch: RemoteMergedState = {};
    let maxSeenTs = lastSyncAt;
    const isInitialFullPull = lastSyncAt === 0;
    let shouldFlushLocalOnly = false;

    if (pbGroups.length > 0) {
      const remoteGroups = pbGroups.map((r) => mapPbGroup(this.pb!, r));
      const remoteGroupIds = new Set(remoteGroups.map((r) => r.id));
      for (const r of remoteGroups) maxSeenTs = Math.max(maxSeenTs, r.updatedAtMs);

      const skipPlaceholder =
        isInitialFullPull && isUntouchedDefaultGroup(local.groups, local.bookmarks);
      const localRecords = skipPlaceholder
        ? []
        : local.groups.map((g, idx) => toGroupRecord(g, (idx + 1) * 1000));

      const merged = compactTombstones(mergeRecordsLWW(localRecords, remoteGroups));
      const active = filterActiveRecords(merged).sort((a, b) => a.sortOrder - b.sortOrder);
      if (active.length > 0) mergedPatch.groups = active;

      if (isInitialFullPull && !skipPlaceholder) {
        for (const g of localRecords) {
          if (isValidPbId(g.id) && !remoteGroupIds.has(g.id) && !g.deletedAtMs) {
            await enqueueOutbox({
              collection: 'groups',
              recordId: g.id,
              op: 'upsert',
              payload: g,
              updatedAtMs: g.updatedAtMs || Date.now(),
            });
            shouldFlushLocalOnly = true;
          }
        }
      }
    } else if (isInitialFullPull && local.groups.length > 0) {
      for (const g of local.groups) {
        const ts = g.updatedAtMs || Date.now();
        await enqueueOutbox({
          collection: 'groups',
          recordId: g.id,
          op: 'upsert',
          payload: g,
          updatedAtMs: ts,
        });
      }
      shouldFlushLocalOnly = true;
    }

    if (pbBookmarks.length > 0) {
      const remoteBookmarks = pbBookmarks.map((r) => mapPbBookmark(this.pb!, r));
      const remoteBmIds = new Set(remoteBookmarks.map((r) => r.id));
      for (const r of remoteBookmarks) maxSeenTs = Math.max(maxSeenTs, r.updatedAtMs);

      const localRecords = local.bookmarks.map((b, idx) => toBookmarkRecord(b, (idx + 1) * 1000));
      const merged = compactTombstones(mergeRecordsLWW(localRecords, remoteBookmarks));
      const active = filterActiveRecords(merged).sort((a, b) => a.sortOrder - b.sortOrder);
      mergedPatch.bookmarks = active;

      if (isInitialFullPull) {
        for (const b of localRecords) {
          if (isValidPbId(b.id) && !remoteBmIds.has(b.id) && !b.deletedAtMs) {
            await enqueueOutbox({
              collection: 'bookmarks',
              recordId: b.id,
              op: 'upsert',
              payload: b,
              updatedAtMs: b.updatedAtMs || Date.now(),
            });
            shouldFlushLocalOnly = true;
          }
        }
      }
    } else if (isInitialFullPull && local.bookmarks.length > 0) {
      for (const b of local.bookmarks) {
        if (isValidPbId(b.id) && !b.deletedAtMs) {
          await enqueueOutbox({
            collection: 'bookmarks',
            recordId: b.id,
            op: 'upsert',
            payload: b,
            updatedAtMs: b.updatedAtMs || Date.now(),
          });
          shouldFlushLocalOnly = true;
        }
      }
    }

    if (pbWallpapers.length > 0) {
      const remoteWallpapers = pbWallpapers
        .map((r) => mapPbWallpaper(this.pb!, r))
        .filter((w) => w.url || w.deletedAtMs);
      for (const r of remoteWallpapers) maxSeenTs = Math.max(maxSeenTs, r.updatedAtMs);
      const localRecords = local.wallpapers.map(toWallpaperRecord);
      const merged = compactTombstones(mergeRecordsLWW(localRecords, remoteWallpapers));
      const active = filterActiveRecords(merged);
      mergedPatch.wallpapers = active.length > 0 ? active : INITIAL_WALLPAPER_GALLERY;
    }

    if (shouldFlushLocalOnly) {
      await this.flushOutbox();
    }

    const remoteSettings = pbSettingsList.items[0];
    if (remoteSettings) {
      await setMeta(USER_SETTINGS_ID_META_KEY, remoteSettings.id);
      const remoteTs = Number(remoteSettings.updated_at_ms ?? 0);
      maxSeenTs = Math.max(maxSeenTs, remoteTs);
      if (remoteTs > (local.settingsUpdatedAtMs || 0)) {
        if (remoteSettings.appearance && typeof remoteSettings.appearance === 'object') {
          let nextApp = remoteSettings.appearance as AppearanceConfig;
          const pendingOutbox = await getOutboxItems();
          const pendingSettings = [...pendingOutbox]
            .reverse()
            .find((it) => it.collection === PB_COLLECTIONS.userSettings);
          if (pendingSettings) {
            const pendingPayload =
              pendingSettings.payload as OutboxPayloadMap['user_settings'];
            nextApp = mergeAppearanceOnConflict(
              pendingPayload.appearance,
              pendingSettings.updatedAtMs,
              nextApp,
              lastSyncAt
            ).appearance;
          }
          mergedPatch.appearance = nextApp;
        }
        if (Array.isArray(remoteSettings.engines)) {
          mergedPatch.engines = remoteSettings.engines as CustomSearchEngine[];
        }
        mergedPatch.settingsUpdatedAtMs = remoteTs;
      }
    }

    // 在合并远端 groups / bookmarks（含软删墓碑）后，统一清洗 appearance 中的孤儿 folders / gridPositions / dockBookmarkIds
    const effectiveGroups = mergedPatch.groups ?? local.groups;
    const effectiveBookmarks = mergedPatch.bookmarks ?? local.bookmarks;
    const baseAppearance = mergedPatch.appearance ?? local.appearance;
    const sanitized = sanitizeAppearanceReferences(baseAppearance, {
      activeGroups: effectiveGroups,
      activeBookmarks: effectiveBookmarks,
      previousBookmarks: local.bookmarks,
    });
    if (sanitized.changed) {
      mergedPatch.appearance = sanitized.appearance;
    }

    if (maxSeenTs > lastSyncAt) {
      await setMeta(LAST_SYNC_META_KEY, maxSeenTs);
    }

    const hasChanges =
      mergedPatch.groups !== undefined ||
      mergedPatch.bookmarks !== undefined ||
      mergedPatch.wallpapers !== undefined ||
      mergedPatch.appearance !== undefined ||
      mergedPatch.engines !== undefined;

    if (hasChanges) {
      this.callbacks.onRemoteStateMerged(mergedPatch, 'pull');
      this.callbacks.onLog('PocketBase 增量同步完成（LWW + Tombstone 已归并）', 'sse', true);
    } else if (manual) {
      this.callbacks.onLog('PocketBase 增量校验完成：全端数据一致', 'sse', true);
    }
  }

  /**
   * Subscribes to PocketBase SSE realtime updates across groups, bookmarks, wallpapers, and settings.
   */
  private async subscribeRealtime(): Promise<void> {
    if (!this.pb || this.subscribed) return;
    try {
      const pb = this.pb;

      await pb.collection(PB_COLLECTIONS.groups).subscribe('*', (e) => {
        const rec = mapPbGroup(pb, e.record);
        if (e.action === 'delete') {
          rec.deletedAtMs = Date.now();
          rec.updatedAtMs = rec.deletedAtMs;
        }
        const local = this.callbacks.getLocalState();
        const localRecs = local.groups.map((g, idx) => toGroupRecord(g, (idx + 1) * 1000));
        const merged = filterActiveRecords(mergeRecordsLWW(localRecs, [rec])).sort(
          (a, b) => a.sortOrder - b.sortOrder
        );
        if (merged.length > 0) {
          const sanitized = sanitizeAppearanceReferences(local.appearance, {
            activeGroups: merged,
            activeBookmarks: local.bookmarks,
          });
          this.callbacks.onRemoteStateMerged(
            sanitized.changed
              ? { groups: merged, appearance: sanitized.appearance }
              : { groups: merged },
            'sse'
          );
          this.callbacks.onLog(`SSE 实时同步分组「${rec.name}」`, 'sse', true);
        }
      });

      await pb.collection(PB_COLLECTIONS.bookmarks).subscribe('*', (e) => {
        const rec = mapPbBookmark(pb, e.record);
        if (e.action === 'delete') {
          rec.deletedAtMs = Date.now();
          rec.updatedAtMs = rec.deletedAtMs;
        }
        const local = this.callbacks.getLocalState();
        const localRecs = local.bookmarks.map((b, idx) => toBookmarkRecord(b, (idx + 1) * 1000));
        const merged = filterActiveRecords(mergeRecordsLWW(localRecs, [rec])).sort(
          (a, b) => a.sortOrder - b.sortOrder
        );
        const sanitized = sanitizeAppearanceReferences(local.appearance, {
          activeGroups: local.groups,
          activeBookmarks: merged,
          previousBookmarks: local.bookmarks,
        });
        this.callbacks.onRemoteStateMerged(
          sanitized.changed
            ? { bookmarks: merged, appearance: sanitized.appearance }
            : { bookmarks: merged },
          'sse'
        );
        this.callbacks.onLog(`SSE 实时同步 Link「${rec.title}」`, 'sse', true);
      });

      await pb.collection(PB_COLLECTIONS.wallpapers).subscribe('*', (e) => {
        const rec = mapPbWallpaper(pb, e.record);
        if (e.action === 'delete') {
          rec.deletedAtMs = Date.now();
          rec.updatedAtMs = rec.deletedAtMs;
        }
        const local = this.callbacks.getLocalState();
        const localRecs = local.wallpapers.map(toWallpaperRecord);
        const merged = filterActiveRecords(mergeRecordsLWW(localRecs, [rec]));
        this.callbacks.onRemoteStateMerged(
          { wallpapers: merged.length > 0 ? merged : INITIAL_WALLPAPER_GALLERY },
          'sse'
        );
        this.callbacks.onLog(`SSE 实时同步壁纸「${rec.name}」`, 'sse');
      });

      await pb.collection(PB_COLLECTIONS.userSettings).subscribe('*', async (e) => {
        const remoteTs = Number(e.record.updated_at_ms ?? Date.now());
        const local = this.callbacks.getLocalState();
        if (remoteTs >= (local.settingsUpdatedAtMs || 0)) {
          let nextAppearance: AppearanceConfig | undefined;
          if (e.record.appearance && typeof e.record.appearance === 'object') {
            let candidateApp = e.record.appearance as AppearanceConfig;
            const [pendingOutbox, lastSyncAt] = await Promise.all([
              getOutboxItems(),
              getMeta<number>(LAST_SYNC_META_KEY),
            ]);
            const pendingSettings = [...pendingOutbox]
              .reverse()
              .find((it) => it.collection === PB_COLLECTIONS.userSettings);
            if (pendingSettings) {
              const pendingPayload =
                pendingSettings.payload as OutboxPayloadMap['user_settings'];
              candidateApp = mergeAppearanceOnConflict(
                pendingPayload.appearance,
                pendingSettings.updatedAtMs,
                candidateApp,
                lastSyncAt ?? 0
              ).appearance;
            }
            nextAppearance = sanitizeAppearanceReferences(candidateApp, {
              activeGroups: local.groups,
              activeBookmarks: local.bookmarks,
            }).appearance;
          }
          this.callbacks.onRemoteStateMerged(
            {
              appearance: nextAppearance,
              engines: Array.isArray(e.record.engines)
                ? (e.record.engines as CustomSearchEngine[])
                : undefined,
              settingsUpdatedAtMs: remoteTs,
            },
            'sse'
          );
          this.callbacks.onLog('SSE 实时同步外观与搜索配置', 'sse');
        }
      });

      this.subscribed = true;
      this.callbacks.onLog('PocketBase SSE 实时同步通道已建立', 'sse');
    } catch {
      this.subscribed = false;
      this.callbacks.onStatusChange('offline');
    }
  }

  public async unsubscribeAll(): Promise<void> {
    if (!this.pb || !this.subscribed) {
      this.subscribed = false;
      return;
    }
    try {
      await Promise.allSettled([
        this.pb.collection(PB_COLLECTIONS.groups).unsubscribe('*'),
        this.pb.collection(PB_COLLECTIONS.bookmarks).unsubscribe('*'),
        this.pb.collection(PB_COLLECTIONS.wallpapers).unsubscribe('*'),
        this.pb.collection(PB_COLLECTIONS.userSettings).unsubscribe('*'),
      ]);
    } catch {
      // ignore
    }
    this.subscribed = false;
  }

  public dispose(): void {
    if (this.flushTimer) window.clearTimeout(this.flushTimer);
    void this.unsubscribeAll();
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
  }
}
