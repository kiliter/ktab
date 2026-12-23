import PocketBase from 'pocketbase';
import { PB_COLLECTIONS } from '@ktab/shared';
import type { PasskeyDevice, SecuritySettings, UserSession } from '../types';

function base64UrlToBuffer(base64Url: string): ArrayBuffer {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const base64 = padded + '='.repeat(padLen);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function getDefaultServerUrl(): string {
  if (typeof window !== 'undefined' && window.location.origin.startsWith('http')) {
    return window.location.origin;
  }
  return 'http://localhost:5178';
}

function normalizeServerUrl(serverUrl: string): string {
  return serverUrl.trim().replace(/\/+$/, '');
}

function formatNowTime(): string {
  return new Date().toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function detectLocalPlatformLabel(): string {
  const ua = navigator.userAgent;
  if (/Mac OS X|Macintosh/i.test(ua)) return 'WebAuthn · macOS / 扩展密码库';
  if (/iPhone|iPad/i.test(ua)) return 'WebAuthn · iOS / Face ID';
  if (/Windows/i.test(ua)) return 'WebAuthn · Windows Hello / 扩展';
  return 'WebAuthn 自动识别（AAGUID）';
}

function normalizeRole(role: unknown): 'admin' | 'member' {
  return role === 'admin' ? 'admin' : 'member';
}

function extractApiError(err: unknown, fallback: string): string {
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
    if (rec.status === 0) return '无法连接到 PocketBase 后端服务，请确认服务端已启动且地址正确';
    if (rec.message) return rec.message;
  }
  return fallback;
}

export interface AuthResult {
  session: UserSession;
  message: string;
}

export interface SystemStatusResult {
  initialized: boolean;
  allowSelfRegister: boolean;
  reachable: boolean;
}

export interface AdminUserItem {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'member';
  totp_enabled: boolean;
  created: string;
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
    const res = await fetch(`${base}/api/ktab/system/status`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) {
      return { initialized: true, allowSelfRegister: false, reachable: false };
    }
    const data = (await res.json()) as {
      initialized?: boolean;
      allowSelfRegister?: boolean;
    };
    return {
      initialized: Boolean(data.initialized),
      allowSelfRegister: Boolean(data.allowSelfRegister),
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

  const res = await fetch(`${base}/api/ktab/system/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: cleanEmail,
      password,
      name: cleanName,
    }),
  }).catch(() => {
    throw new Error('无法连接后端服务，请确认 PocketBase 容器正在运行');
  });

  if (!res.ok) {
    const errData = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(errData?.message || `初始化管理员失败 (HTTP ${res.status})`);
  }

  const data = (await res.json()) as {
    token: string;
    record: { id: string; email: string; name?: string; role?: string };
  };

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
 * Validates and refreshes the saved PocketBase auth token on startup; returns null if expired/invalid (401/403).
 */
export async function validateAndRefreshSession(
  session: UserSession
): Promise<{ valid: boolean; session?: UserSession }> {
  const base = normalizeServerUrl(session.serverUrl);
  if (!base || !session.token) return { valid: false };

  try {
    const pb = new PocketBase(base);
    pb.autoCancellation(false);
    pb.authStore.save(session.token, null);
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
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: number }).status)
        : 0;
    if (status === 401 || status === 403 || status === 404) {
      return { valid: false };
    }
    // Transient offline/network error: keep local-first cached session usable
    return { valid: true, session: { ...session, offlineMode: true } };
  }
}

/**
 * Admin-only: fetches all accounts in the system.
 */
export async function fetchAdminUsers(
  serverUrl: string,
  token: string
): Promise<AdminUserItem[]> {
  const base = normalizeServerUrl(serverUrl);
  const res = await fetch(`${base}/api/ktab/admin/users`, {
    method: 'GET',
    headers: { Authorization: token },
  });
  if (!res.ok) {
    const errData = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(errData?.message || `获取账号列表失败 (HTTP ${res.status})`);
  }
  const data = (await res.json()) as { users?: AdminUserItem[] };
  return Array.isArray(data.users) ? data.users : [];
}

/**
 * Admin-only: creates a new user account (public self-registration is disabled).
 */
export async function createAdminUser(
  serverUrl: string,
  token: string,
  input: { email: string; password: string; name?: string; role: 'admin' | 'member' }
): Promise<AdminUserItem> {
  const base = normalizeServerUrl(serverUrl);
  const res = await fetch(`${base}/api/ktab/admin/users`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: token,
    },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const errData = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(errData?.message || `创建账号失败 (HTTP ${res.status})`);
  }
  const data = (await res.json()) as { user: AdminUserItem };
  return data.user;
}

/**
 * Admin-only: deletes another user account.
 */
export async function deleteAdminUser(
  serverUrl: string,
  token: string,
  userId: string
): Promise<void> {
  const base = normalizeServerUrl(serverUrl);
  const res = await fetch(`${base}/api/ktab/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    headers: { Authorization: token },
  });
  if (!res.ok) {
    const errData = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(errData?.message || `删除账号失败 (HTTP ${res.status})`);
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

  const pb = new PocketBase(base);
  pb.autoCancellation(false);
  pb.authStore.save(token, null);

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

  const totpEnabled = Boolean(totpRecords.items[0]?.enabled);
  return { passkeys, totpEnabled };
}

/**
 * Deletes a registered Passkey record from PocketBase.
 */
export async function deletePasskeyRecord(
  serverUrl: string,
  token: string,
  passkeyId: string
): Promise<void> {
  const base = normalizeServerUrl(serverUrl);
  if (!base || !token) {
    throw new Error('请先登录账号');
  }
  const pb = new PocketBase(base);
  pb.autoCancellation(false);
  pb.authStore.save(token, null);
  await pb.collection(PB_COLLECTIONS.passkeys).delete(passkeyId);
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
  const res = await fetch(`${base}/api/ktab/auth/totp/disable`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: token,
    },
    body: JSON.stringify({ code: code || '' }),
  });
  if (!res.ok) {
    const errData = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(errData?.message || `关闭 TOTP 失败 (HTTP ${res.status})`);
  }
}

