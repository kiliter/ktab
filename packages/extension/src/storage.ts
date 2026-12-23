import { normalizeHttpUrl } from '@ktab/shared';

export interface SyncedGroup {
  id: string;
  name: string;
  accent?: string;
  sortOrder?: number;
}

export interface ExtensionAuthState {
  serverUrl: string;
  token: string;
  userId: string;
  email?: string;
  displayName?: string;
  groups: SyncedGroup[];
  syncedAtMs: number;
}

export interface ExtensionThemeCache {
  bgColor: string;
  blurThumbDataUrl?: string;
  dominantTone?: 'light' | 'dark';
  updatedAtMs: number;
}

interface ExtensionStorageState {
  webAppUrl?: string;
  auth?: ExtensionAuthState | null;
  theme?: ExtensionThemeCache;
  lastGroupId?: string;
}

const STORAGE_KEYS = {
  webAppUrl: 'ktab_web_app_url',
  auth: 'ktab_auth_state',
  theme: 'ktab_theme_cache',
  lastGroupId: 'ktab_last_group_id',
} as const;

export const DEFAULT_BG_COLOR = '#faf6ef';

export function isHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

export function toErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

const EXPLICIT_NON_HTTP_SCHEME_RE = /^(?!https?:\/\/)[a-z][a-z0-9+.-]*:(?:\/\/|[^0-9])/i;

export function normalizeBaseUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || EXPLICIT_NON_HTTP_SCHEME_RE.test(trimmed)) return null;
  const candidate = normalizeHttpUrl(trimmed);
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export async function readExtensionState(): Promise<ExtensionStorageState> {
  const result = await chrome.storage.local.get<Record<string, unknown>>([
    STORAGE_KEYS.webAppUrl,
    STORAGE_KEYS.auth,
    STORAGE_KEYS.theme,
    STORAGE_KEYS.lastGroupId,
  ]);

  return {
    webAppUrl: typeof result[STORAGE_KEYS.webAppUrl] === 'string'
      ? (result[STORAGE_KEYS.webAppUrl] as string)
      : undefined,
    auth: (result[STORAGE_KEYS.auth] as ExtensionAuthState | null | undefined) ?? null,
    theme: result[STORAGE_KEYS.theme] as ExtensionThemeCache | undefined,
    lastGroupId: typeof result[STORAGE_KEYS.lastGroupId] === 'string'
      ? (result[STORAGE_KEYS.lastGroupId] as string)
      : undefined,
  };
}

export async function saveWebAppUrl(url: string): Promise<string> {
  const normalized = normalizeBaseUrl(url);
  if (!normalized) {
    throw new Error('请输入有效的 http:// 或 https:// 地址');
  }
  await chrome.storage.local.set({ [STORAGE_KEYS.webAppUrl]: normalized });
  return normalized;
}

export async function saveAuthState(auth: ExtensionAuthState | null): Promise<void> {
  if (!auth || !auth.token || !auth.serverUrl) {
    await chrome.storage.local.set({ [STORAGE_KEYS.auth]: null });
    return;
  }
  const normalizedServer = normalizeBaseUrl(auth.serverUrl);
  if (!normalizedServer) {
    return;
  }
  await chrome.storage.local.set({
    [STORAGE_KEYS.auth]: {
      ...auth,
      serverUrl: normalizedServer,
      groups: Array.isArray(auth.groups) ? auth.groups : [],
      syncedAtMs: auth.syncedAtMs || Date.now(),
    },
  });
}

export async function saveThemeCache(theme: ExtensionThemeCache): Promise<void> {
  await chrome.storage.local.set({
    [STORAGE_KEYS.theme]: {
      bgColor: theme.bgColor || DEFAULT_BG_COLOR,
      blurThumbDataUrl: theme.blurThumbDataUrl,
      dominantTone: theme.dominantTone,
      updatedAtMs: theme.updatedAtMs || Date.now(),
    },
  });
}

export async function saveLastGroupId(groupId: string): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.lastGroupId]: groupId });
}
