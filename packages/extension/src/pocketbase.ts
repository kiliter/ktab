import {
  PB_FIELD_LIMITS,
  clampText,
  dataUrlToBlob,
  deriveDeterministicBadge,
  formatShortHost,
  generatePbId,
  isValidPbId,
  midpointOrder,
  mimeToIconFilename,
  type ProjectEnvItem,
  type ProjectEnvTone,
} from '@ktab/shared';
import type { ExtensionAuthState, SyncedGroup } from './storage.js';

interface CreateBookmarkInput {
  auth: ExtensionAuthState;
  groupId: string;
  title: string;
  url: string;
  iconBlob?: Blob;
  iconDataUrl?: string;
  sourceTag: 'L2 扩展缓存' | 'L2 内网抓包' | 'L4 首字徽章';
  accentColor?: string;
  subtitle?: string;
  environment?: {
    label: string;
    tone: ProjectEnvTone;
    note?: string;
  };
}

export async function fetchPocketBaseGroups(
  auth: ExtensionAuthState
): Promise<SyncedGroup[] | null> {
  if (!auth.serverUrl || !auth.token) return null;

  const endpoint = new URL('/api/collections/groups/records', auth.serverUrl);
  endpoint.searchParams.set('perPage', '100');
  endpoint.searchParams.set('sort', 'sort_order,created');
  endpoint.searchParams.set('filter', 'deleted_at_ms <= 0');

  try {
    const res = await fetch(endpoint.toString(), {
      headers: {
        Authorization: `Bearer ${auth.token}`,
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      items?: Array<{
        id: string;
        name: string;
        accent?: string;
        sort_order?: number;
        deleted_at_ms?: number;
      }>;
    };
    if (!Array.isArray(data.items)) return null;
    return data.items
      .filter((item) => !item.deleted_at_ms)
      .map((item) => ({
        id: item.id,
        name: item.name,
        accent: item.accent,
        sortOrder: item.sort_order,
      }));
  } catch {
    return null;
  }
}

/**
 * Ensures a valid 15-char PocketBase group exists (creates a default group if account has 0 groups),
 * preventing orphan `'default'` groupId writes (PIT-13).
 */
export async function ensureValidTargetGroupId(
  auth: ExtensionAuthState,
  preferredGroupId?: string
): Promise<{ groupId: string; updatedGroups?: SyncedGroup[] }> {
  if (preferredGroupId && isValidPbId(preferredGroupId)) {
    return { groupId: preferredGroupId };
  }
  const existing = auth.groups.find((g) => isValidPbId(g.id));
  if (existing) {
    return { groupId: existing.id };
  }

  const remoteGroups = await fetchPocketBaseGroups(auth);
  if (remoteGroups && remoteGroups.length > 0) {
    return { groupId: remoteGroups[0]!.id, updatedGroups: remoteGroups };
  }

  // Account has 0 groups: create a real 15-char PB group
  const newGroupId = generatePbId();
  const now = Date.now();
  const baseUrl = auth.serverUrl.replace(/\/+$/, '');
  const res = await fetch(`${baseUrl}/api/collections/groups/records`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${auth.token}`,
    },
    body: JSON.stringify({
      id: newGroupId,
      user: auth.userId,
      name: '常用工作台',
      accent: '#2563EB',
      wallpaper_url: '/wallpapers/sunset-clouds.jpg',
      sort_order: 1000,
      updated_at_ms: now,
      deleted_at_ms: 0,
    }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new Error('创建默认分组失败，请先打开 ktab 新标签页初始化分组');
  }
  const createdGroup: SyncedGroup = {
    id: newGroupId,
    name: '常用工作台',
    accent: '#2563EB',
    sortOrder: 1000,
  };
  return { groupId: newGroupId, updatedGroups: [createdGroup] };
}

async function fetchTailBookmarkSortOrder(
  auth: ExtensionAuthState,
  groupId: string
): Promise<number | undefined> {
  try {
    const endpoint = new URL('/api/collections/bookmarks/records', auth.serverUrl);
    endpoint.searchParams.set('perPage', '1');
    endpoint.searchParams.set('sort', '-sort_order');
    endpoint.searchParams.set(
      'filter',
      `group_id = "${groupId.replace(/"/g, '')}" && deleted_at_ms <= 0`
    );
    const res = await fetch(endpoint.toString(), {
      headers: { Authorization: `Bearer ${auth.token}` },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as { items?: Array<{ sort_order?: number }> };
    const top = data.items?.[0]?.sort_order;
    return typeof top === 'number' && Number.isFinite(top) ? top : undefined;
  } catch {
    return undefined;
  }
}

export async function createPocketBaseBookmark(
  input: CreateBookmarkInput
): Promise<{ id: string; title: string }> {
  const { auth, title, url, iconBlob, iconDataUrl, sourceTag, environment } = input;
  if (!auth.serverUrl || !auth.token || !auth.userId) {
    throw new Error('尚未同步 ktab 登录态，请先打开新标签页登录');
  }

  const { groupId } = await ensureValidTargetGroupId(auth, input.groupId);
  const tailSortOrder = await fetchTailBookmarkSortOrder(auth, groupId);
  const nextSortOrder = midpointOrder(tailSortOrder, undefined);

  const now = Date.now();
  const recordId = generatePbId();
  const badge = deriveDeterministicBadge(title.trim() || url);
  const trimmedDataUrl = iconDataUrl?.trim() || '';
  const effectiveBlob =
    iconBlob ??
    (trimmedDataUrl.startsWith('data:') ? dataUrlToBlob(trimmedDataUrl) ?? undefined : undefined);

  let iconType: 'uploaded' | 'letter' = 'letter';
  let safeIconValue = badge.letters;
  let effectiveSourceTag: CreateBookmarkInput['sourceTag'] = 'L4 首字徽章';

  if (effectiveBlob) {
    // 当上传 icon_file 二进制文件时将 icon_value 置空，避免同一图标双份存储膨胀 SQLite 表
    iconType = 'uploaded';
    safeIconValue = '';
    effectiveSourceTag = sourceTag;
  } else if (
    trimmedDataUrl &&
    !trimmedDataUrl.startsWith('data:') &&
    trimmedDataUrl.length <= PB_FIELD_LIMITS.iconValue
  ) {
    iconType = 'uploaded';
    safeIconValue = trimmedDataUrl;
    effectiveSourceTag = sourceTag;
  }

  const environments: ProjectEnvItem[] = environment?.label.trim()
    ? [
        {
          id: generatePbId(),
          label: environment.label.trim(),
          tone: environment.tone,
          url,
          note: environment.note?.trim() || undefined,
        },
      ]
    : [];

  const hostSubtitle = input.subtitle ?? formatShortHost(url).replace(/^www\./, '');
  const safeTitle = clampText(title.trim() || hostSubtitle || url, PB_FIELD_LIMITS.title);
  const safeSubtitle = clampText(hostSubtitle, PB_FIELD_LIMITS.subtitle);

  const form = new FormData();
  form.append('id', recordId);
  form.append('user', auth.userId);
  form.append('group_id', groupId);
  form.append('title', safeTitle);
  form.append('url', clampText(url, PB_FIELD_LIMITS.url));
  form.append('environments', JSON.stringify(environments));
  form.append('icon_type', iconType);
  form.append('icon_value', safeIconValue);
  form.append('accent_color', input.accentColor || badge.accentColor);
  form.append('source_tag', effectiveSourceTag);
  form.append('subtitle', safeSubtitle);
  form.append('sort_order', String(nextSortOrder));
  form.append('updated_at_ms', String(now));
  form.append('deleted_at_ms', '0');

  if (effectiveBlob) {
    form.append('icon_file', effectiveBlob, mimeToIconFilename(effectiveBlob.type));
  }

  const endpoint = `${auth.serverUrl.replace(/\/+$/, '')}/api/collections/bookmarks/records`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${auth.token}`,
    },
    body: form,
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const errJson = (await res.json()) as { message?: string };
      if (errJson?.message) detail = errJson.message;
    } catch {
      // Ignore JSON parse errors
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error('登录态已过期，请在新标签页重新登录 ktab');
    }
    throw new Error(`同步到 PocketBase 失败：${detail}`);
  }

  const created = (await res.json()) as { id: string; title: string };
  return { id: created.id || recordId, title: created.title || title };
}
