import {
  BRIDGE_MESSAGE_TYPES,
  createBridgeMessage,
  isKtabExtToWebMessage,
  type BridgeOpenTabItem,
  type DominantTone,
  type KtabAuthSyncMessage,
  type KtabFetchFaviconReqMessage,
  type KtabListTabsReqMessage,
  type KtabReadyMessage,
  type KtabThemeSyncMessage,
  type KtabWebToExtMessage,
} from '@ktab/shared';
import type { GroupItem } from '../types';

export interface ExtensionFaviconResponse {
  requestId: string;
  dataUrl?: string;
  title?: string;
  source?: 'chrome-favicon' | 'intranet-fetch';
  error?: string;
}

export type ExtensionOpenTab = BridgeOpenTabItem;

type PendingResolver<T> = {
  resolve: (value: T) => void;
  timer: number;
};

const pendingFaviconReqs = new Map<string, PendingResolver<ExtensionFaviconResponse | null>>();
const pendingListTabsReqs = new Map<string, PendingResolver<ExtensionOpenTab[] | null>>();
let listenerAttached = false;
let reqSeq = 0;

/**
 * Returns true when ktab Web PWA is running embedded inside the Chrome MV3 thin-shell iframe.
 */
export function isRunningInExtensionHost(): boolean {
  try {
    return window.parent !== window;
  } catch {
    return true;
  }
}

function getParentOrigin(): string {
  try {
    if (document.referrer) {
      const refUrl = new URL(document.referrer);
      if (refUrl.protocol === 'chrome-extension:' || refUrl.protocol === 'moz-extension:') {
        return refUrl.origin;
      }
    }
  } catch {
    // fallback for extension parent
  }
  return '*';
}

function postToHost(message: KtabWebToExtMessage): void {
  if (!isRunningInExtensionHost()) return;
  try {
    window.parent.postMessage(message, getParentOrigin());
  } catch {
    // host might not be ready yet
  }
}

function settlePending<T>(
  map: Map<string, PendingResolver<T>>,
  requestId: string,
  value: T
): void {
  const pending = map.get(requestId);
  if (!pending) return;
  window.clearTimeout(pending.timer);
  map.delete(requestId);
  pending.resolve(value);
}

function sendTimedBridgeRequest<T>(
  prefix: string,
  map: Map<string, PendingResolver<T | null>>,
  timeoutMs: number,
  buildMessage: (requestId: string) => KtabWebToExtMessage
): Promise<T | null> {
  ensureMessageListener();
  if (!isRunningInExtensionHost()) {
    return Promise.resolve(null);
  }
  const requestId = `${prefix}-${Date.now()}-${++reqSeq}`;
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      map.delete(requestId);
      resolve(null);
    }, timeoutMs);
    map.set(requestId, { resolve, timer });
    postToHost(buildMessage(requestId));
  });
}

function ensureMessageListener(): void {
  if (listenerAttached || typeof window === 'undefined') return;
  listenerAttached = true;

  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window.parent) return;
    if (
      !event.origin ||
      (!event.origin.startsWith('chrome-extension://') &&
        !event.origin.startsWith('moz-extension://'))
    ) {
      return;
    }
    if (!isKtabExtToWebMessage(event.data)) return;
    const msg = event.data;

    if (msg.type === BRIDGE_MESSAGE_TYPES.FETCH_FAVICON_RES) {
      const { requestId, ok, dataUrl, title, source, error } = msg.payload;
      settlePending(
        pendingFaviconReqs,
        requestId,
        ok
          ? { requestId, dataUrl, title, source }
          : { requestId, error: error ?? 'Failed to fetch favicon' }
      );
    } else if (msg.type === BRIDGE_MESSAGE_TYPES.LIST_TABS_RES) {
      const { requestId, ok, tabs } = msg.payload;
      settlePending(pendingListTabsReqs, requestId, ok && Array.isArray(tabs) ? tabs : []);
    }
  });
}

