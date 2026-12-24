import type { PasskeyDevice } from '../types';
import type { AuthResult } from './sessionClient';

export const PASSKEY_POPUP_CHANNEL = 'ktab-passkey-popup';
export const PASSKEY_POPUP_QUERY_KEY = 'ktab_pk_popup';
export const PASSKEY_POPUP_NONCE_KEY = 'nonce';

export type PasskeyPopupMode = 'login' | 'register';

export interface PasskeyPopupQuery {
  mode: PasskeyPopupMode;
  nonce: string;
}

export type PasskeyPopupInitPayload =
  | {
      mode: 'login';
      serverUrl: string;
      email: string;
      syncToExtension: boolean;
      fallbackDisplayName?: string;
    }
  | {
      mode: 'register';
      serverUrl: string;
      token: string;
      customName?: string;
      existingCount: number;
    };

export type PasskeyPopupMessage =
  | {
      channel: typeof PASSKEY_POPUP_CHANNEL;
      nonce: string;
      type: 'POPUP_READY';
    }
  | {
      channel: typeof PASSKEY_POPUP_CHANNEL;
      nonce: string;
      type: 'POPUP_INIT';
      payload: PasskeyPopupInitPayload;
    }
  | {
      channel: typeof PASSKEY_POPUP_CHANNEL;
      nonce: string;
      type: 'POPUP_LOGIN_OK';
      result: AuthResult;
    }
  | {
      channel: typeof PASSKEY_POPUP_CHANNEL;
      nonce: string;
      type: 'POPUP_REGISTER_OK';
      result: { device: PasskeyDevice };
    }
  | {
      channel: typeof PASSKEY_POPUP_CHANNEL;
      nonce: string;
      type: 'POPUP_CANCEL';
      reason?: string;
    };

const VALID_NONCE_RE = /^[0-9a-f]{16,64}$/i;

/** 模块级单活清理钩子，防止复用同名窗口 ktab_passkey_auth_popup 时旧调用的监听器与轮询定时器堆积 */
let activePopupAbort: (() => void) | null = null;

export function generatePopupNonce(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  let fallback = '';
  for (let i = 0; i < 32; i++) {
    fallback += Math.floor(Math.random() * 16).toString(16);
  }
  return fallback;
}

/**
 * 同步解析当前 URL 查询串，判断是否为从扩展新标签页拉起的独立顶层 Passkey 认证小窗。
 */
export function parsePasskeyPopupSearch(search: string): PasskeyPopupQuery | null {
  if (!search || !search.includes(PASSKEY_POPUP_QUERY_KEY)) return null;
  const params = new URLSearchParams(search);
  const rawMode = params.get(PASSKEY_POPUP_QUERY_KEY);
  const rawNonce = params.get(PASSKEY_POPUP_NONCE_KEY) || '';
  if ((rawMode !== 'login' && rawMode !== 'register') || !VALID_NONCE_RE.test(rawNonce)) {
    return null;
  }
  return { mode: rawMode, nonce: rawNonce };
}

export function readPasskeyPopupQuery(): PasskeyPopupQuery | null {
  if (typeof window === 'undefined') return null;
  return parsePasskeyPopupSearch(window.location.search);
}

export function isPasskeyPopupMessage(
  data: unknown,
  expectedNonce?: string
): data is PasskeyPopupMessage {
  if (typeof data !== 'object' || data === null) return false;
  const rec = data as { channel?: unknown; nonce?: unknown; type?: unknown };
  if (rec.channel !== PASSKEY_POPUP_CHANNEL) return false;
  if (typeof rec.nonce !== 'string' || !VALID_NONCE_RE.test(rec.nonce)) return false;
  if (expectedNonce && rec.nonce !== expectedNonce) return false;
  return (
    rec.type === 'POPUP_READY' ||
    rec.type === 'POPUP_INIT' ||
    rec.type === 'POPUP_LOGIN_OK' ||
    rec.type === 'POPUP_REGISTER_OK' ||
    rec.type === 'POPUP_CANCEL'
  );
}

