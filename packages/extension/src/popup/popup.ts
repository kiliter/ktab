import {
  deriveFallbackLetters,
  formatShortHost,
  inferEnvTone,
  isValidPbId,
} from '@ktab/shared';
import { captureFaviconL2, type CapturedFaviconResult } from '../image.js';
import { createPocketBaseBookmark, fetchPocketBaseGroups } from '../pocketbase.js';
import {
  isHttpUrl,
  normalizeBaseUrl,
  readExtensionState,
  saveAuthState,
  saveLastGroupId,
  saveWebAppUrl,
  toErrorMessage,
  type ExtensionAuthState,
  type SyncedGroup,
} from '../storage.js';

const connPillEl = document.getElementById('conn-pill') as HTMLSpanElement;
const connTextEl = document.getElementById('conn-text') as HTMLSpanElement;

const captureViewEl = document.getElementById('capture-view') as HTMLDivElement;
const setupViewEl = document.getElementById('setup-view') as HTMLDivElement;

const iconPreviewEl = document.getElementById('icon-preview') as HTMLDivElement;
const pageUrlTextEl = document.getElementById('page-url-text') as HTMLDivElement;
const iconSourceTagEl = document.getElementById('icon-source-tag') as HTMLSpanElement;
const captureFormEl = document.getElementById('capture-form') as HTMLFormElement;
const titleInputEl = document.getElementById('title-input') as HTMLInputElement;
const groupSelectEl = document.getElementById('group-select') as HTMLSelectElement;
const envLabelInputEl = document.getElementById('env-label-input') as HTMLInputElement;
const submitBtnEl = document.getElementById('submit-btn') as HTMLButtonElement;
const captureFeedbackEl = document.getElementById('capture-feedback') as HTMLDivElement;
const serverHostLabelEl = document.getElementById('server-host-label') as HTMLSpanElement;
const toggleConfigBtnEl = document.getElementById('toggle-config-btn') as HTMLButtonElement;

const popupConfigFormEl = document.getElementById('popup-config-form') as HTMLFormElement;
const popupUrlInputEl = document.getElementById('popup-url-input') as HTMLInputElement;
const openKtabBtnEl = document.getElementById('open-ktab-btn') as HTMLButtonElement;
const backCaptureBtnEl = document.getElementById('back-capture-btn') as HTMLButtonElement;
const setupFeedbackEl = document.getElementById('setup-feedback') as HTMLDivElement;

let activeTabUrl = '';
let activeAuth: ExtensionAuthState | null = null;
let capturedIcon: CapturedFaviconResult = { ok: false, sourceTag: 'L4 首字徽章' };
let pendingIconCapture: Promise<CapturedFaviconResult> | null = null;
let userEditedGroupSelection = false;
let closeWindowTimer: number | null = null;

function clearCloseTimer(): void {
  if (closeWindowTimer !== null) {
    window.clearTimeout(closeWindowTimer);
    closeWindowTimer = null;
  }
}

function setFeedback(el: HTMLDivElement, text: string, kind: 'success' | 'error' | null): void {
  el.textContent = text;
  el.classList.remove('visible', 'success', 'error');
  if (kind && text) {
    el.classList.add('visible', kind);
  }
}

function groupsSignature(groups: readonly SyncedGroup[]): string {
  return groups.map((g) => `${g.id}:${g.name}:${g.sortOrder ?? 0}`).join('|');
}

function renderGroups(groups: SyncedGroup[], preferredId?: string): void {
  const validGroups = groups.filter((g) => isValidPbId(g.id));
  groupSelectEl.innerHTML = '';

  if (validGroups.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = '常用工作台（保存时自动初始化）';
    groupSelectEl.appendChild(opt);
    return;
  }

  for (const g of validGroups) {
    const opt = document.createElement('option');
    opt.value = g.id;
    opt.textContent = g.name;
    groupSelectEl.appendChild(opt);
  }

  if (preferredId && validGroups.some((g) => g.id === preferredId)) {
    groupSelectEl.value = preferredId;
  }
}

groupSelectEl.addEventListener('change', () => {
  userEditedGroupSelection = true;
});

function renderIconPreview(dataUrl: string | undefined, fallbackTitle: string): void {
  iconPreviewEl.innerHTML = '';
  if (dataUrl) {
    const img = document.createElement('img');
    img.src = dataUrl;
    img.alt = 'favicon';
    iconPreviewEl.appendChild(img);
    return;
  }
  iconPreviewEl.textContent = deriveFallbackLetters(fallbackTitle, activeTabUrl);
}

function showSetupView(canReturnToCapture: boolean): void {
  clearCloseTimer();
  captureViewEl.classList.add('hidden');
  setupViewEl.classList.remove('hidden');
  if (canReturnToCapture) {
    backCaptureBtnEl.classList.remove('hidden');
  } else {
    backCaptureBtnEl.classList.add('hidden');
  }
}

function showCaptureView(): void {
  setupViewEl.classList.add('hidden');
  captureViewEl.classList.remove('hidden');
}

