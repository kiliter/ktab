import { extractOrigin, formatShortHost, type BridgeOpenTabItem } from '@ktab/shared';
import { captureFaviconL2 } from './image.js';
import {
  isExtensionRuntimeRequest,
  type RuntimeCaptureTabRes,
  type RuntimeFetchFaviconRes,
  type RuntimeListTabsRes,
  type RuntimeOpenUrlRes,
} from './messages.js';
import { createPocketBaseBookmark, fetchPocketBaseGroups } from './pocketbase.js';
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
  tab?: chrome.tabs.Tab,
): Promise<void> {
  const targetUrl = info.linkUrl || tab?.url || info.pageUrl || '';
  if (!isHttpUrl(targetUrl)) {
    await flashBadge('!', '#F59E0B', tab?.id);
    return;
  }

  const state = await readExtensionState();
  const auth = state.auth;
  if (!auth?.token || !auth.serverUrl || !auth.userId) {
    // Open newtab so the user can sign in once and sync session automatically
    await chrome.tabs.create({ url: chrome.runtime.getURL('newtab.html') });
    return;
  }

  let groups = auth.groups;
  if (!groups || groups.length === 0) {
    const remoteGroups = await fetchPocketBaseGroups(auth);
    if (remoteGroups && remoteGroups.length > 0) {
      groups = remoteGroups;
      await saveAuthState({ ...auth, groups });
    }
  }

  const targetGroupId =
    (state.lastGroupId && groups.some((g) => g.id === state.lastGroupId)
      ? state.lastGroupId
      : groups[0]?.id) || 'default';

  const captured = await captureFaviconL2(targetUrl, {
    size: 64,
    maxSize: 128,
    fallbackFavIconUrl: info.linkUrl ? undefined : tab?.favIconUrl,
    allowHostFetch: false,
  });

  const fallbackHost = formatShortHost(targetUrl).replace(/^www\./, '') || targetUrl;

  const rawTitle = info.linkUrl
    ? info.selectionText?.trim() || captured.title || fallbackHost
    : tab?.title?.trim() || captured.title || fallbackHost;

  try {
    await createPocketBaseBookmark({
      auth,
      groupId: targetGroupId,
      title: rawTitle,
      url: targetUrl,
      iconBlob: captured.blob,
      iconDataUrl: captured.dataUrl,
      sourceTag: captured.sourceTag,
    });
    await flashBadge('OK', '#10B981', tab?.id);
  } catch {
    await flashBadge('!', '#EF4444', tab?.id);
  }
}

async function handleFetchFavicon(
  url: string,
  size?: number,
  allowIntranetFetch?: boolean,
): Promise<RuntimeFetchFaviconRes> {
  const result = await captureFaviconL2(url, {
    size: size ?? 64,
    maxSize: 128,
    allowHostFetch: Boolean(allowIntranetFetch),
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
}

async function handleCaptureActiveTab(): Promise<RuntimeCaptureTabRes> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url || !isHttpUrl(tab.url)) {
      return { ok: false, error: '当前活动标签页不是可收藏的网页' };
    }

    const captured = await captureFaviconL2(tab.url, {
      size: 64,
      maxSize: 128,
      fallbackFavIconUrl: tab.favIconUrl,
      allowHostFetch: false,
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

async function handleListOpenTabs(excludeOrigin?: string): Promise<RuntimeListTabsRes> {
  try {
    const rawTabs = await chrome.tabs.query({ currentWindow: true });
    const normalizedExclude = excludeOrigin ? extractOrigin(excludeOrigin) : null;
    const seenUrls = new Set<string>();
    const tabs: BridgeOpenTabItem[] = [];

    for (const tab of rawTabs) {
      if (typeof tab.id !== 'number' || !tab.url || !isHttpUrl(tab.url)) continue;
      if (normalizedExclude && extractOrigin(tab.url) === normalizedExclude) continue;
      if (seenUrls.has(tab.url)) continue;
      seenUrls.add(tab.url);

      tabs.push({
        id: tab.id,
        title: (tab.title || '').trim() || formatShortHost(tab.url) || tab.url,
        url: tab.url,
        favIconUrl:
          typeof tab.favIconUrl === 'string' && tab.favIconUrl.startsWith('http')
            ? tab.favIconUrl
            : undefined,
        active: Boolean(tab.active),
        pinned: Boolean(tab.pinned),
      });
    }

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

chrome.runtime.onInstalled.addListener(() => {
  void registerContextMenu();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === CONTEXT_MENU_ID) {
    void handleContextMenuSave(info, tab);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Only accept messages originating from our own extension pages (newtab.html / popup.html)
  if (sender.id && sender.id !== chrome.runtime.id) {
    return false;
  }
  if (!isExtensionRuntimeRequest(message)) {
    return false;
  }

  if (message.kind === 'EXT_FETCH_FAVICON') {
    void handleFetchFavicon(message.url, message.size, message.allowIntranetFetch).then(
      sendResponse,
    );
    return true;
  }

  if (message.kind === 'EXT_CAPTURE_ACTIVE_TAB') {
    void handleCaptureActiveTab().then(sendResponse);
    return true;
  }

  if (message.kind === 'EXT_LIST_OPEN_TABS') {
    void handleListOpenTabs(message.excludeOrigin).then(sendResponse);
    return true;
  }

  if (message.kind === 'EXT_OPEN_URL') {
    void handleOpenUrl(message.url, message.active).then(sendResponse);
    return true;
  }

  return false;
});