/**
 * Emits `KTAB_READY` so the Chrome MV3 newtab host fades in the iframe cleanly.
 */
export function notifyExtensionReady(): void {
  ensureMessageListener();
  postToHost(
    createBridgeMessage<KtabReadyMessage>({
      type: BRIDGE_MESSAGE_TYPES.READY,
      payload: {
        version: '1.0.0',
        readyAtMs: Date.now(),
      },
    })
  );
}

/**
 * Emits `KTAB_AUTH_SYNC` with `{ serverUrl, token, userId, groups }` on login/logout/group changes
 * so the extension Popup & Context Menu reuse the session with zero second login.
 */
export function syncAuthToExtension(
  payload: {
    serverUrl: string;
    token: string | null;
    userId: string | null;
    email?: string;
    displayName?: string;
    groups: GroupItem[];
  } | null
): void {
  ensureMessageListener();
  if (!payload) {
    postToHost(
      createBridgeMessage<KtabAuthSyncMessage>({
        type: BRIDGE_MESSAGE_TYPES.AUTH_SYNC,
        payload: {
          serverUrl: '',
          token: null,
          userId: null,
          groups: [],
        },
      })
    );
    return;
  }

  postToHost(
    createBridgeMessage<KtabAuthSyncMessage>({
      type: BRIDGE_MESSAGE_TYPES.AUTH_SYNC,
      payload: {
        serverUrl: payload.serverUrl,
        token: payload.token,
        userId: payload.userId,
        email: payload.email,
        displayName: payload.displayName,
        groups: payload.groups
          .filter((g) => !g.deletedAtMs)
          .map((g) => ({
            id: g.id,
            name: g.name,
            accent: g.accent,
            sortOrder: g.sortOrder,
          })),
      },
    })
  );
}

/**
 * Emits `KTAB_THEME_SYNC` with `{ bgColor, blurThumbDataUrl, dominantTone }` for 0ms anti-flash paint.
 */
export function syncThemeToExtension(payload: {
  bgColor: string;
  blurThumbDataUrl: string | null;
  dominantTone?: DominantTone;
  wallpaperUrl?: string | null;
}): void {
  ensureMessageListener();
  postToHost(
    createBridgeMessage<KtabThemeSyncMessage>({
      type: BRIDGE_MESSAGE_TYPES.THEME_SYNC,
      payload,
    })
  );
}

/**
 * Requests L2 favicon via `KTAB_FETCH_FAVICON_REQ` -> awaits `KTAB_FETCH_FAVICON_RES`.
 */
export function requestFaviconFromExtension(
  url: string,
  options: {
    size?: number;
    fallbackFavIconUrl?: string;
    allowIntranetFetch?: boolean;
    timeoutMs?: number;
  } = {}
): Promise<ExtensionFaviconResponse | null> {
  const {
    size = 64,
    fallbackFavIconUrl,
    allowIntranetFetch = true,
    timeoutMs = 2400,
  } = options;
  return sendTimedBridgeRequest('fav', pendingFaviconReqs, timeoutMs, (requestId) =>
    createBridgeMessage<KtabFetchFaviconReqMessage>({
      type: BRIDGE_MESSAGE_TYPES.FETCH_FAVICON_REQ,
      payload: {
        requestId,
        url,
        size,
        fallbackFavIconUrl,
        allowIntranetFetch,
      },
    })
  );
}

/**
 * Requests all currently open HTTP(S) tabs in the user's active Chrome window via extension bridge.
 */
export function requestOpenTabsFromExtension(
  timeoutMs = 2000
): Promise<ExtensionOpenTab[] | null> {
  return sendTimedBridgeRequest('tabs', pendingListTabsReqs, timeoutMs, (requestId) =>
    createBridgeMessage<KtabListTabsReqMessage>({
      type: BRIDGE_MESSAGE_TYPES.LIST_TABS_REQ,
      payload: { requestId },
    })
  );
}
