import { generatePbId } from '@ktab/shared';
import type {
  AppearanceConfig,
  CustomSearchEngine,
  GroupItem,
  ProjectEnvItem,
  SecuritySettings,
  WallpaperGalleryItem,
} from '../types';

export const ENV_TONE_STYLES: Record<
  ProjectEnvItem['tone'],
  { dot: string; activeBg: string; activeText: string; ring: string }
> = {
  cyan: {
    dot: '#06B6D4',
    activeBg: 'rgba(6, 182, 212, 0.14)',
    activeText: '#0E7490',
    ring: 'rgba(6, 182, 212, 0.35)',
  },
  indigo: {
    dot: '#6366F1',
    activeBg: 'rgba(99, 102, 241, 0.14)',
    activeText: '#4338CA',
    ring: 'rgba(99, 102, 241, 0.35)',
  },
  amber: {
    dot: '#F59E0B',
    activeBg: 'rgba(245, 158, 11, 0.15)',
    activeText: '#B45309',
    ring: 'rgba(245, 158, 11, 0.35)',
  },
  violet: {
    dot: '#8B5CF6',
    activeBg: 'rgba(139, 92, 246, 0.14)',
    activeText: '#6D28D9',
    ring: 'rgba(139, 92, 246, 0.35)',
  },
  emerald: {
    dot: '#10B981',
    activeBg: 'rgba(16, 185, 129, 0.14)',
    activeText: '#047857',
    ring: 'rgba(16, 185, 129, 0.35)',
  },
  slate: {
    dot: '#64748B',
    activeBg: 'rgba(100, 116, 139, 0.13)',
    activeText: '#334155',
    ring: 'rgba(100, 116, 139, 0.3)',
  },
};

export const INITIAL_SEARCH_ENGINES: CustomSearchEngine[] = [
  {
    id: 'google',
    name: 'Google',
    iconSrc: '/brand-icons/google.svg',
    placeholder: '搜索 Google，或直接键入项目 / 环境名直达...',
    urlTemplate: 'https://www.google.com/search?q=%s',
  },
  {
    id: 'baidu',
    name: '百度',
    iconSrc: '/brand-icons/baidu.svg',
    placeholder: '百度一下，或实时检索工作台所有 Link...',
    urlTemplate: 'https://www.baidu.com/s?wd=%s',
  },
  {
    id: 'github',
    name: 'GitHub',
    iconSrc: '/brand-icons/github.svg',
    placeholder: '在 GitHub 检索开源仓库、Issue 或代码...',
    urlTemplate: 'https://github.com/search?q=%s',
  },
  {
    id: 'bilibili',
    name: 'B站',
    iconSrc: '/brand-icons/bilibili.svg',
    placeholder: '搜索 Bilibili 视频教程与技术分享...',
    urlTemplate: 'https://search.bilibili.com/all?keyword=%s',
  },
];

export const INITIAL_WALLPAPER_GALLERY: WallpaperGalleryItem[] = [
  {
    id: 'ktabwp000000001',
    name: '晚霞云海',
    url: '/wallpapers/sunset-clouds.jpg',
  },
  {
    id: 'ktabwp000000002',
    name: '鬼灭三人组',
    url: '/wallpapers/demon-slayer.jpg',
  },
];

export const DEFAULT_APPEARANCE: AppearanceConfig = {
  wallpaperPreset: 'custom',
  customWallpaperUrl: '/wallpapers/sunset-clouds.jpg',
  wallpaperBlur: 0,
  wallpaperScrim: 0.02,
  glassBlur: 5,
  glassOpacity: 0.16,
  haloIntensity: 0.34,
  gridColumns: 14,
  showClock: true,
  showSeconds: true,
  showCalendar: true,
  showGridOverlay: false,
  showBottomDock: true,
  dockBookmarkIds: [],
  compactCard: false,
  openInNewTab: true,
  autoFocusSearch: false,
  hoverIntensity: 'vivid',
  defaultEngineId: 'google',
};

export const EMPTY_SECURITY: SecuritySettings = {
  passkeys: [],
  totpEnabled: false,
};

/**
 * Creates a clean initial real group when a brand-new account or empty workspace has no groups yet.
 */
export function createDefaultGroup(): GroupItem {
  return {
    id: generatePbId(),
    name: '常用工作台',
    accent: '#2563EB',
    wallpaperUrl: '/wallpapers/sunset-clouds.jpg',
    sortOrder: 1000,
    updatedAtMs: Date.now(),
  };
}
