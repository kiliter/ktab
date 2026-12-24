export type IconType = 'brand' | 'uploaded' | 'letter';

export type IconSourceTag =
  | 'L1 品牌库'
  | 'L2 扩展缓存'
  | 'L2 内网抓包'
  | 'L3 云端兜底'
  | 'L4 首字徽章'
  | 'Ctrl+V 贴图';

export type ProjectEnvTone =
  | 'cyan'
  | 'indigo'
  | 'amber'
  | 'violet'
  | 'emerald'
  | 'slate';

export interface ProjectEnvItem {
  id: string;
  /** 如: 本地 / 开发 / 测试 / 灰度 / 生产 / 内网 / 公网 */
  label: string;
  /** 环境色系标识 */
  tone: ProjectEnvTone;
  /** 该环境完整访问地址 */
  url: string;
  /** 可选备注（如 局域网 / Lucky反代 / 本机端口） */
  note?: string;
}

/**
 * 所有支持 LWW + Tombstone 同步实体的公共基类
 */
export interface SyncEntity {
  /** 15 位小写字母数字 PocketBase 兼容 ID */
  id: string;
  /** 客户端/服务端最新修改时间戳 (ms) */
  updatedAtMs: number;
  /** 软删除时间戳 (ms)；未删除时为 undefined 或 0 */
  deletedAtMs?: number;
}

export interface GroupRecord extends SyncEntity {
  name: string;
  accent: string;
  /** 该分组专属背景图地址（外链、本地数据 URI 或 PocketBase 文件 URL） */
  wallpaperUrl?: string;
  /** PocketBase `wallpaper_file` 文件字段名 */
  wallpaperFile?: string;
  /** 分数索引排序值 */
  sortOrder: number;
}

export interface BookmarkRecord extends SyncEntity {
  groupId: string;
  title: string;
  /** 默认点击卡片直接打开的主地址 */
  url: string;
  /** 同一个项目的多个环境或内外网通道（悬停展开，点即新标签打开） */
  environments?: ProjectEnvItem[];
  iconType: IconType;
  /** brand slug, dataURL (uploaded/pasted), or 1-2 char fallback */
  iconValue: string;
  /** PocketBase `icon_file` 文件字段名 */
  iconFile?: string;
  accentColor: string;
  sourceTag: IconSourceTag;
  subtitle?: string;
  /** 分数索引排序值 */
  sortOrder: number;
}

export type DominantTone = 'light' | 'dark';

export interface WallpaperRecord extends SyncEntity {
  name: string;
  /** 当前可直接渲染的壁纸地址（Preset 路径、DataURL 或 PocketBase 文件 URL） */
  url: string;
  /** PocketBase `image_file` 文件字段名 */
  imageFile?: string;
  /** PocketBase `thumb_file` 缩略图文件字段名 */
  thumbFile?: string;
  /** 壁纸主明暗色调，用于自适应文字与玻璃墨色 */
  dominantTone?: DominantTone;
}

/** 兼容 UI 演示层使用的轻量类型别名 */
export type GroupItem = Omit<GroupRecord, 'sortOrder' | 'updatedAtMs' | 'deletedAtMs'> & {
  sortOrder?: number;
  updatedAtMs?: number;
  deletedAtMs?: number;
};

export type BookmarkItem = Omit<BookmarkRecord, 'sortOrder' | 'updatedAtMs' | 'deletedAtMs'> & {
  sortOrder?: number;
  updatedAtMs?: number;
  deletedAtMs?: number;
};

export type WallpaperGalleryItem = Omit<WallpaperRecord, 'updatedAtMs' | 'deletedAtMs'> & {
  updatedAtMs?: number;
  deletedAtMs?: number;
};

export type WallpaperPresetId =
  | 'custom'
  | 'pure-prism'
  | 'clear-sky'
  | 'titanium-silver'
  | 'arctic-jade'
  | 'prism-glacier';

export interface CustomSearchEngine {
  id: string;
  name: string;
  iconSrc?: string;
  /** 搜索 URL 模板，如 https://www.google.com/search?q=%s */
  urlTemplate: string;
  placeholder: string;
}

export type FolderAccentStyle = 'crimson' | 'pure-gold';

/**
 * 桌面平铺式「丝之歌织者阵盘 / 文件夹」配置，随 user_settings.appearance 自动本地持久化与多端云同步
 */
