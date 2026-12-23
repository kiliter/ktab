import {
  BRIDGE_MESSAGE_TYPES,
  createBridgeMessage,
  isKtabExtToWebMessage,
  type BridgeOpenTabItem,
  type DominantTone,
  type KtabAuthSyncMessage,
  type KtabCaptureTabReqMessage,
  type KtabFetchFaviconReqMessage,
  type KtabListTabsReqMessage,
  type KtabOpenUrlMessage,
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

export interface ExtensionCapturedTab {
  title: string;
  url: string;
  faviconDataUrl?: string;
}

export type ExtensionOpenTab = BridgeOpenTabItem;

type PendingResolver<T> = {
  resolve: (value: T) => void;
  timer: number;
};

const pendingFaviconReqs = new Map<string, PendingResolver<ExtensionFaviconResponse | null>>();
const pendingTabReqs = new Map<string, PendingResolver<ExtensionCapturedTab | null>>();
const pendingListTabsReqs = new Map<string, PendingResolver<ExtensionOpenTab[] | null>>();
let listenerAttached = false;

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
      const pending = pendingFaviconReqs.get(requestId);
      if (pending) {
        window.clearTimeout(pending.timer);
        pendingFaviconReqs.delete(requestId);
        pending.resolve(
          ok
            ? { requestId, dataUrl, title, source }
            : { requestId, error: error ?? 'Failed to fetch favicon' }
        );
      }
    } else if (msg.type === BRIDGE_MESSAGE_TYPES.CAPTURE_TAB_RES) {
      const { requestId, ok, title, url, faviconDataUrl } = msg.payload;
      const pending = pendingTabReqs.get(requestId);
      if (pending) {
        window.clearTimeout(pending.timer);
        pendingTabReqs.delete(requestId);
        if (ok && url) {
          pending.resolve({
            title: title || url,
            url,
            faviconDataUrl,
          });
        } else {
          pending.resolve(null);
        }
      }
    } else if (msg.type === BRIDGE_MESSAGE_TYPES.LIST_TABS_RES) {
      const { requestId, ok, tabs } = msg.payload;
      const pending = pendingListTabsReqs.get(requestId);
      if (pending) {
        window.clearTimeout(pending.timer);
        pendingListTabsReqs.delete(requestId);
        pending.resolve(ok && Array.isArray(tabs) ? tabs : []);
      }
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
          .map((g) => ({ id: g.id, name: g.name, accent: g.accent })),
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
  options: { size?: number; allowIntranetFetch?: boolean; timeoutMs?: number } = {}
): Promise<ExtensionFaviconResponse | null> {
  ensureMessageListener();
  if (!isRunningInExtensionHost()) {
    return Promise.resolve(null);
  }

  const { size = 64, allowIntranetFetch = true, timeoutMs = 2400 } = options;
  const requestId = `fav-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      pendingFaviconReqs.delete(requestId);
      resolve(null);
    }, timeoutMs);

    pendingFaviconReqs.set(requestId, { resolve, timer });
    postToHost(
      createBridgeMessage<KtabFetchFaviconReqMessage>({
        type: BRIDGE_MESSAGE_TYPES.FETCH_FAVICON_REQ,
        payload: {
          requestId,
          url,
          size,
          allowIntranetFetch,
        },
      })
    );
  });
}

/**
 * Requests current active tab info via `KTAB_CAPTURE_TAB_REQ` -> `KTAB_CAPTURE_TAB_RES`.
 */
export function requestActiveTabFromExtension(
  timeoutMs = 1800
): Promise<ExtensionCapturedTab | null> {
  ensureMessageListener();
  if (!isRunningInExtensionHost()) {
    return Promise.resolve(null);
  }

  const requestId = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      pendingTabReqs.delete(requestId);
      resolve(null);
    }, timeoutMs);

    pendingTabReqs.set(requestId, { resolve, timer });
    postToHost(
      createBridgeMessage<KtabCaptureTabReqMessage>({
        type: BRIDGE_MESSAGE_TYPES.CAPTURE_TAB_REQ,
        payload: { requestId },
      })
    );
  });
}

/**
 * Requests all currently open HTTP(S) tabs in the user's active Chrome window via extension bridge.
 */
export function requestOpenTabsFromExtension(
  timeoutMs = 2000
): Promise<ExtensionOpenTab[] | null> {
  ensureMessageListener();
  if (!isRunningInExtensionHost()) {
    return Promise.resolve(null);
  }

  const requestId = `tabs-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      pendingListTabsReqs.delete(requestId);
      resolve(null);
    }, timeoutMs);

    pendingListTabsReqs.set(requestId, { resolve, timer });
    postToHost(
      createBridgeMessage<KtabListTabsReqMessage>({
        type: BRIDGE_MESSAGE_TYPES.LIST_TABS_REQ,
        payload: { requestId },
      })
    );
  });
}

/**
 * Optional helper for opening URLs via extension host when embedded.
 */
export function requestOpenUrlViaExtension(url: string, openInNewTab: boolean): void {
  ensureMessageListener();
  postToHost(
    createBridgeMessage<KtabOpenUrlMessage>({
      type: BRIDGE_MESSAGE_TYPES.OPEN_URL,
      payload: { url, openInNewTab, active: true },
    })
  );
}
