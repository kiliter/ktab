import {
  BRIDGE_MESSAGE_TYPES,
  createBridgeMessage,
  extractOrigin,
  isKtabWebToExtMessage,
  isOriginAllowed,
  type KtabCaptureTabResMessage,
  type KtabFetchFaviconResMessage,
  type KtabListTabsResMessage,
} from '@ktab/shared';
import type {
  RuntimeCaptureTabReq,
  RuntimeCaptureTabRes,
  RuntimeFetchFaviconReq,
  RuntimeFetchFaviconRes,
  RuntimeListTabsReq,
  RuntimeListTabsRes,
  RuntimeOpenUrlReq,
  RuntimeOpenUrlRes,
} from '../messages.js';
import {
  DEFAULT_BG_COLOR,
  isHttpUrl,
  normalizeBaseUrl,
  readExtensionState,
  saveAuthState,
  saveThemeCache,
  saveWebAppUrl,
  toErrorMessage,
  type ExtensionThemeCache,
} from '../storage.js';

const backdropEl = document.getElementById('ktab-backdrop') as HTMLDivElement;
const frameEl = document.getElementById('ktab-frame') as HTMLIFrameElement;
const overlayEl = document.getElementById('ktab-overlay') as HTMLDivElement;
const statusEl = document.getElementById('setup-status') as HTMLDivElement;
const formEl = document.getElementById('setup-form') as HTMLFormElement;
const urlInputEl = document.getElementById('webapp-url-input') as HTMLInputElement;
const retryBtnEl = document.getElementById('retry-btn') as HTMLButtonElement;
const cornerConfigBtnEl = document.getElementById('ktab-corner-config') as HTMLButtonElement;

const LOCAL_THEME_MIRROR_KEY = 'ktab_ext_theme_mirror_v1';

let currentWebAppUrl: string | null = null;
let isFrameReady = false;
let cornerHintTimer: number | null = null;
let offlineWatchdogTimer: number | null = null;