/**
 * Registers a new WebAuthn Passkey strictly against PocketBase `/api/ktab/auth/passkey/*`.
 * CRITICAL: NEVER sets `authenticatorSelection.authenticatorAttachment` so Bitwarden Chrome Extension,
 * 1Password, macOS Touch ID, iOS Face ID, Windows Hello, and YubiKey all work automatically!
 */
export async function registerPasskey(params: {
  serverUrl: string;
  token?: string;
  customName?: string;
  existingCount: number;
}): Promise<{ device: PasskeyDevice }> {
  const { serverUrl, token, customName, existingCount } = params;
  const base = normalizeServerUrl(serverUrl);

  if (!base || !token) {
    throw new Error('请先登录账号后再绑定 Passkey');
  }

  const webAuthnSupported =
    typeof window !== 'undefined' &&
    Boolean(window.PublicKeyCredential) &&
    Boolean(navigator.credentials?.create);

  if (!webAuthnSupported) {
    throw new Error('当前浏览器或访问协议不支持 WebAuthn Passkey（需要 HTTPS 或 localhost）');
  }

  const optRes = await fetch(`${base}/api/ktab/auth/passkey/options`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: token,
    },
    body: JSON.stringify({ mode: 'register' }),
  }).catch(() => {
    throw new Error('无法连接后端服务，请确认服务正在运行');
  });

  if (!optRes.ok) {
    const errData = (await optRes.json().catch(() => null)) as { message?: string } | null;
    throw new Error(errData?.message || `获取 Passkey 注册挑战失败 (HTTP ${optRes.status})`);
  }

  const rawOptions = (await optRes.json()) as {
    challenge: string;
    challengeToken?: string;
    rp: PublicKeyCredentialRpEntity;
    user: { id: string; name: string; displayName: string };
    pubKeyCredParams?: PublicKeyCredentialParameters[];
    timeout?: number;
    excludeCredentials?: Array<{ id: string; type: 'public-key' }>;
    authenticatorSelection?: {
      residentKey?: ResidentKeyRequirement;
      requireResidentKey?: boolean;
      userVerification?: UserVerificationRequirement;
    };
    attestation?: AttestationConveyancePreference;
  };

  const publicKey: PublicKeyCredentialCreationOptions = {
    challenge: base64UrlToBuffer(rawOptions.challenge),
    rp: rawOptions.rp,
    user: {
      id: base64UrlToBuffer(rawOptions.user.id),
      name: rawOptions.user.name,
      displayName: rawOptions.user.displayName,
    },
    pubKeyCredParams: rawOptions.pubKeyCredParams ?? [
      { type: 'public-key', alg: -7 },
      { type: 'public-key', alg: -257 },
    ],
    timeout: rawOptions.timeout ?? 60000,
    attestation: rawOptions.attestation ?? 'none',
    excludeCredentials: rawOptions.excludeCredentials?.map((c) => ({
      id: base64UrlToBuffer(c.id),
      type: 'public-key',
    })),
    authenticatorSelection: {
      residentKey: rawOptions.authenticatorSelection?.residentKey ?? 'preferred',
      userVerification: rawOptions.authenticatorSelection?.userVerification ?? 'preferred',
    },
  };

  let cred: PublicKeyCredential | null;
  try {
    cred = (await navigator.credentials.create({ publicKey })) as PublicKeyCredential | null;
  } catch (err) {
    if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'AbortError')) {
      throw new Error('已取消浏览器 Passkey 授权');
    }
    throw new Error(err instanceof Error ? err.message : '浏览器 WebAuthn 创建凭证失败');
  }

  if (!cred) {
    throw new Error('已取消 Passkey 绑定');
  }

  const attResp = cred.response as AuthenticatorAttestationResponse;
  const regRes = await fetch(`${base}/api/ktab/auth/passkey/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: token,
    },
    body: JSON.stringify({
      challengeToken: rawOptions.challengeToken,
      id: cred.id,
      rawId: bufferToBase64Url(cred.rawId),
      type: cred.type,
      name: customName?.trim() || '',
      response: {
        clientDataJSON: bufferToBase64Url(attResp.clientDataJSON),
        attestationObject: bufferToBase64Url(attResp.attestationObject),
        publicKey:
          typeof attResp.getPublicKey === 'function' && attResp.getPublicKey()
            ? bufferToBase64Url(attResp.getPublicKey()!)
            : undefined,
        transports:
          typeof attResp.getTransports === 'function' ? attResp.getTransports() : undefined,
      },
    }),
  });

  if (!regRes.ok) {
    const errData = (await regRes.json().catch(() => null)) as { message?: string } | null;
    throw new Error(errData?.message || `服务端保存 Passkey 失败 (HTTP ${regRes.status})`);
  }

  const data = (await regRes.json()) as {
    passkey?: {
      id: string;
      name?: string;
      platform?: string;
      aaguid?: string;
      created?: string;
    };
  };
  const pk = data.passkey;
  return {
    device: {
      id: pk?.id || cred.id,
      name: pk?.name || customName?.trim() || `Passkey #${existingCount + 1}`,
      platform: pk?.platform || detectLocalPlatformLabel(),
      aaguid: pk?.aaguid,
      addedAt: (pk?.created || new Date().toISOString()).slice(0, 10),
      lastUsed: '刚刚绑定',
    },
  };
}

