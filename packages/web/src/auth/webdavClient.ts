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
