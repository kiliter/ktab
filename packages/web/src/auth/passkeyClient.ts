import {
  PB_COLLECTIONS,
  base64UrlToBytes,
  bytesToBase64Url,
} from '@ktab/shared';
import {
  createAuthedPbClient,
  deriveUserDisplayName,
  formatNowTime,
  ktabRequestJson,
  normalizeRole,
  normalizeServerUrl,
} from '../api/ktabHttpClient';
import { isRunningInExtensionHost } from '../bridge/extensionBridge';
import type { PasskeyDevice } from '../types';
import {
  formatWebAuthnBrowserError,
  getWebAuthnDomainError,
} from './passkeyDomain';
import {
  openPasskeyTopLevelPopup,
  readPasskeyPopupQuery,
} from './passkeyPopupBridge';
import type { AuthResult } from './sessionClient';

function readCurrentLocationMeta(): {
  hostname: string;
  port: string;
  protocol: string;
} {
  if (typeof window === 'undefined') {
    return { hostname: '', port: '', protocol: '' };
  }
  return {
    hostname: window.location.hostname || '',
    port: window.location.port || '',
    protocol: window.location.protocol || '',
  };
}

function base64UrlToBuffer(base64Url: string): ArrayBuffer {
  const bytes = base64UrlToBytes(base64Url);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function detectLocalPlatformLabel(): string {
  const ua = navigator.userAgent;
  if (/Mac OS X|Macintosh/i.test(ua)) return 'WebAuthn · macOS / 扩展密码库';
  if (/iPhone|iPad/i.test(ua)) return 'WebAuthn · iOS / Face ID';
  if (/Windows/i.test(ua)) return 'WebAuthn · Windows Hello / 扩展';
  return 'WebAuthn 自动识别（AAGUID）';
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
  const pb = createAuthedPbClient(base, token);
  await pb.collection(PB_COLLECTIONS.passkeys).delete(passkeyId);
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
  forceInCurrentWindow?: boolean;
}): Promise<{ device: PasskeyDevice }> {
  const {
    serverUrl,
    token,
    customName,
    existingCount,
    forceInCurrentWindow = false,
  } = params;
  const base = normalizeServerUrl(serverUrl);

  if (!base || !token) {
    throw new Error('请先登录账号后再绑定 Passkey');
  }

  // 在 Chrome 扩展新标签页（chrome-extension:// 顶层 iframe）内自动弹出独立顶层同源小窗，使 Bitwarden 等扩展可正常注入接管
  if (!forceInCurrentWindow && isRunningInExtensionHost() && !readPasskeyPopupQuery()) {
    return openPasskeyTopLevelPopup({
      mode: 'register',
      serverUrl: base,
      token,
      customName,
      existingCount,
    });
  }

  const webAuthnSupported =
    typeof window !== 'undefined' &&
    Boolean(window.PublicKeyCredential) &&
    Boolean(navigator.credentials?.create);

  if (!webAuthnSupported) {
    throw new Error('当前浏览器或访问协议不支持 WebAuthn Passkey（需要 HTTPS 或 localhost）');
  }

  const loc = readCurrentLocationMeta();
  const preflightDomainErr = getWebAuthnDomainError(loc);
  if (preflightDomainErr) {
    throw new Error(preflightDomainErr);
  }

  const rawOptions = await ktabRequestJson<{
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
  }>(base, '/api/ktab/auth/passkey/options', '获取 Passkey 注册挑战失败', {
    method: 'POST',
    token,
    body: { mode: 'register' },
    networkErrorMessage: '无法连接后端服务，请确认服务正在运行',
  });

  const rpDomainErr = getWebAuthnDomainError({
    ...loc,
    rpId: rawOptions.rp?.id,
  });
  if (rpDomainErr) {
    throw new Error(rpDomainErr);
  }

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
    throw new Error(
      formatWebAuthnBrowserError(err, {
        action: 'register',
        ...loc,
        rpId: rawOptions.rp?.id,
      })
    );
  }

  if (!cred) {
    throw new Error('已取消 Passkey 绑定');
  }

  const attResp = cred.response as AuthenticatorAttestationResponse;
  const spkiKey =
    typeof attResp.getPublicKey === 'function' ? attResp.getPublicKey() : null;

  const data = await ktabRequestJson<{
    passkey?: {
      id: string;
      name?: string;
      platform?: string;
      aaguid?: string;
      created?: string;
    };
  }>(base, '/api/ktab/auth/passkey/register', '服务端保存 Passkey 失败', {
    method: 'POST',
    token,
    body: {
      challengeToken: rawOptions.challengeToken,
      id: cred.id,
      rawId: bytesToBase64Url(cred.rawId),
      type: cred.type,
      name: customName?.trim() || '',
      response: {
        clientDataJSON: bytesToBase64Url(attResp.clientDataJSON),
        attestationObject: bytesToBase64Url(attResp.attestationObject),
        publicKey: spkiKey ? bytesToBase64Url(spkiKey) : undefined,
        transports:
          typeof attResp.getTransports === 'function' ? attResp.getTransports() : undefined,
      },
    },
  });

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
  forceInCurrentWindow?: boolean;
}): Promise<AuthResult> {
  const {
    serverUrl,
    email,
    syncToExtension,
    fallbackDisplayName,
    forceInCurrentWindow = false,
  } = params;
  const base = normalizeServerUrl(serverUrl);
  const cleanEmail = email.trim();

  if (!base) throw new Error('请填写有效的服务地址');

  // 在 Chrome 扩展新标签页（chrome-extension:// 顶层 iframe）内自动弹出独立顶层同源小窗，使 Bitwarden 等扩展可正常注入接管
  if (!forceInCurrentWindow && isRunningInExtensionHost() && !readPasskeyPopupQuery()) {
    return openPasskeyTopLevelPopup({
      mode: 'login',
      serverUrl: base,
      email: cleanEmail,
      syncToExtension,
      fallbackDisplayName,
    });
  }

  const webAuthnSupported =
    typeof window !== 'undefined' &&
    Boolean(window.PublicKeyCredential) &&
    Boolean(navigator.credentials?.get);

  if (!webAuthnSupported) throw new Error('当前浏览器不支持 WebAuthn Passkey');

  const loc = readCurrentLocationMeta();
  const preflightDomainErr = getWebAuthnDomainError(loc);
  if (preflightDomainErr) {
    throw new Error(preflightDomainErr);
  }

  const rawOptions = await ktabRequestJson<{
    challenge: string;
    challengeToken?: string;
    rpId?: string;
    timeout?: number;
    userVerification?: UserVerificationRequirement;
    allowCredentials?: Array<{ id: string; type: 'public-key' }>;
  }>(base, '/api/ktab/auth/passkey/options', '获取 Passkey 登录挑战失败', {
    method: 'POST',
    body: { mode: 'login', email: cleanEmail || undefined },
    networkErrorMessage: '无法连接后端服务，请确认服务正在运行',
  });

  const rpDomainErr = getWebAuthnDomainError({
    ...loc,
    rpId: rawOptions.rpId,
  });
  if (rpDomainErr) {
    throw new Error(rpDomainErr);
  }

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
    throw new Error(
      formatWebAuthnBrowserError(err, {
        action: 'login',
        ...loc,
        rpId: rawOptions.rpId,
      })
    );
  }

  if (!assertion) throw new Error('已取消 Passkey 登录');

  const resp = assertion.response as AuthenticatorAssertionResponse;
  const data = await ktabRequestJson<{
    token: string;
    record?: { id: string; email?: string; name?: string; role?: string };
  }>(base, '/api/ktab/auth/passkey/login', 'Passkey 验证失败，请确认此设备已绑定', {
    method: 'POST',
    body: {
      challengeToken: rawOptions.challengeToken,
      id: assertion.id,
      rawId: bytesToBase64Url(assertion.rawId),
      type: assertion.type,
      response: {
        clientDataJSON: bytesToBase64Url(resp.clientDataJSON),
        authenticatorData: bytesToBase64Url(resp.authenticatorData),
        signature: bytesToBase64Url(resp.signature),
        userHandle: resp.userHandle ? bytesToBase64Url(resp.userHandle) : undefined,
      },
    },
  });

  const recordEmail = data.record?.email || cleanEmail;
  return {
    session: {
      userId: data.record?.id,
      token: data.token,
      email: recordEmail,
      displayName: deriveUserDisplayName(recordEmail, data.record?.name, fallbackDisplayName),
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
