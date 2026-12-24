import {
  extractOrigin,
  formatShortHost,
  isValidPbId,
  type BridgeOpenTabItem,
} from '@ktab/shared';
import { captureFaviconL2, isDataImageUri } from './image.js';
import {
  isExtensionRuntimeRequest,
  type RuntimeCaptureTabRes,
  type RuntimeFetchFaviconRes,
  type RuntimeListTabsRes,
  type RuntimeOpenUrlRes,
} from './messages.js';
import {
  createPocketBaseBookmark,
  ensureValidTargetGroupId,
} from './pocketbase.js';
import { isHttpUrl, readExtensionState, saveAuthState, toErrorMessage } from './storage.js';

const CONTEXT_MENU_ID = 'ktab-save-current-page';
const badgeClearTimers = new Map<string, ReturnType<typeof setTimeout>>();

async function registerContextMenu(): Promise<void> {
  try {
    await chrome.contextMenus.removeAll();
  } catch {
    // Ignore if nothing registered yet
  }

  chrome.contextMenus.create({
    id: CONTEXT_MENU_ID,
    title: '收藏到 ktab',
    contexts: ['page', 'link'],
  });
}

async function flashBadge(text: string, color: string, tabId?: number): Promise<void> {
  const timerKey = tabId !== undefined ? String(tabId) : '__global__';
  const prevTimer = badgeClearTimers.get(timerKey);
  if (prevTimer !== undefined) {
    clearTimeout(prevTimer);
    badgeClearTimers.delete(timerKey);
  }

  try {
    await chrome.action.setBadgeBackgroundColor({ color, tabId });
    await chrome.action.setBadgeText({ text, tabId });
    const nextTimer = setTimeout(() => {
      badgeClearTimers.delete(timerKey);
      void chrome.action.setBadgeText({ text: '', tabId });
    }, 2600);
    badgeClearTimers.set(timerKey, nextTimer);
  } catch {
    // Badge updates are best-effort
  }
}

async function handleContextMenuSave(
  info: chrome.contextMenus.OnClickData,
  tab?: chrome.tabs.Tab
): Promise<void> {
  const targetUrl = info.linkUrl || tab?.url || info.pageUrl || '';
  if (!isHttpUrl(targetUrl)) {
    await flashBadge('!', '#F59E0B', tab?.id);
    return;
  }

  const state = await readExtensionState();
  const auth = state.auth;
  if (!auth?.token || !auth.serverUrl || !auth.userId) {
    await chrome.tabs.create({ url: chrome.runtime.getURL('newtab.html') });
    return;
  }

  try {
    const preferredGroup =
      state.lastGroupId &&
      isValidPbId(state.lastGroupId) &&
      auth.groups.some((g) => g.id === state.lastGroupId)
        ? state.lastGroupId
        : auth.groups.find((g) => isValidPbId(g.id))?.id;

    const [{ groupId, updatedGroups }, captured] = await Promise.all([
      ensureValidTargetGroupId(auth, preferredGroup),
      captureFaviconL2(targetUrl, {
        size: 128,
        maxSize: 256,
        fallbackFavIconUrl: info.linkUrl ? undefined : tab?.favIconUrl,
        allowHostFetch: true,
        // 右键直传仅需二进制 icon_file Blob，跳过冗余 Base64 DataURL 编码
        encodeDataUrl: false,
      }),
    ]);

    if (updatedGroups) {
      await saveAuthState({ ...auth, groups: updatedGroups });
    }

    const fallbackHost = formatShortHost(targetUrl).replace(/^www\./, '') || targetUrl;
    const rawTitle = info.linkUrl
      ? info.selectionText?.trim() || captured.title || fallbackHost
      : tab?.title?.trim() || captured.title || fallbackHost;

    await createPocketBaseBookmark({
      auth,
      groupId,
      title: rawTitle,
      url: targetUrl,
      iconBlob: captured.blob,
      sourceTag: captured.sourceTag,
    });
    await flashBadge('OK', '#10B981', tab?.id);
  } catch {
    await flashBadge('!', '#EF4444', tab?.id);
  }
}

async function findOpenTabFavIconUrl(targetUrl: string): Promise<string | undefined> {
  try {
    const targetOrigin = extractOrigin(targetUrl);
    const allTabs = await chrome.tabs.query({});
    let sameOriginFallback: string | undefined;

    for (const tab of allTabs) {
      if (!tab.url || !tab.favIconUrl) continue;
      const fav = tab.favIconUrl.trim();
      if (!fav || (!isHttpUrl(fav) && !isDataImageUri(fav))) continue;
      if (tab.url === targetUrl) {
        return fav;
      }
      if (!sameOriginFallback && targetOrigin && extractOrigin(tab.url) === targetOrigin) {
        sameOriginFallback = fav;
      }
    }
    return sameOriginFallback;
  } catch {
    return undefined;
  }
}

async function handleFetchFavicon(
  url: string,
  size?: number,
  allowIntranetFetch?: boolean,
  fallbackFavIconUrl?: string
): Promise<RuntimeFetchFaviconRes> {
  try {
    const resolvedFallback =
      fallbackFavIconUrl?.trim() || (await findOpenTabFavIconUrl(url));
    const result = await captureFaviconL2(url, {
      size: size ?? 128,
      maxSize: 256,
      fallbackFavIconUrl: resolvedFallback,
      allowHostFetch: allowIntranetFetch !== false,
    });

    if (!result.ok) {
      return {
        ok: false,
        title: result.title,
        error: result.error || '未能获取图标',
      };
    }

    return {
      ok: true,
      dataUrl: result.dataUrl,
      title: result.title,
      source: result.sourceTag === 'L2 内网抓包' ? 'intranet-fetch' : 'chrome-favicon',
    };
  } catch (err) {
    return {
      ok: false,
      error: toErrorMessage(err, '抓取图标异常'),
    };
  }
}

