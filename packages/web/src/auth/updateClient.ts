/**
 * Admin-only Online OTA Update & Rollback API client for PocketBase `/api/ktab/admin/update/*`.
 */
import { ktabFetchJson, ktabRequestJson } from '../api/ktabHttpClient.ts';

export type UpdateChannel = 'stable' | 'beta';

export interface UpdateHistoryEntry {
  action: 'upgrade' | 'rollback';
  fromVersion: string;
  version: string;
  backupFile: string;
  at: string;
  ok: boolean;
  message: string;
}

export interface RemoteReleaseInfo {
  version: string;
  tag: string;
  publishedAt: string;
  notes: string;
  htmlUrl: string;
  assetUrl: string;
  assetSize: number;
  sha256: string;
}

export interface SystemUpdateConfig {
  repo: string;
  channel: UpdateChannel;
  autoCheck: boolean;
  githubProxy: string;
  hasGithubToken: boolean;
}

export interface SystemUpdateStatus {
  bootId: string;
  supervised: boolean;
  currentVersion: string;
  imageVersion: string;
  builtAt: string;
  commit: string;
  activeSource: 'image' | 'ota' | string;
  canRollback: boolean;
  previousVersion: string;
  lastSwitchResult: 'ok' | 'rolled_back' | string;
  failedVersion: string;
  lastSwitchError: string;
  lastSwitchAt: string;
  lastBackupFile: string;
  hasUpdate: boolean;
  config: SystemUpdateConfig;
  latest: RemoteReleaseInfo | null;
  lastCheckedAt: string;
  lastCheckedAtMs: number;
  lastStatus: 'idle' | 'ok' | 'error';
  lastMessage: string;
  history: UpdateHistoryEntry[];
}

export interface ApplyOrRollbackResponse {
  ok: boolean;
  restarting: boolean;
  previousBootId: string;
  fromVersion: string;
  targetVersion: string;
  backupFile: string;
  message: string;
}

const HINT_CACHE_KEY = 'ktab_admin_update_hint_v1';
const HINT_CACHE_TTL_MS = 10 * 60 * 1000;

export interface CachedUpdateHint {
  hasUpdate: boolean;
  latestVersion: string;
  checkedAtMs: number;
}

export function readCachedAdminUpdateHint(): CachedUpdateHint | null {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(HINT_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedUpdateHint;
    if (
      !parsed ||
      typeof parsed.checkedAtMs !== 'number' ||
      Date.now() - parsed.checkedAtMs > HINT_CACHE_TTL_MS
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeCachedAdminUpdateHint(status: SystemUpdateStatus): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    const payload: CachedUpdateHint = {
      hasUpdate: Boolean(status.hasUpdate),
      latestVersion: status.latest?.version || '',
      checkedAtMs: Date.now(),
    };
    sessionStorage.setItem(HINT_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }
}

export async function fetchSystemUpdateStatus(
  serverUrl: string,
  token: string
): Promise<SystemUpdateStatus> {
  const status = await ktabRequestJson<SystemUpdateStatus>(
    serverUrl,
    '/api/ktab/admin/update/status',
    '读取系统在线更新状态失败',
    { method: 'GET', token }
  );
  writeCachedAdminUpdateHint(status);
  return status;
}

export async function saveSystemUpdateConfig(
  serverUrl: string,
  token: string,
  payload: {
    repo: string;
    channel: UpdateChannel;
    autoCheck: boolean;
    githubProxy: string;
    githubToken?: string;
    clearGithubToken?: boolean;
  }
): Promise<{ message: string; status: SystemUpdateStatus }> {
  const { ok, status: httpStatus, data } = await ktabFetchJson<{
    message?: string;
    status?: SystemUpdateStatus;
  }>(serverUrl, '/api/ktab/admin/update/config', {
    method: 'POST',
    token,
    body: payload,
  });
  if (!ok || !data?.status) {
    throw new Error(data?.message || `保存更新配置失败 (HTTP ${httpStatus})`);
  }
  writeCachedAdminUpdateHint(data.status);
  return {
    message: data.message || '系统更新配置已保存',
    status: data.status,
  };
}

export async function checkSystemUpdate(
  serverUrl: string,
  token: string,
  draft?: {
    repo?: string;
    channel?: UpdateChannel;
    githubProxy?: string;
    githubToken?: string;
  }
): Promise<{
  ok: boolean;
  hasUpdate: boolean;
  message: string;
  status: SystemUpdateStatus;
}> {
  const { ok, status: httpStatus, data } = await ktabFetchJson<{
    ok?: boolean;
    hasUpdate?: boolean;
    message?: string;
    status?: SystemUpdateStatus;
  }>(serverUrl, '/api/ktab/admin/update/check', {
    method: 'POST',
    token,
    body: draft || {},
  });
  if (!ok || !data?.status) {
    throw new Error(data?.message || `检查 GitHub 更新失败 (HTTP ${httpStatus})`);
  }
  writeCachedAdminUpdateHint(data.status);
  return {
    ok: true,
    hasUpdate: Boolean(data.hasUpdate),
    message: data.message || '版本检查完成',
    status: data.status,
  };
}

export async function applySystemUpdate(
  serverUrl: string,
  token: string
): Promise<ApplyOrRollbackResponse> {
  const { ok, status: httpStatus, data } =
    await ktabFetchJson<Partial<ApplyOrRollbackResponse>>(
      serverUrl,
      '/api/ktab/admin/update/apply',
      {
        method: 'POST',
        token,
        body: {},
      }
    );
  if (!ok || !data?.ok) {
    throw new Error(data?.message || `执行在线更新失败 (HTTP ${httpStatus})`);
  }
  return {
    ok: true,
    restarting: Boolean(data.restarting),
    previousBootId: String(data.previousBootId || ''),
    fromVersion: String(data.fromVersion || ''),
    targetVersion: String(data.targetVersion || ''),
    backupFile: String(data.backupFile || ''),
    message: data.message || '正在热切换至新版本...',
  };
}

export async function rollbackSystemUpdate(
  serverUrl: string,
  token: string
): Promise<ApplyOrRollbackResponse> {
  const { ok, status: httpStatus, data } =
    await ktabFetchJson<Partial<ApplyOrRollbackResponse>>(
      serverUrl,
      '/api/ktab/admin/update/rollback',
      {
        method: 'POST',
        token,
        body: {},
      }
    );
  if (!ok || !data?.ok) {
    throw new Error(data?.message || `执行版本回滚失败 (HTTP ${httpStatus})`);
  }
  return {
    ok: true,
    restarting: Boolean(data.restarting),
    previousBootId: String(data.previousBootId || ''),
    fromVersion: String(data.fromVersion || ''),
    targetVersion: String(data.targetVersion || ''),
    backupFile: String(data.backupFile || ''),
    message: data.message || '正在热回滚至上一版本...',
  };
}