/**
 * Authenticates via WebAuthn Passkey (`navigator.credentials.get`) strictly against PocketBase.
 */
export async function loginWithPasskey(params: {
  serverUrl: string;
  email: string;
  syncToExtension: boolean;
  fallbackDisplayName?: string;
}): Promise<AuthResult> {
  const { serverUrl, email, syncToExtension, fallbackDisplayName } = params;
  const base = normalizeServerUrl(serverUrl);
  const cleanEmail = email.trim();

  if (!base) throw new Error('请填写有效的服务地址');

  const webAuthnSupported =
    typeof window !== 'undefined' &&
    Boolean(window.PublicKeyCredential) &&
    Boolean(navigator.credentials?.get);

  if (!webAuthnSupported) throw new Error('当前浏览器不支持 WebAuthn Passkey');

  const optRes = await fetch(`${base}/api/ktab/auth/passkey/options`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'login', email: cleanEmail || undefined }),
  }).catch(() => {
    throw new Error('无法连接后端服务，请确认服务正在运行');
  });

  if (!optRes.ok) {
    const errData = (await optRes.json().catch(() => null)) as { message?: string } | null;
    throw new Error(errData?.message || `获取 Passkey 登录挑战失败 (HTTP ${optRes.status})`);
  }

  const rawOptions = (await optRes.json()) as {
    challenge: string;
    challengeToken?: string;
    rpId?: string;
    timeout?: number;
    userVerification?: UserVerificationRequirement;
    allowCredentials?: Array<{ id: string; type: 'public-key' }>;
  };

  const publicKey: PublicKeyCredentialRequestOptions = {
    challenge: base64UrlToBuffer(rawOptions.challenge),
    rpId: rawOptions.rpId,
    timeout: rawOptions.timeout ?? 60000,
    userVerification: rawOptions.userVerification ?? 'preferred',
    allowCredentials: rawOptions.allowCredentials?.map((c) => ({
      id: base64UrlToBuffer(c.id),
      type: 'public-key',
    })),
  };

  let assertion: PublicKeyCredential | null;
  try {
    assertion = (await navigator.credentials.get({ publicKey })) as PublicKeyCredential | null;
  } catch (err) {
    if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'AbortError')) {
      throw new Error('已取消浏览器 Passkey 验证');
    }
    throw new Error(err instanceof Error ? err.message : '浏览器 Passkey 验证失败');
  }

  if (!assertion) throw new Error('已取消 Passkey 登录');

  const resp = assertion.response as AuthenticatorAssertionResponse;
  const loginRes = await fetch(`${base}/api/ktab/auth/passkey/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      challengeToken: rawOptions.challengeToken,
      id: assertion.id,
      rawId: bufferToBase64Url(assertion.rawId),
      type: assertion.type,
      response: {
        clientDataJSON: bufferToBase64Url(resp.clientDataJSON),
        authenticatorData: bufferToBase64Url(resp.authenticatorData),
        signature: bufferToBase64Url(resp.signature),
        userHandle: resp.userHandle ? bufferToBase64Url(resp.userHandle) : undefined,
      },
    }),
  });

  if (!loginRes.ok) {
    const errData = (await loginRes.json().catch(() => null)) as { message?: string } | null;
    throw new Error(errData?.message || 'Passkey 验证失败，请确认此设备已绑定');
  }

  const data = (await loginRes.json()) as {
    token: string;
    record?: { id: string; email?: string; name?: string; role?: string };
  };
  const recordEmail = data.record?.email || cleanEmail;
  const baseName = recordEmail.split('@')[0] || 'User';
  return {
    session: {
      userId: data.record?.id,
      token: data.token,
      email: recordEmail,
      displayName:
        data.record?.name ||
        fallbackDisplayName ||
        baseName.charAt(0).toUpperCase() + baseName.slice(1),
      role: normalizeRole(data.record?.role),
      serverUrl: base,
      syncToExtension,
      authMethod: 'passkey',
      loggedInAt: formatNowTime(),
      offlineMode: false,
    },
    message: 'Passkey 验证通过 · 正在同步工作台...',
  };
}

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

  const res = await fetch(`${base}/api/ktab/auth/totp/setup`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: token,
    },
  }).catch(() => {
    throw new Error('无法连接后端服务，无法生成 TOTP 密钥');
  });

  if (!res.ok) {
    const errData = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(errData?.message || `生成 TOTP 密钥失败 (HTTP ${res.status})`);
  }

  const data = (await res.json()) as { secret: string; otpauthUrl?: string };
  if (!data.secret) {
    throw new Error('服务端未返回有效的 TOTP 密钥');
  }
  return {
    secret: data.secret,
    otpauthUrl:
      data.otpauthUrl || `otpauth://totp/ktab?secret=${data.secret}&issuer=ktab`,
  };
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
  const { serverUrl, code, email, token, mode, syncToExtension = true, fallbackDisplayName } = params;
  const base = normalizeServerUrl(serverUrl);
  const cleanCode = code.replace(/\D/g, '');
  if (cleanCode.length !== 6) {
    return { ok: false, message: '请输入完整的 6 位 TOTP 动态口令' };
  }
  if (!base) {
    return { ok: false, message: '请先填写服务地址' };
  }

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = token;
    const res = await fetch(`${base}/api/ktab/auth/totp/verify`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ code: cleanCode, email: email?.trim(), mode }),
    });

    if (!res.ok) {
      const err = (await res.json().catch(() => null)) as { message?: string } | null;
      return { ok: false, message: err?.message || `TOTP 校验失败 (HTTP ${res.status})` };
    }

    const data = (await res.json()) as {
      valid?: boolean;
      token?: string;
      record?: { id: string; email?: string; name?: string; role?: string };
    };
    if (data.valid === false) {
      return { ok: false, message: 'TOTP 动态口令无效或已过期' };
    }

    const cleanEmail = data.record?.email || email?.trim() || '';
    const baseName = cleanEmail.split('@')[0] || 'User';
    return {
      ok: true,
      message:
        mode === 'enroll'
          ? 'TOTP 验证器已绑定并启用'
          : mode === '2fa'
          ? 'TOTP 两步验证通过 · 欢迎回来'
          : 'TOTP 口令通过 · 正在同步工作台...',
      session:
        mode === 'enroll'
          ? undefined
          : {
              userId: data.record?.id,
              token: data.token || token,
              email: cleanEmail,
              displayName:
                data.record?.name ||
                fallbackDisplayName ||
                baseName.charAt(0).toUpperCase() + baseName.slice(1),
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
    const pb = new PocketBase(base);
    pb.autoCancellation(false);
    const authData = await pb.collection('users').authWithPassword(cleanEmail, password);
    const record = authData.record as unknown as {
      id: string;
      email?: string;
      name?: string;
      role?: string;
      totp_enabled?: boolean;
    };
    const recordEmail = record.email || cleanEmail;
    const baseName = recordEmail.split('@')[0] || 'User';

    return {
      session: {
        userId: record.id,
        token: authData.token,
        email: recordEmail,
        displayName:
          record.name ||
          fallbackDisplayName ||
          baseName.charAt(0).toUpperCase() + baseName.slice(1),
        role: normalizeRole(record.role),
        serverUrl: base,
        syncToExtension,
        authMethod: 'password',
        loggedInAt: formatNowTime(),
        offlineMode: false,
      },
      requiresTotp: Boolean(record.totp_enabled),
      message: '密码验证通过 · 正在进入工作台...',
    };
  } catch (err: unknown) {
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: number }).status)
        : 0;
    if (status === 400 || status === 401 || status === 403) {
      throw new Error('邮箱或密码不正确，请检查后重试');
    }
    throw new Error(extractApiError(err, '无法连接后端服务，请确认服务已运行'));
  }
}
