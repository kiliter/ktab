import {
  deriveFallbackLetters,
  formatShortHost,
  generatePbId,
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
  auth: ExtensionAuthState,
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

export async function createPocketBaseBookmark(
  input: CreateBookmarkInput,
): Promise<{ id: string; title: string }> {
  const { auth, groupId, title, url, iconBlob, iconDataUrl, sourceTag, environment } = input;
  if (!auth.serverUrl || !auth.token || !auth.userId) {
    throw new Error('尚未同步 ktab 登录态，请先打开新标签页登录');
  }

  const now = Date.now();
  const recordId = generatePbId();
  const hasUploadedIcon = Boolean(iconBlob || iconDataUrl);
  const iconType = hasUploadedIcon ? 'uploaded' : 'letter';
  const iconValue = iconDataUrl || deriveFallbackLetters(title, url);
  const effectiveSourceTag = hasUploadedIcon ? sourceTag : 'L4 首字徽章';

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

  const safeTitle = (title.trim() || hostSubtitle || url).slice(0, 200);
  const safeSubtitle = hostSubtitle.slice(0, 240);
  const safeIconValue =
    iconValue.length <= 260_000 ? iconValue : deriveFallbackLetters(title, url);

  const form = new FormData();
  form.append('id', recordId);
  form.append('user', auth.userId);
  form.append('group_id', groupId);
  form.append('title', safeTitle);
  form.append('url', url.slice(0, 2048));
  form.append('environments', JSON.stringify(environments));
  form.append('icon_type', iconType);
  form.append('icon_value', safeIconValue);
  form.append('accent_color', input.accentColor || '#0F172A');
  form.append('source_tag', effectiveSourceTag);
  form.append('subtitle', safeSubtitle);
  form.append('sort_order', String(now));
  form.append('updated_at_ms', String(now));
  form.append('deleted_at_ms', '0');

  if (iconBlob) {
    const ext =
      iconBlob.type === 'image/webp'
        ? 'webp'
        : iconBlob.type === 'image/svg+xml'
          ? 'svg'
          : 'png';
    form.append('icon_file', iconBlob, `favicon-${recordId}.${ext}`);
  }

  const endpoint = `${auth.serverUrl.replace(/\/+$/, '')}/api/collections/bookmarks/records`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${auth.token}`,
    },
    body: form,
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
