/**
 * Admin-only SQLite -> WebDAV backup API client for PocketBase `/api/ktab/admin/webdav/*`.
 */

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

function normalizeBase(serverUrl: string): string {
  return serverUrl.trim().replace(/\/+$/, '');
}

export async function fetchWebdavConfig(
  serverUrl: string,
  token: string
): Promise<WebdavBackupConfig> {
  const res = await fetch(`${normalizeBase(serverUrl)}/api/ktab/admin/webdav/config`, {
    method: 'GET',
    headers: { Authorization: token },
  });
  const data = (await res.json().catch(() => null)) as
    | (WebdavBackupConfig & { message?: string })
    | null;
  if (!res.ok || !data) {
    throw new Error(data?.message || `读取 WebDAV 配置失败 (HTTP ${res.status})`);
  }
  return data;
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
  const res = await fetch(`${normalizeBase(serverUrl)}/api/ktab/admin/webdav/config`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: token,
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => null)) as {
    message?: string;
    config?: WebdavBackupConfig;
  } | null;
  if (!res.ok || !data?.config) {
    throw new Error(data?.message || `保存 WebDAV 配置失败 (HTTP ${res.status})`);
  }
  return { message: data.message || '配置已保存', config: data.config };
}

export async function testWebdavConnection(
  serverUrl: string,
  token: string,
  draft: { url: string; username: string; password?: string }
): Promise<{ ok: boolean; httpCode: number; message: string }> {
  const res = await fetch(`${normalizeBase(serverUrl)}/api/ktab/admin/webdav/test`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: token,
    },
    body: JSON.stringify(draft),
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    httpCode?: number;
    message?: string;
  } | null;
  if (!data) {
    throw new Error(`测试请求失败 (HTTP ${res.status})`);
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
  const res = await fetch(`${normalizeBase(serverUrl)}/api/ktab/admin/webdav/backup`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: token,
    },
    body: JSON.stringify({}),
  });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    fileName?: string;
    sizeBytes?: number;
    message?: string;
    config?: WebdavBackupConfig;
  } | null;
  if (!data) {
    throw new Error(`触发 SQLite WebDAV 备份失败 (HTTP ${res.status})`);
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
  const res = await fetch(`${normalizeBase(serverUrl)}/api/ktab/admin/sqlite/download`, {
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
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = fileName;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  return fileName;
}
