import { PB_COLLECTIONS } from '@ktab/shared';
import {
  createAuthedPbClient,
  deriveUserDisplayName,
  extractApiError,
  formatNowTime,
  getDefaultServerUrl,
  getPbErrorStatus,
  ktabFetchJson,
  ktabRequestJson,
  normalizeRole,
  normalizeServerUrl,
} from '../api/ktabHttpClient';
import type { PasskeyDevice, SecuritySettings, UserSession } from '../types';

export interface AuthResult {
  session: UserSession;
  message: string;
}

export interface SystemStatusResult {
  initialized: boolean;
  allowSelfRegister: boolean;
  instanceId?: string;
  reachable: boolean;
}

/**
 * Checks whether the PocketBase backend has completed first-boot admin initialization.
 */
export async function fetchSystemStatus(serverUrl: string): Promise<SystemStatusResult> {
  const base = normalizeServerUrl(serverUrl || getDefaultServerUrl());
  if (!base) {
    return { initialized: true, allowSelfRegister: false, reachable: false };
  }
  try {
    const { ok, data } = await ktabFetchJson<{
      initialized?: boolean;
      allowSelfRegister?: boolean;
      instanceId?: string;
    }>(base, '/api/ktab/system/status', {
      method: 'GET',
      cache: 'no-store',
    });
    if (!ok || !data) {
      return { initialized: true, allowSelfRegister: false, reachable: false };
    }
    return {
      initialized: Boolean(data.initialized),
      allowSelfRegister: Boolean(data.allowSelfRegister),
      instanceId:
        typeof data.instanceId === 'string' && data.instanceId ? data.instanceId : undefined,
      reachable: true,
    };
  } catch {
    return { initialized: true, allowSelfRegister: false, reachable: false };
  }
}

/**
 * First-boot admin creation endpoint (POST /api/ktab/system/setup).
 * Permanently returns 403 once any user exists in PocketBase.
 */
export async function initializeAdminAccount(params: {
  serverUrl: string;
  email: string;
  password: string;
  displayName?: string;
  syncToExtension: boolean;
}): Promise<AuthResult> {
  const { serverUrl, email, password, displayName, syncToExtension } = params;
  const base = normalizeServerUrl(serverUrl);
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = displayName?.trim() || cleanEmail.split('@')[0] || 'Admin';

  if (!base) throw new Error('请填写有效的服务地址');
  if (password.length < 8) throw new Error('管理员密码至少需要 8 位字符');

  const data = await ktabRequestJson<{
    token: string;
    record: { id: string; email: string; name?: string; role?: string };
  }>(base, '/api/ktab/system/setup', '初始化管理员失败', {
    method: 'POST',
    body: {
      email: cleanEmail,
      password,
      name: cleanName,
    },
    networkErrorMessage: '无法连接后端服务，请确认 PocketBase 容器正在运行',
  });

  return {
    session: {
      userId: data.record.id,
      token: data.token,
      email: data.record.email || cleanEmail,
      displayName: data.record.name || cleanName,
      role: 'admin',
      serverUrl: base,
      syncToExtension,
      authMethod: 'password',
      loggedInAt: formatNowTime(),
      offlineMode: false,
    },
    message: '系统管理员初始化完成 · 正在进入工作台...',
  };
}

/**
 * Validates and refreshes the saved PocketBase auth token on startup; returns valid=false if expired (401/403).
 */
export async function validateAndRefreshSession(
  session: UserSession
): Promise<{ valid: boolean; session?: UserSession }> {
  const base = normalizeServerUrl(session.serverUrl);
  if (!base || !session.token) return { valid: false };

  try {
    const pb = createAuthedPbClient(base, session.token);
    const refreshed = await pb.collection('users').authRefresh();
    const record = refreshed.record as unknown as {
      id: string;
      email?: string;
      name?: string;
      role?: string;
    };
    return {
      valid: true,
      session: {
        ...session,
        userId: record.id || session.userId,
        token: refreshed.token || session.token,
        email: record.email || session.email,
        displayName: record.name || session.displayName,
        role: normalizeRole(record.role),
        offlineMode: false,
      },
    };
  } catch (err: unknown) {
    const status = getPbErrorStatus(err);
    if (status === 401 || status === 403 || status === 404) {
      return { valid: false };
    }
    return { valid: true, session: { ...session, offlineMode: true } };
  }
}

/**
 * Fetches real Passkey devices and TOTP 2FA status from PocketBase collections.
 */
export async function fetchAccountSecurity(
  serverUrl: string,
  token: string
): Promise<SecuritySettings> {
  const base = normalizeServerUrl(serverUrl);
  if (!base || !token) {
    return { passkeys: [], totpEnabled: false };
  }

  const pb = createAuthedPbClient(base, token);
  const [passkeyRecords, totpRecords] = await Promise.all([
    pb.collection(PB_COLLECTIONS.passkeys).getFullList({ sort: '-created' }).catch(() => []),
    pb.collection(PB_COLLECTIONS.totpSecrets).getList(1, 1).catch(() => ({ items: [] })),
  ]);

  const passkeys: PasskeyDevice[] = passkeyRecords.map((rec) => ({
    id: rec.id,
    name: String(rec.name || 'Passkey 通行密钥'),
    platform: String(rec.platform || 'WebAuthn 自动识别（AAGUID）'),
    aaguid: typeof rec.aaguid === 'string' && rec.aaguid ? rec.aaguid : undefined,
    addedAt: String(rec.created || '').slice(0, 10) || '-',
    lastUsed:
      String(rec.last_used_at || rec.created || '')
        .slice(0, 16)
        .replace('T', ' ') || '尚未记录',
  }));

  return {
    passkeys,
    totpEnabled: Boolean(totpRecords.items[0]?.enabled),
  };
}

/**
 * Standard PocketBase `authWithPassword` login strictly against real backend.
 */
export async function loginWithPassword(params: {
  serverUrl: string;
  email: string;
  password: string;
  syncToExtension: boolean;
  fallbackDisplayName?: string;
}): Promise<{
  session: UserSession;
  requiresTotp: boolean;
  message: string;
}> {
  const { serverUrl, email, password, syncToExtension, fallbackDisplayName } = params;
  const base = normalizeServerUrl(serverUrl);
  const cleanEmail = email.trim();

  if (!base) throw new Error('请填写有效的服务地址');

  try {
    const pb = createAuthedPbClient(base);
    const authData = await pb.collection('users').authWithPassword(cleanEmail, password);
    const record = authData.record as unknown as {
      id: string;
      email?: string;
      name?: string;
      role?: string;
      totp_enabled?: boolean;
    };
    const recordEmail = record.email || cleanEmail;

    return {
      session: {
        userId: record.id,
        token: authData.token,
        email: recordEmail,
        displayName: deriveUserDisplayName(recordEmail, record.name, fallbackDisplayName),
        role: normalizeRole(record.role),
        serverUrl: base,
        syncToExtension,
        authMethod: 'password',
        loggedInAt: formatNowTime(),
        offlineMode: false,
      },
      requiresTotp: Boolean(record.totp_enabled),
      message: record.totp_enabled
        ? '密码验证通过 · 请输入 6 位 TOTP 两步验证码'
        : '登录成功 · 正在同步 PocketBase 工作台...',
    };
  } catch (err) {
    throw new Error(extractApiError(err, '邮箱或密码错误，请重试'));
  }
}