export function buildPasskeyPopupUrl(origin: string, mode: PasskeyPopupMode, nonce: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}/?${PASSKEY_POPUP_QUERY_KEY}=${encodeURIComponent(
    mode
  )}&${PASSKEY_POPUP_NONCE_KEY}=${encodeURIComponent(nonce)}`;
}

function computeCenteredPopupFeatures(width: number, height: number): string {
  const dualLeft = window.screenLeft ?? window.screenX ?? 0;
  const dualTop = window.screenTop ?? window.screenY ?? 0;
  const outerW = window.outerWidth || document.documentElement.clientWidth || 1280;
  const outerH = window.outerHeight || document.documentElement.clientHeight || 800;
  const left = Math.max(0, Math.round(dualLeft + (outerW - width) / 2));
  const top = Math.max(0, Math.round(dualTop + (outerH - height) / 2));
  // 关键：严禁附加 noopener，确保子窗口持有同源 window.opener 引用以穿透 Chrome 三方存储分区安全回传结果
  return `popup=yes,width=${width},height=${height},left=${left},top=${top}`;
}

/**
 * 在扩展新标签页（chrome-extension:// 顶层 iframe）内打开独立顶层 http(s) 同源小窗执行 Passkey 操作，
 * 使 Bitwarden / 1Password 等依赖顶层网页 Content Script 注入的密码器扩展 100% 正常唤起，验证完自动关窗回填。
 */
export function openPasskeyTopLevelPopup<TMode extends PasskeyPopupMode>(
  payload: Extract<PasskeyPopupInitPayload, { mode: TMode }>
): Promise<TMode extends 'login' ? AuthResult : { device: PasskeyDevice }> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('当前环境不支持浏览器窗口操作'));
  }

  // 新调用开始前主动终止上一轮未决的同名小窗监听与定时器
  if (activePopupAbort) {
    const prevAbort = activePopupAbort;
    activePopupAbort = null;
    prevAbort();
  }

  const targetOrigin = window.location.origin;
  const nonce = generatePopupNonce();
  const popupUrl = buildPasskeyPopupUrl(targetOrigin, payload.mode, nonce);
  const features = computeCenteredPopupFeatures(440, 500);
  const popupWin = window.open(popupUrl, 'ktab_passkey_auth_popup', features);

  if (!popupWin) {
    return Promise.reject(
      new Error('浏览器拦截了通行密钥验证小窗，请在地址栏右侧允许当前站点弹出窗口后重试')
    );
  }

  try {
    popupWin.focus();
  } catch {
    // ignore focus restriction
  }

  return new Promise((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('pagehide', handlePageHide);
      window.clearInterval(closedTimer);
      window.clearTimeout(maxTimeoutTimer);
      if (activePopupAbort === abortCurrent) {
        activePopupAbort = null;
      }
    };

    const finishResolve = (
      val: TMode extends 'login' ? AuthResult : { device: PasskeyDevice }
    ) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(val);
    };

    const finishReject = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const abortCurrent = () => {
      finishReject(new Error('已发起新的通行密钥验证请求'));
    };
    activePopupAbort = abortCurrent;

    const handlePageHide = () => {
      try {
        if (!popupWin.closed) popupWin.close();
      } catch {
        // ignore close restriction
      }
      finishReject(new Error('原标签页已离开，通行密钥验证已取消'));
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== targetOrigin) return;
      if (event.source !== popupWin) return;
      if (!isPasskeyPopupMessage(event.data, nonce)) return;

      const msg = event.data;
      if (msg.type === 'POPUP_READY') {
        const initMsg: PasskeyPopupMessage = {
          channel: PASSKEY_POPUP_CHANNEL,
          nonce,
          type: 'POPUP_INIT',
          payload,
        };
        popupWin.postMessage(initMsg, targetOrigin);
      } else if (msg.type === 'POPUP_LOGIN_OK' && payload.mode === 'login') {
        finishResolve(
          msg.result as TMode extends 'login' ? AuthResult : { device: PasskeyDevice }
        );
      } else if (msg.type === 'POPUP_REGISTER_OK' && payload.mode === 'register') {
        finishResolve(
          msg.result as TMode extends 'login' ? AuthResult : { device: PasskeyDevice }
        );
      } else if (msg.type === 'POPUP_CANCEL') {
        finishReject(
          new Error(
            msg.reason ||
              (payload.mode === 'register'
                ? '已取消浏览器 Passkey 授权'
                : '已取消浏览器 Passkey 验证')
          )
        );
      }
    };

    window.addEventListener('message', handleMessage);
    window.addEventListener('pagehide', handlePageHide);

    const closedTimer = window.setInterval(() => {
      if (popupWin.closed) {
        finishReject(
          new Error(
            payload.mode === 'register'
              ? '已关闭通行密钥绑定窗口'
              : '已关闭通行密钥登录窗口'
          )
        );
      }
    }, 320);

    const maxTimeoutTimer = window.setTimeout(() => {
      try {
        if (!popupWin.closed) popupWin.close();
      } catch {
        // ignore
      }
      finishReject(new Error('通行密钥验证等待超时，请重试'));
    }, 180_000);
  });
}
