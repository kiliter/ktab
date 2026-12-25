/**
 * Admin-only SQLite -> WebDAV backup API client for PocketBase `/api/ktab/admin/webdav/*`.
 */
import {
  ktabFetchJson,
  ktabRequestJson,
  normalizeServerUrl,
} from '../api/ktabHttpClient.ts';
import { triggerBlobDownload } from '../utils/browserIo.ts';

export interface WebdavBackupHistoryEntry {
  fileName: string;
  sizeBytes: number;
  remoteUrl: string;
  at: string;
  ok: boolean;
  message: string;
}

export interface WebdavBackupConfig {
  enabled: boolean;
  url: string;
  username: string;
  hasPassword: boolean;
  remoteDir: string;
  autoIntervalHours: number;
  keepLocalCount: number;
  lastBackupAt: string;
  lastBackupAtMs: number;
  lastBackupFile: string;
  lastBackupSize: number;
  lastStatus: 'idle' | 'ok' | 'error';
  lastMessage: string;
  history: WebdavBackupHistoryEntry[];
  dbSizeBytes: number;
}

export async function fetchWebdavConfig(
  serverUrl: string,
  token: string
): Promise<WebdavBackupConfig> {
  return ktabRequestJson<WebdavBackupConfig>(
    serverUrl,
    '/api/ktab/admin/webdav/config',
    '读取 WebDAV 配置失败',
    { method: 'GET', token }
  );
}

export async function saveWebdavConfig(
  serverUrl: string,
  token: string,
  payload: {
    enabled: boolean;
    url: string;
    username: string;
    password?: string;
    remoteDir: string;
    autoIntervalHours: number;
    keepLocalCount: number;
  }
): Promise<{ message: string; config: WebdavBackupConfig }> {
  const { ok, status, data } = await ktabFetchJson<{
    message?: string;
    config?: WebdavBackupConfig;
  }>(serverUrl, '/api/ktab/admin/webdav/config', {
    method: 'POST',
    token,
    body: payload,
  });
  if (!ok || !data?.config) {
    throw new Error(data?.message || `保存 WebDAV 配置失败 (HTTP ${status})`);
  }
  return { message: data.message || '配置已保存', config: data.config };
}

export async function testWebdavConnection(
  serverUrl: string,
  token: string,
  draft: { url: string; username: string; password?: string }
): Promise<{ ok: boolean; httpCode: number; message: string }> {
  const { status, data } = await ktabFetchJson<{
    ok?: boolean;
    httpCode?: number;
    message?: string;
  }>(serverUrl, '/api/ktab/admin/webdav/test', {
    method: 'POST',
    token,
    body: draft,
  });
  if (!data) {
    throw new Error(`测试请求失败 (HTTP ${status})`);
  }
  return {
    ok: Boolean(data.ok),
    httpCode: Number(data.httpCode || 0),
    message: data.message || (data.ok ? '连接成功' : '连接失败'),
  };
}

export async function triggerWebdavBackup(
  serverUrl: string,
  token: string
): Promise<{
  ok: boolean;
  fileName?: string;
  sizeBytes?: number;
  message: string;
  config?: WebdavBackupConfig;
}> {
  const { status, data } = await ktabFetchJson<{
    ok?: boolean;
    fileName?: string;
    sizeBytes?: number;
    message?: string;
    config?: WebdavBackupConfig;
  }>(serverUrl, '/api/ktab/admin/webdav/backup', {
    method: 'POST',
    token,
    body: {},
  });
  if (!data) {
    throw new Error(`触发 SQLite WebDAV 备份失败 (HTTP ${status})`);
  }
  return {
    ok: Boolean(data.ok),
    fileName: data.fileName,
    sizeBytes: data.sizeBytes,
    message: data.message || (data.ok ? '备份成功' : '备份失败'),
    config: data.config,
  };
}

export interface WebdavRemoteBackupItem {
  fileName: string;
  sizeBytes: number;
  lastModified: string;
  lastModifiedMs: number;
  isKtabBackup: boolean;
}

export interface WebdavDraftCredentials {
  url?: string;
  username?: string;
  password?: string;
  remoteDir?: string;
}

export interface WebdavRestoreResult {
  ok: boolean;
  fileName: string;
  restoredSizeBytes?: number;
  preRestoreBackup?: string;
  previousInstanceId?: string;
  restarting: boolean;
  networkDisconnected?: boolean;
  message: string;
}

