export type {
  AppearanceConfig,
  AuthMethod,
  BookmarkItem,
  BookmarkRecord,
  CustomSearchEngine,
  DominantTone,
  FolderAccentStyle,
  GridPosition,
  GroupItem,
  GroupRecord,
  IconSourceTag,
  IconType,
  PasskeyDevice,
  ProjectEnvItem,
  ProjectEnvTone,
  SecuritySettings,
  SyncEntity,
  SyncLogEntry,
  UserSession as SharedUserSession,
  WallpaperGalleryItem,
  WallpaperPresetId,
  WallpaperRecord,
  WorkspaceFolder,
} from '@ktab/shared';

export { PB_COLLECTIONS } from '@ktab/shared';

import type {
  AppearanceConfig,
  BookmarkItem,
  CustomSearchEngine,
  GroupItem,
  UserSession as SharedUserSession,
  WallpaperGalleryItem,
} from '@ktab/shared';

export interface UserSession extends SharedUserSession {
  /** True when backend was unreachable and user is in offline local session */
  offlineMode?: boolean;
}

export type OutboxCollection = 'groups' | 'bookmarks' | 'wallpapers' | 'user_settings';
export type OutboxOp = 'upsert' | 'delete';

export interface OutboxPayloadMap {
  groups: GroupItem;
  bookmarks: BookmarkItem;
  wallpapers: WallpaperGalleryItem & { thumbDataUrl?: string };
  user_settings: {
    appearance: AppearanceConfig;
    engines: CustomSearchEngine[];
  };
}

export interface LocalOutboxItem<C extends OutboxCollection = OutboxCollection> {
  id: string;
  collection: C;
  recordId: string;
  op: OutboxOp;
  payload: OutboxPayloadMap[C];
  updatedAtMs: number;
  retries: number;
}

export type SyncConnectionState = 'local-only' | 'online' | 'syncing' | 'offline';