function readSyncThemeMirror(): ExtensionThemeCache | undefined {
  try {
    const raw = window.localStorage.getItem(LOCAL_THEME_MIRROR_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Partial<ExtensionThemeCache>;
    if (typeof parsed.bgColor === 'string') {
      return {
        bgColor: parsed.bgColor,
        blurThumbDataUrl:
          typeof parsed.blurThumbDataUrl === 'string' ? parsed.blurThumbDataUrl : undefined,
        dominantTone: parsed.dominantTone,
        updatedAtMs: parsed.updatedAtMs ?? 0,
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return undefined;
}

function writeSyncThemeMirror(theme: ExtensionThemeCache): void {
  try {
    window.localStorage.setItem(LOCAL_THEME_MIRROR_KEY, JSON.stringify(theme));
  } catch {
    // Ignore quota errors
  }
}

// Synchronous 0ms anti-flash paint on first frame before async chrome.storage.local resolves
paintAntiFlashBackdrop(readSyncThemeMirror());

function paintAntiFlashBackdrop(theme?: ExtensionThemeCache): void {
  const bgColor = theme?.bgColor || DEFAULT_BG_COLOR;
  document.documentElement.style.backgroundColor = bgColor;
  document.body.style.backgroundColor = bgColor;
  backdropEl.style.backgroundColor = bgColor;

  if (theme?.blurThumbDataUrl && theme.blurThumbDataUrl.startsWith('data:image/')) {
    backdropEl.style.backgroundImage = `url("${theme.blurThumbDataUrl}")`;
    backdropEl.classList.remove('plain');
  } else {
    backdropEl.style.backgroundImage = 'none';
    backdropEl.classList.add('plain');
  }
}

function clearWatchdogs(): void {
  if (cornerHintTimer !== null) {
    window.clearTimeout(cornerHintTimer);
    cornerHintTimer = null;
  }
  if (offlineWatchdogTimer !== null) {
    window.clearTimeout(offlineWatchdogTimer);
    offlineWatchdogTimer = null;
  }
}

function showOverlay(statusMessage?: string, showRetry = false): void {
  if (currentWebAppUrl) {
    urlInputEl.value = currentWebAppUrl;
  }
  if (statusMessage) {
    statusEl.textContent = statusMessage;
    statusEl.classList.add('visible');
  } else {
    statusEl.textContent = '';
    statusEl.classList.remove('visible');
  }
  retryBtnEl.style.display = showRetry ? 'inline-flex' : 'none';
  overlayEl.classList.add('visible');
  // Intentionally do NOT call urlInputEl.focus() automatically so Chrome Omnibox keeps focus!
}

function hideOverlay(): void {
  overlayEl.classList.remove('visible');
}

function loadIframe(url: string): void {
  clearWatchdogs();
  currentWebAppUrl = url;
  isFrameReady = false;
  frameEl.classList.remove('ready');
  cornerConfigBtnEl.classList.remove('visible');
  hideOverlay();

  // Assign iframe src without focusing it so Chrome Omnibox keeps focus on newtab open
  frameEl.src = url;

  cornerHintTimer = window.setTimeout(() => {
    if (!isFrameReady) {
      cornerConfigBtnEl.classList.add('visible');
    }
  }, 2400);

  offlineWatchdogTimer = window.setTimeout(() => {
    if (!isFrameReady) {
      showOverlay(
        `暂时未能连接到 ${url}。请确认服务已启动、证书有效，或在下方更换 ktab 访问地址。`,
        true,
      );
    }
  }, 8500);
}

function postToFrame(
  message: KtabFetchFaviconResMessage | KtabCaptureTabResMessage | KtabListTabsResMessage,
): void {
  if (!frameEl.contentWindow || !currentWebAppUrl) return;
  const targetOrigin = extractOrigin(currentWebAppUrl);
  if (!targetOrigin) return;
  frameEl.contentWindow.postMessage(message, targetOrigin);
}

async function handleBridgeMessage(event: MessageEvent): Promise<void> {
  if (!currentWebAppUrl) return;
  if (event.source !== frameEl.contentWindow) return;
  if (!isOriginAllowed(event.origin, currentWebAppUrl)) return;
  if (!isKtabWebToExtMessage(event.data)) return;

  const msg = event.data;

  switch (msg.type) {
    case BRIDGE_MESSAGE_TYPES.READY: {
      isFrameReady = true;
      clearWatchdogs();
      cornerConfigBtnEl.classList.remove('visible');
      hideOverlay();
      frameEl.classList.add('ready');
      return;
    }

    case BRIDGE_MESSAGE_TYPES.AUTH_SYNC: {
      const p = msg.payload;
      if (!p.token || !p.userId) {
        await saveAuthState(null);
      } else {
        const candidateServerUrl = p.serverUrl ? p.serverUrl.trim() : currentWebAppUrl;
        const validatedServerUrl =
          candidateServerUrl && isHttpUrl(candidateServerUrl)
            ? normalizeBaseUrl(candidateServerUrl)
            : null;
        if (!validatedServerUrl) {
          return;
        }
        await saveAuthState({
          serverUrl: validatedServerUrl,
          token: p.token,
          userId: p.userId,
          email: p.email,
          displayName: p.displayName,
          groups: Array.isArray(p.groups) ? p.groups : [],
          syncedAtMs: Date.now(),
        });
      }
      return;
    }

    case BRIDGE_MESSAGE_TYPES.THEME_SYNC: {
      const nextTheme: ExtensionThemeCache = {
        bgColor: msg.payload.bgColor || DEFAULT_BG_COLOR,
        blurThumbDataUrl: msg.payload.blurThumbDataUrl ?? undefined,
        dominantTone: msg.payload.dominantTone,
        updatedAtMs: Date.now(),
      };
      paintAntiFlashBackdrop(nextTheme);
      writeSyncThemeMirror(nextTheme);
      await saveThemeCache(nextTheme);
      return;
    }

    case BRIDGE_MESSAGE_TYPES.FETCH_FAVICON_REQ: {
      const { requestId, url, size, allowIntranetFetch } = msg.payload;
      let res: RuntimeFetchFaviconRes;
      try {
        res = await chrome.runtime.sendMessage<RuntimeFetchFaviconReq, RuntimeFetchFaviconRes>({
          kind: 'EXT_FETCH_FAVICON',
          url,
          size,
          allowIntranetFetch,
        });
      } catch (err) {
        res = {
          ok: false,
          error: toErrorMessage(err, '后台扩展服务通信失败'),
        };
      }

      postToFrame(
        createBridgeMessage<KtabFetchFaviconResMessage>({
          type: BRIDGE_MESSAGE_TYPES.FETCH_FAVICON_RES,
          payload: {
            requestId,
            url,
            ok: Boolean(res?.ok),
            dataUrl: res?.dataUrl,
            title: res?.title,
            source: res?.source,
            error: res?.error,
          },
        }),
      );
      return;
    }

    case BRIDGE_MESSAGE_TYPES.CAPTURE_TAB_REQ: {
      const { requestId } = msg.payload;
      let res: RuntimeCaptureTabRes;
      try {
        res = await chrome.runtime.sendMessage<RuntimeCaptureTabReq, RuntimeCaptureTabRes>({
          kind: 'EXT_CAPTURE_ACTIVE_TAB',
        });
      } catch (err) {
        res = {
          ok: false,
          error: toErrorMessage(err, '读取活动标签页失败'),
        };
      }

      postToFrame(
        createBridgeMessage<KtabCaptureTabResMessage>({
          type: BRIDGE_MESSAGE_TYPES.CAPTURE_TAB_RES,
          payload: {
            requestId,
            ok: Boolean(res?.ok),
            title: res?.title,
            url: res?.url,
            faviconDataUrl: res?.faviconDataUrl,
            error: res?.error,
          },
        }),
      );
      return;
    }

    case BRIDGE_MESSAGE_TYPES.LIST_TABS_REQ: {
      const { requestId } = msg.payload;
      let res: RuntimeListTabsRes;
      try {
        res = await chrome.runtime.sendMessage<RuntimeListTabsReq, RuntimeListTabsRes>({
          kind: 'EXT_LIST_OPEN_TABS',
          excludeOrigin: currentWebAppUrl,
        });
      } catch (err) {
        res = {
          ok: false,
          error: toErrorMessage(err, '读取浏览器打开标签页失败'),
        };
      }

      postToFrame(
        createBridgeMessage<KtabListTabsResMessage>({
          type: BRIDGE_MESSAGE_TYPES.LIST_TABS_RES,
          payload: {
            requestId,
            ok: Boolean(res?.ok),
            tabs: res?.tabs ?? [],
            error: res?.error,
          },
        }),
      );
      return;
    }

    case BRIDGE_MESSAGE_TYPES.OPEN_URL: {
      const { url, openInNewTab, active } = msg.payload;
      if (!isHttpUrl(url)) return;
      if (openInNewTab === false) {
        window.location.assign(url);
        return;
      }
      await chrome.runtime.sendMessage<RuntimeOpenUrlReq, RuntimeOpenUrlRes>({
        kind: 'EXT_OPEN_URL',
        url,
        active,
      });
      return;
    }
  }
}

window.addEventListener('message', (event) => {
  void handleBridgeMessage(event);
});

window.addEventListener('pagehide', clearWatchdogs);

formEl.addEventListener('submit', async (event) => {
  event.preventDefault();
  const normalized = normalizeBaseUrl(urlInputEl.value);
  if (!normalized) {
    showOverlay('请输入合法的 ktab 地址，例如 https://tab.yourdomain.com 或 http://localhost:5178');
    return;
  }
  await saveWebAppUrl(normalized);
  loadIframe(normalized);
});

retryBtnEl.addEventListener('click', () => {
  if (currentWebAppUrl) {
    loadIframe(currentWebAppUrl);
  }
});

cornerConfigBtnEl.addEventListener('click', () => {
  showOverlay(undefined, Boolean(currentWebAppUrl));
});

document.querySelectorAll<HTMLButtonElement>('.chip[data-url]').forEach((chip) => {
  chip.addEventListener('click', () => {
    const preset = chip.dataset.url;
    if (preset) {
      urlInputEl.value = preset;
    }
  });
});

async function bootstrap(): Promise<void> {
  const state = await readExtensionState();

  // 1. Reconcile 0ms anti-flash backdrop from chrome.storage.local before iframe finishes loading
  if (state.theme) {
    paintAntiFlashBackdrop(state.theme);
    writeSyncThemeMirror(state.theme);
  }

  // 2. Load configured ktab webAppUrl or fall back cleanly to setup overlay
  const resolvedUrl = state.webAppUrl || state.auth?.serverUrl;
  if (resolvedUrl) {
    loadIframe(resolvedUrl);
  } else {
    showOverlay();
  }
}

void bootstrap();
