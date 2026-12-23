export type IconType = 'brand' | 'uploaded' | 'letter';

export type IconSourceTag =
  | 'L1 品牌库'
  | 'L2 扩展缓存'
  | 'L2 内网抓包'
  | 'L3 云端兜底'
  | 'L4 首字徽章'
  | 'Ctrl+V 贴图';

export interface ProjectEnvItem {
  id: string;
  /** 如: 本地 / 开发 / 测试 / 灰度 / 生产 / 内网 / 公网 */
  label: string;
  /** 环境色系标识 */
  tone: 'cyan' | 'indigo' | 'amber' | 'violet' | 'emerald' | 'slate';
  /** 该环境完整访问地址 */
  url: string;
  /** 可选备注（如 局域网 / Lucky反代 / 本机端口） */
  note?: string;
}

export interface BookmarkItem {
  id: string;
  groupId: string;
  title: string;
  /** 默认点击卡片直接打开的主地址 */
  url: string;
  /** 同一个项目的多个环境或内外网通道（悬停展开，点即新标签打开） */
  environments?: ProjectEnvItem[];
  iconType: IconType;
  /** brand slug, dataURL (uploaded/pasted), or 1-2 char fallback */
  iconValue: string;
  accentColor: string;
  sourceTag: IconSourceTag;
  subtitle?: string;
}

export interface GroupItem {
  id: string;
  name: string;
  accent: string;
  /** 该 Tab 专属背景图（未设置时跟随全局默认背景） */
  wallpaperUrl?: string;
}

export interface WallpaperGalleryItem {
  id: string;
  name: string;
  url: string;
}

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
  urlTemplate: string; // e.g. https://www.google.com/search?q=%s
  placeholder: string;
}

export interface AppearanceConfig {
  wallpaperPreset: WallpaperPresetId;
  customWallpaperUrl: string | null;
  wallpaperBlur: number; // 0 - 12 px
  wallpaperScrim: number; // 0 - 0.45
  glassBlur: number; // 8 - 32 px
  glassOpacity: number; // 0.42 - 0.88
  haloIntensity: number; // 0 - 0.55
  gridColumns: 8 | 10 | 12;
  showClock: boolean;
  showSeconds: boolean;
  showCalendar: boolean;
  showGridOverlay: boolean;
  showBottomDock: boolean;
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
  addedAt: string;
  lastUsed: string;
}

export interface SecuritySettings {
  passkeys: PasskeyDevice[];
  totpEnabled: boolean;
}

export interface UserSession {
  email: string;
  displayName: string;
  serverUrl: string;
  syncToExtension: boolean;
  authMethod: 'passkey' | 'totp' | 'password' | 'password+totp';
  loggedInAt: string;
}