export interface WorkspaceFolder {
  /** 15 位 PocketBase 兼容 ID */
  id: string;
  /** 所属空间分组 ID */
  groupId: string;
  /** 阵盘标题 */
  title: string;
  /** 网格列数（支持动态拖拉缩放 2 ~ 6，默认 4） */
  cols: number;
  /** 网格行数（支持动态拖拉缩放 1 ~ 6，默认 4） */
  rows: number;
  /** 归属该阵盘的书签 ID 有序列表 */
  bookmarkIds: string[];
  /** 顶冠菱核点缀色：丝之歌绯红丝核 或 纯香槟金 */
  accent?: FolderAccentStyle;
  /** 同分组内多个阵盘的排序值 */
  sortOrder: number;
  /** 最近修改时间戳 (ms) */
  updatedAtMs: number;
}

export interface GridPosition {
  /** 0-indexed 网格列号 */
  col: number;
  /** 0-indexed 网格行号 */
  row: number;
}

export interface AppearanceConfig {
  wallpaperPreset: WallpaperPresetId;
  customWallpaperUrl: string | null;
  wallpaperBlur: number; // 0 - 12 px
  wallpaperScrim: number; // 0 - 0.45
  glassBlur: number; // 8 - 32 px
  glassOpacity: number; // 0.42 - 0.88
  haloIntensity: number; // 0 - 0.55
  gridColumns: 8 | 10 | 12 | 14 | 16;
  showClock: boolean;
  showSeconds: boolean;
  showCalendar: boolean;
  showGridOverlay: boolean;
  showBottomDock: boolean;
  /** 固定到底部全局悬浮 Dock 栏的书签 ID 有序列表（随 user_settings 自动多端云同步） */
  dockBookmarkIds?: string[];
  /** 桌面平铺式《丝之歌》织者文件夹列表（随 user_settings 自动多端云同步） */
  folders?: WorkspaceFolder[];
  /** 桌面自由摆放坐标表（按分组与元素 ID 存储 0-indexed col/row，随 user_settings 自动云同步） */
  gridPositions?: Record<string, GridPosition>;
  compactCard: boolean;
  openInNewTab: boolean;
  autoFocusSearch: boolean;
  hoverIntensity: 'vivid' | 'subtle';
  defaultEngineId: string;
}

export interface SyncLogEntry {
  id: string;
  time: string;
  message: string;
  channel: 'local' | 'sse' | 'extension';
}

export interface PasskeyDevice {
  id: string;
  name: string;
  /** 由 WebAuthn 凭证 AAGUID / 浏览器自动识别的提供方描述 */
  platform: string;
  /** WebAuthn 认证器 AAGUID（如 Bitwarden / iCloud Keychain / YubiKey） */
  aaguid?: string;
  addedAt: string;
  lastUsed: string;
}

export interface SecuritySettings {
  passkeys: PasskeyDevice[];
  totpEnabled: boolean;
}

export interface UserSettingsRecord {
  id: string;
  appearance: AppearanceConfig;
  engines: CustomSearchEngine[];
  schemaVersion: number;
  updatedAtMs: number;
}

export type AuthMethod = 'passkey' | 'totp' | 'password' | 'password+totp';

export interface UserSession {
  userId?: string;
  token?: string;
  email: string;
  displayName: string;
  role?: 'admin' | 'member';
  serverUrl: string;
  syncToExtension: boolean;
  authMethod: AuthMethod;
  loggedInAt: string;
}

export type SyncCollectionName = 'groups' | 'bookmarks' | 'wallpapers' | 'user_settings';

export type OutboxOperation = 'upsert' | 'delete';

/**
 * 离线 Local-First 写队列项，断网时持久化在 IndexedDB，恢复后按序冲洗至 PocketBase
 */
export interface OutboxMutation<TPayload = Record<string, unknown>> {
  id: string;
  collection: SyncCollectionName;
  recordId: string;
  op: OutboxOperation;
  payload: TPayload;
  updatedAtMs: number;
  createdAtMs: number;
  retryCount: number;
  lastError?: string;
}

export const PB_COLLECTIONS = {
  users: 'users',
  groups: 'groups',
  bookmarks: 'bookmarks',
  wallpapers: 'wallpapers',
  userSettings: 'user_settings',
  passkeys: 'passkeys',
  totpSecrets: 'totp_secrets',
} as const;

export type PbCollectionName = (typeof PB_COLLECTIONS)[keyof typeof PB_COLLECTIONS];