async function initPopup(): Promise<void> {
  const [state, tabs] = await Promise.all([
    readExtensionState(),
    chrome.tabs.query({ active: true, currentWindow: true }),
  ]);

  const currentTab = tabs[0];
  activeTabUrl = currentTab?.url || '';
  activeAuth = state.auth ?? null;

  const configuredUrl = state.webAppUrl || activeAuth?.serverUrl || '';
  popupUrlInputEl.value = configuredUrl;

  if (!activeAuth?.token || !activeAuth.serverUrl || !activeAuth.userId) {
    connPillEl.className = 'status-pill offline';
    connTextEl.textContent = '未同步登录态';
    showSetupView(false);
    return;
  }

  connPillEl.className = 'status-pill connected';
  connTextEl.textContent = '已同步';
  serverHostLabelEl.textContent = formatShortHost(activeAuth.serverUrl) || activeAuth.serverUrl;

  showCaptureView();
  renderGroups(activeAuth.groups, state.lastGroupId);

  if (!isHttpUrl(activeTabUrl)) {
    pageUrlTextEl.textContent = activeTabUrl || '当前页面不可收藏（非 http/https）';
    titleInputEl.value = currentTab?.title || '';
    submitBtnEl.disabled = true;
    iconSourceTagEl.textContent = '仅支持网页';
    renderIconPreview(undefined, 'NA');
    return;
  }

  const initialTitle = currentTab?.title?.trim() || formatShortHost(activeTabUrl) || activeTabUrl;
  titleInputEl.value = initialTitle;
  pageUrlTextEl.textContent = activeTabUrl;
  renderIconPreview(undefined, initialTitle);

  // Decoupled pipelines: upgrade 32px tab favicon to HD SVG / 180x180 apple-touch-icon / 256px WebP without blocking PB groups
  pendingIconCapture = captureFaviconL2(activeTabUrl, {
    size: 128,
    maxSize: 256,
    fallbackFavIconUrl: currentTab?.favIconUrl,
    allowHostFetch: true,
  })
    .then((favResult) => {
      capturedIcon = favResult;
      iconSourceTagEl.textContent = favResult.sourceTag;
      renderIconPreview(favResult.dataUrl, titleInputEl.value);
      return favResult;
    })
    .catch(() => capturedIcon)
    .finally(() => {
      pendingIconCapture = null;
    });

  const prevSig = groupsSignature(activeAuth.groups);
  void fetchPocketBaseGroups(activeAuth).then(async (liveGroups) => {
    if (!liveGroups || liveGroups.length === 0 || !activeAuth) return;
    const nextSig = groupsSignature(liveGroups);
    const keepChoice = userEditedGroupSelection
      ? groupSelectEl.value || state.lastGroupId
      : state.lastGroupId;

    if (nextSig !== prevSig) {
      activeAuth = { ...activeAuth, groups: liveGroups };
      await saveAuthState(activeAuth);
      renderGroups(liveGroups, keepChoice);
    }
  });
}

captureFormEl.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!activeAuth || !isHttpUrl(activeTabUrl)) return;

  const title = titleInputEl.value.trim();
  const groupId = groupSelectEl.value;
  const envLabel = envLabelInputEl.value.trim();

  if (!title) {
    setFeedback(captureFeedbackEl, '请输入 Link 标题', 'error');
    return;
  }

  submitBtnEl.disabled = true;
  submitBtnEl.textContent = '正在同步到 ktab...';
  setFeedback(captureFeedbackEl, '', null);

  if (pendingIconCapture) {
    let raceTimer: number | null = null;
    try {
      await Promise.race([
        pendingIconCapture,
        new Promise<void>((resolve) => {
          raceTimer = window.setTimeout(resolve, 1500);
        }),
      ]);
    } finally {
      if (raceTimer !== null) {
        window.clearTimeout(raceTimer);
      }
    }
  }

  try {
    await createPocketBaseBookmark({
      auth: activeAuth,
      groupId,
      title,
      url: activeTabUrl,
      iconBlob: capturedIcon.blob,
      iconDataUrl: capturedIcon.dataUrl,
      sourceTag: capturedIcon.sourceTag,
      environment: envLabel ? { label: envLabel, tone: inferEnvTone(envLabel) } : undefined,
    });
    if (groupId && isValidPbId(groupId)) {
      await saveLastGroupId(groupId);
    }
    setFeedback(captureFeedbackEl, '已收藏并实时同步到全部设备', 'success');
    submitBtnEl.textContent = '收藏成功';
    clearCloseTimer();
    closeWindowTimer = window.setTimeout(() => window.close(), 950);
  } catch (err) {
    const msg = toErrorMessage(err, '收藏失败，请稍后重试');
    setFeedback(captureFeedbackEl, msg, 'error');
    submitBtnEl.disabled = false;
    submitBtnEl.textContent = '一键收藏并实时同步';
  }
});

popupConfigFormEl.addEventListener('submit', async (event) => {
  event.preventDefault();
  const normalized = normalizeBaseUrl(popupUrlInputEl.value);
  if (!normalized) {
    setFeedback(setupFeedbackEl, '请输入合法的 http:// 或 https:// 地址', 'error');
    return;
  }

  await saveWebAppUrl(normalized);
  setFeedback(setupFeedbackEl, '地址已保存，正在打开 ktab 新标签页...', 'success');
  await chrome.tabs.create({ url: chrome.runtime.getURL('newtab.html') });
  window.close();
});

openKtabBtnEl.addEventListener('click', async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL('newtab.html') });
  window.close();
});

toggleConfigBtnEl.addEventListener('click', () => {
  showSetupView(true);
});

backCaptureBtnEl.addEventListener('click', () => {
  showCaptureView();
});

void initPopup();
