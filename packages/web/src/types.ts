export type {
  AppearanceConfig,
  AuthMethod,
  BookmarkItem,
  BookmarkRecord,
  CustomSearchEngine,
  DominantTone,
  GroupItem,
  GroupRecord,
  IconSourceTag,
  IconType,
  OutboxMutation,
  OutboxOperation,
  PasskeyDevice,
  PbCollectionName,
  ProjectEnvItem,
  ProjectEnvTone,
  SecuritySettings,
  SyncCollectionName,
  SyncEntity,
  SyncLogEntry,
  UserSession as SharedUserSession,
  UserSettingsRecord,
  WallpaperGalleryItem,
  WallpaperPresetId,
  WallpaperRecord,
} from '@ktab/shared';

export { PB_COLLECTIONS } from '@ktab/shared';

import type { UserSession as SharedUserSession } from '@ktab/shared';

export interface UserSession extends SharedUserSession {
  /** True when backend was unreachable and user is in offline local session */
  offlineMode?: boolean;
}

export type OutboxCollection = 'groups' | 'bookmarks' | 'wallpapers' | 'user_settings';
export type OutboxOp = 'upsert' | 'delete';

export interface LocalOutboxItem {
  id: string;
  collection: OutboxCollection;
  recordId: string;
  op: OutboxOp;
  payload: Record<string, unknown>;
  updatedAtMs: number;
  retries: number;
}

export type SyncConnectionState = 'local-only' | 'online' | 'syncing' | 'offline';