async function handleCaptureActiveTab(): Promise<RuntimeCaptureTabRes> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url || !isHttpUrl(tab.url)) {
      return { ok: false, error: '当前活动标签页不是可收藏的网页' };
    }

    const captured = await captureFaviconL2(tab.url, {
      size: 128,
      maxSize: 256,
      fallbackFavIconUrl: tab.favIconUrl,
      allowHostFetch: true,
    });

    return {
      ok: true,
      title: tab.title || captured.title || tab.url,
      url: tab.url,
      faviconDataUrl: captured.dataUrl,
    };
  } catch (err) {
    return {
      ok: false,
      error: toErrorMessage(err, '读取活动标签页失败'),
    };
  }
}

async function mapTabsWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const run = async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]!);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => run())
  );
  return results;
}

async function handleListOpenTabs(excludeOrigin?: string): Promise<RuntimeListTabsRes> {
  try {
    const rawTabs = await chrome.tabs.query({ currentWindow: true });
    const normalizedExclude = excludeOrigin ? extractOrigin(excludeOrigin) : null;
    const seenUrls = new Set<string>();
    const candidateTabs: Array<{
      id: number;
      title: string;
      url: string;
      rawFavIconUrl?: string;
      active: boolean;
      pinned: boolean;
    }> = [];

    for (const tab of rawTabs) {
      if (typeof tab.id !== 'number' || !tab.url || !isHttpUrl(tab.url)) continue;
      if (normalizedExclude && extractOrigin(tab.url) === normalizedExclude) continue;
      if (seenUrls.has(tab.url)) continue;
      seenUrls.add(tab.url);

      candidateTabs.push({
        id: tab.id,
        title: (tab.title || '').trim() || formatShortHost(tab.url) || tab.url,
        url: tab.url,
        rawFavIconUrl: typeof tab.favIconUrl === 'string' ? tab.favIconUrl.trim() : undefined,
        active: Boolean(tab.active),
        pinned: Boolean(tab.pinned),
      });
    }

    // Resolve every open tab's icon inside Extension SW into a self-contained data:image/... URI
    // (supports Discourse data:image/png;base64,..., sleeping tabs via /_favicon/ cache, Cloudflare sites,
    // and http:// intranet tabs embedded inside an https:// ktab page without Mixed Content errors!)
    const tabs = await mapTabsWithConcurrency(candidateTabs, 6, async (tab) => {
      const captured = await captureFaviconL2(tab.url, {
        size: 64,
        maxSize: 128,
        fallbackFavIconUrl: tab.rawFavIconUrl,
        allowHostFetch: false,
      });

      const resolvedFavIcon =
        captured.ok && captured.dataUrl
          ? captured.dataUrl
          : isDataImageUri(tab.rawFavIconUrl)
          ? tab.rawFavIconUrl
          : undefined;

      return {
        id: tab.id,
        title: tab.title,
        url: tab.url,
        favIconUrl: resolvedFavIcon,
        active: tab.active,
        pinned: tab.pinned,
      } satisfies BridgeOpenTabItem;
    });

    return { ok: true, tabs };
  } catch (err) {
    return {
      ok: false,
      error: toErrorMessage(err, '读取当前窗口已打开标签页失败'),
    };
  }
}

async function handleOpenUrl(url: string, active?: boolean): Promise<RuntimeOpenUrlRes> {
  if (!isHttpUrl(url)) {
    return { ok: false, error: '仅允许打开 http/https 链接' };
  }
  try {
    await chrome.tabs.create({ url, active: active ?? true });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: toErrorMessage(err, '打开标签页失败') };
  }
}

function replyAsync<T extends { ok: boolean; error?: string }>(
  promise: Promise<T>,
  sendResponse: (res: T) => void,
  fallbackError: string
): boolean {
  void promise
    .then(sendResponse)
    .catch((err) => sendResponse({ ok: false, error: toErrorMessage(err, fallbackError) } as T));
  return true;
}

chrome.runtime.onInstalled.addListener(() => {
  void registerContextMenu();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === CONTEXT_MENU_ID) {
    void handleContextMenuSave(info, tab);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Strictly accept messages originating only from our own extension pages (newtab.html / popup.html)
  if (sender.id !== chrome.runtime.id) {
    return false;
  }
  if (!isExtensionRuntimeRequest(message)) {
    return false;
  }

  switch (message.kind) {
    case 'EXT_FETCH_FAVICON':
      return replyAsync(
        handleFetchFavicon(
          message.url,
          message.size,
          message.allowIntranetFetch,
          message.fallbackFavIconUrl
        ),
        sendResponse,
        '抓取图标失败'
      );
    case 'EXT_CAPTURE_ACTIVE_TAB':
      return replyAsync(handleCaptureActiveTab(), sendResponse, '读取活动标签页失败');
    case 'EXT_LIST_OPEN_TABS':
      return replyAsync(
        handleListOpenTabs(message.excludeOrigin),
        sendResponse,
        '读取打开标签页失败'
      );
    case 'EXT_OPEN_URL':
      return replyAsync(
        handleOpenUrl(message.url, message.active),
        sendResponse,
        '打开标签页失败'
      );
  }
});