export async function listWebdavBackups(
  serverUrl: string,
  token: string,
  draft?: WebdavDraftCredentials
): Promise<{
  ok: boolean;
  httpCode?: number;
  remoteDir?: string;
  backups: WebdavRemoteBackupItem[];
  message: string;
}> {
  const { status, data } = await ktabFetchJson<{
    ok?: boolean;
    httpCode?: number;
    remoteDir?: string;
    backups?: WebdavRemoteBackupItem[];
    message?: string;
  }>(serverUrl, '/api/ktab/admin/webdav/backups', {
    method: 'POST',
    token,
    body: draft || {},
  });
  if (!data) {
    throw new Error(`读取 WebDAV 备份列表失败 (HTTP ${status})`);
  }
  return {
    ok: Boolean(data.ok),
    httpCode: typeof data.httpCode === 'number' ? data.httpCode : undefined,
    remoteDir: data.remoteDir,
    backups: Array.isArray(data.backups) ? data.backups : [],
    message: data.message || (data.ok ? '已加载 WebDAV 备份列表' : '读取备份列表失败'),
  };
}

export async function restoreWebdavBackup(
  serverUrl: string,
  token: string,
  payload: { fileName: string } & WebdavDraftCredentials
): Promise<WebdavRestoreResult> {
  const endpoint = `${normalizeServerUrl(serverUrl)}/api/ktab/admin/webdav/restore`;
  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: token,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // PocketBase restoreBackup() 调用 execve 原地替换进程时可能中断当前 HTTP 连接；
    // 返回 networkDisconnected: true，调用方必须比对新旧 instanceId 变化后才认定恢复成功（防断网误清库）。
    return {
      ok: true,
      fileName: payload.fileName,
      restarting: true,
      networkDisconnected: true,
      message: `正在确认服务端从 ${payload.fileName} 完成进程重启...`,
    };
  }

  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    fileName?: string;
    restoredSizeBytes?: number;
    preRestoreBackup?: string;
    previousInstanceId?: string;
    restarting?: boolean;
    message?: string;
  } | null;

  if (!res.ok || !data?.ok) {
    throw new Error(data?.message || `从 WebDAV 恢复备份失败 (HTTP ${res.status})`);
  }

  return {
    ok: true,
    fileName: data.fileName || payload.fileName,
    restoredSizeBytes: data.restoredSizeBytes,
    preRestoreBackup: data.preRestoreBackup,
    previousInstanceId:
      typeof data.previousInstanceId === 'string' && data.previousInstanceId
        ? data.previousInstanceId
        : undefined,
    restarting: data.restarting !== false,
    networkDisconnected: false,
    message: data.message || `已从 ${payload.fileName} 恢复数据库，正在等待服务重启...`,
  };
}

/**
 * 探测服务端当前进程内存代际 ID（/api/ktab/system/status -> instanceId）。
 * 遵循 PIT-33：恢复重启期间必须比对 instanceId 发生真实变化，严禁仅凭裸 /api/health 200 判定重启完成。
 */
export async function probeServerInstanceId(serverUrl: string): Promise<string | null> {
  try {
    const { ok, data } = await ktabFetchJson<{ instanceId?: string }>(
      serverUrl,
      '/api/ktab/system/status',
      {
        method: 'GET',
        cache: 'no-store',
      }
    );
    if (!ok || !data || typeof data.instanceId !== 'string' || !data.instanceId) {
      return null;
    }
    return data.instanceId;
  } catch {
    return null;
  }
}

export async function downloadSqliteBackup(
  serverUrl: string,
  token: string
): Promise<string> {
  const res = await fetch(`${normalizeServerUrl(serverUrl)}/api/ktab/admin/sqlite/download`, {
    method: 'POST',
    headers: { Authorization: token },
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(err?.message || `下载 SQLite 备份失败 (HTTP ${res.status})`);
  }
  const cd = res.headers.get('Content-Disposition') || '';
  const match = cd.match(/filename="?([^";]+)"?/i);
  const fileName = match?.[1] || `ktab-sqlite-${Date.now()}.zip`;
  const blob = await res.blob();
  triggerBlobDownload(blob, fileName);
  return fileName;
}
