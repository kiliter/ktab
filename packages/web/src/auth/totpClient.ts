import {
  deriveUserDisplayName,
  formatNowTime,
  ktabFetchJson,
  ktabRequestJson,
  normalizeRole,
  normalizeServerUrl,
} from '../api/ktabHttpClient';
import type { UserSession } from '../types';

/**
 * Initiates real TOTP setup strictly against PocketBase `/api/ktab/auth/totp/setup`.
 */
export async function setupTotpSecret(
  serverUrl: string,
  token?: string
): Promise<{ secret: string; otpauthUrl: string }> {
  const base = normalizeServerUrl(serverUrl);
  if (!base || !token) {
    throw new Error('请先登录账号后再配置 TOTP 验证器');
  }

  const data = await ktabRequestJson<{ secret: string; otpauthUrl?: string }>(
    base,
    '/api/ktab/auth/totp/setup',
    '生成 TOTP 密钥失败',
    {
      method: 'POST',
      token,
      networkErrorMessage: '无法连接后端服务，无法生成 TOTP 密钥',
    }
  );

  if (!data.secret) {
    throw new Error('服务端未返回有效的 TOTP 密钥');
  }
  return {
    secret: data.secret,
    otpauthUrl: data.otpauthUrl || `otpauth://totp/ktab?secret=${data.secret}&issuer=ktab`,
  };
}

/**
 * Disables TOTP 2FA on PocketBase via `/api/ktab/auth/totp/disable`.
 */
export async function disableTotpOnServer(
  serverUrl: string,
  token: string,
  code?: string
): Promise<void> {
  const base = normalizeServerUrl(serverUrl);
  if (!base || !token) {
    throw new Error('请先登录账号');
  }
  await ktabRequestJson<Record<string, unknown>>(
    base,
    '/api/ktab/auth/totp/disable',
    '关闭 TOTP 失败',
    {
      method: 'POST',
      token,
      body: { code: code || '' },
    }
  );
}

/**
 * Verifies a 6-digit TOTP code strictly against PocketBase `/api/ktab/auth/totp/verify`.
 */
export async function verifyTotpCode(params: {
  serverUrl: string;
  code: string;
  email?: string;
  token?: string;
  mode: 'login' | 'enroll' | '2fa';
  syncToExtension?: boolean;
  fallbackDisplayName?: string;
}): Promise<{ ok: boolean; session?: UserSession; message: string }> {
  const {
    serverUrl,
    code,
    email,
    token,
    mode,
    syncToExtension = true,
    fallbackDisplayName,
  } = params;
  const base = normalizeServerUrl(serverUrl);
  const cleanCode = code.replace(/\D/g, '');
  if (cleanCode.length !== 6) {
    return { ok: false, message: '请输入完整的 6 位 TOTP 动态口令' };
  }
  if (!base) {
    return { ok: false, message: '请先填写服务地址' };
  }

  try {
    const { ok, status, data } = await ktabFetchJson<{
      valid?: boolean;
      token?: string;
      message?: string;
      record?: { id: string; email?: string; name?: string; role?: string };
    }>(base, '/api/ktab/auth/totp/verify', {
      method: 'POST',
      token,
      body: { code: cleanCode, email: email?.trim(), mode },
    });

    if (!ok) {
      return {
        ok: false,
        message: data?.message || `TOTP 校验失败 (HTTP ${status})`,
      };
    }

    if (!data || data.valid === false) {
      return { ok: false, message: 'TOTP 动态口令无效或已过期' };
    }

    const cleanEmail = data.record?.email || email?.trim() || '';
    return {
      ok: true,
      message:
        mode === 'enroll'
          ? 'TOTP 验证器已绑定并启用'
          : mode === '2fa'
          ? 'TOTP 两步验证通过 · 欢迎回来'
          : 'TOTP 验证通过 · 正在同步工作台...',
      session:
        mode === 'enroll'
          ? undefined
          : {
              userId: data.record?.id,
              token: data.token || token,
              email: cleanEmail,
              displayName: deriveUserDisplayName(
                cleanEmail,
                data.record?.name,
                fallbackDisplayName
              ),
              role: normalizeRole(data.record?.role),
              serverUrl: base,
              syncToExtension,
              authMethod: mode === '2fa' ? 'password+totp' : 'totp',
              loggedInAt: formatNowTime(),
              offlineMode: false,
            },
    };
  } catch {
    return {
      ok: false,
      message: '无法连接后端服务，请确认服务端已启动',
    };
  }
}
