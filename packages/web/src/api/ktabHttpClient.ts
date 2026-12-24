import PocketBase from 'pocketbase';
import { normalizeBaseUrl } from '@ktab/shared';

export function getDefaultServerUrl(): string {
  if (typeof window !== 'undefined' && window.location.origin.startsWith('http')) {
    return window.location.origin;
  }
  return 'http://localhost:5178';
}

export function normalizeServerUrl(serverUrl: string): string {
  const trimmed = serverUrl.trim();
  if (!trimmed) return '';
  return normalizeBaseUrl(trimmed) ?? trimmed.replace(/\/+$/, '');
}

export function formatNowTime(): string {
  return new Date().toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function normalizeRole(role: unknown): 'admin' | 'member' {
  return role === 'admin' ? 'admin' : 'member';
}

export function deriveUserDisplayName(
  email: string,
  name?: string,
  fallback?: string
): string {
  if (name && name.trim()) return name.trim();
  if (fallback && fallback.trim()) return fallback.trim();
  const baseName = email.split('@')[0] || 'User';
  return baseName.charAt(0).toUpperCase() + baseName.slice(1);
}

export function getPbErrorStatus(err: unknown): number {
  if (typeof err === 'object' && err !== null && 'status' in err) {
    return Number((err as { status?: number }).status) || 0;
  }
  return 0;
}

export function extractApiError(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const rec = err as {
      status?: number;
      message?: string;
      response?: { message?: string; data?: Record<string, { message?: string }> };
    };
    const fieldErrors = rec.response?.data
      ? Object.entries(rec.response.data)
          .map(([k, v]) => (v?.message ? `${k}: ${v.message}` : ''))
          .filter(Boolean)
      : [];
    if (fieldErrors.length > 0) return fieldErrors.join('；');
    if (rec.response?.message) return rec.response.message;
    if (rec.status === 0) {
      return '无法连接到 PocketBase 后端服务，请确认服务端已启动且地址正确';
    }
    if (rec.message) return rec.message;
  }
  return fallback;
}

export function createAuthedPbClient(
  serverUrl: string,
  token?: string | null,
  userRecord?: { id: string; email?: string } | null
): PocketBase {
  const pb = new PocketBase(normalizeServerUrl(serverUrl));
  pb.autoCancellation(false);
  if (token) {
    pb.authStore.save(
      token,
      userRecord
        ? {
            id: userRecord.id,
            collectionId: '_pb_users_auth_',
            collectionName: 'users',
            email: userRecord.email ?? '',
          }
        : null
    );
  }
  return pb;
}

export interface KtabJsonRequestOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  token?: string | null;
  body?: unknown;
  timeoutMs?: number;
  cache?: RequestCache;
  networkErrorMessage?: string;
}

export async function ktabFetchJson<T>(
  serverUrl: string,
  path: string,
  options: KtabJsonRequestOptions = {}
): Promise<{ ok: boolean; status: number; data: T | null }> {
  const base = normalizeServerUrl(serverUrl);
  const headers: Record<string, string> = {};
  if (options.token) {
    headers.Authorization = options.token;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let controller: AbortController | undefined;
  let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
  if (options.timeoutMs && options.timeoutMs > 0) {
    controller = new AbortController();
    timer = globalThis.setTimeout(() => controller?.abort(), options.timeoutMs);
  }

  try {
    const res = await fetch(`${base}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: options.cache,
      signal: controller?.signal,
    });
    const data = (await res.json().catch(() => null)) as T | null;
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    if (options.networkErrorMessage) {
      throw new Error(options.networkErrorMessage);
    }
    throw err;
  } finally {
    if (timer !== undefined) globalThis.clearTimeout(timer);
  }
}

export async function ktabRequestJson<T>(
  serverUrl: string,
  path: string,
  fallbackError: string,
  options: KtabJsonRequestOptions = {}
): Promise<T> {
  const { ok, status, data } = await ktabFetchJson<T & { message?: string }>(
    serverUrl,
    path,
    options
  );
  if (!ok || !data) {
    const msg =
      data && typeof data === 'object' && 'message' in data && typeof data.message === 'string'
        ? data.message
        : `${fallbackError} (HTTP ${status})`;
    throw new Error(msg);
  }
  return data;
}
