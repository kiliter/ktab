/**
 * 前端静态资源缓存一致性校验与一键原子清缓存刷新工具。
 */

declare const __KTAB_APP_VERSION__: string | undefined;

export const ASSET_UPDATE_CHANNEL = 'ktab-asset-watch';
const REFRESHED_LATCH_KEY = 'ktab_refreshed_asset_fp_v1';

export interface RemoteStaticVersionMeta {
  version?: string;
  tag?: string;
  commit?: string;
  entryScript?: string;
  builtAt?: string;
}

export interface StaticSkewCheckInput {
  compiledVersion: string;
  domEntryScript?: string;
  baselineFingerprint: string | null;
  alreadyRefreshedFingerprint?: string | null;
  remoteMeta: RemoteStaticVersionMeta | null;
}

export interface StaticSkewCheckResult {
  hasSkew: boolean;
  nextBaselineFingerprint: string;
  remoteFingerprint: string;
  remoteVersion: string;
  reason:
    | 'none'
    | 'entry_hash_mismatch'
    | 'version_mismatch'
    | 'build_fingerprint_changed';
}

export function getCompiledAppVersion(): string {
  const raw =
    typeof __KTAB_APP_VERSION__ !== 'undefined' && __KTAB_APP_VERSION__
      ? __KTAB_APP_VERSION__
      : '1.2.8';
  return String(raw).trim().replace(/^[vV]/, '');
}

export function getCurrentDomEntryScript(): string {
  if (typeof document === 'undefined') return '';
  const el = document.querySelector<HTMLScriptElement>(
    'script[type="module"][src*="/assets/index-"]'
  );
  if (!el) return '';
  const rawSrc = el.getAttribute('src') || '';
  const idx = rawSrc.indexOf('/assets/index-');
  return idx >= 0 ? rawSrc.slice(idx) : rawSrc;
}

export function buildVersionFingerprint(meta: RemoteStaticVersionMeta): string {
  const ver = String(meta.version || '')
    .trim()
    .replace(/^[vV]/, '');
  if (!ver) return '';
  const entry = String(meta.entryScript || '').trim();
  const commit = String(meta.commit || '').trim();
  const builtAt = String(meta.builtAt || '').trim();
  return `${ver}|${entry}|${commit}|${builtAt}`;
}

export function readRefreshedAssetLatch(): string | null {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    return sessionStorage.getItem(REFRESHED_LATCH_KEY);
  } catch {
    return null;
  }
}

export function writeRefreshedAssetLatch(fingerprint: string): void {
  if (typeof sessionStorage === 'undefined' || !fingerprint) return;
  try {
    sessionStorage.setItem(REFRESHED_LATCH_KEY, fingerprint);
  } catch {
    // ignore storage restrictions
  }
}

/**
 * 纯函数：结合「当前 DOM 实际加载的入口 JS 哈希 (`entryScript`)」、「编译期版本号」、「会话首屏基线指纹」
 * 以及「已执行过刷新的防循环锁 (`alreadyRefreshedFingerprint`)」判定前端静态资源是否滞后。
 *
 * 优势：
 *  1. 优先对账真实入口分包哈希（`/assets/index-<hash>.js`），100% 反映静态资源是否真的发生了变化；
 *  2. 若用户已针对同一远端指纹点击过一次「立即刷新」，防循环锁会直接将其接纳为当前基线，
 *     即使遇到外层 CDN 缓存滞后或手工改动 version.json，也绝不会重复弹出第二次刷新框！
 */
export function detectStaticAssetSkew(
  compiledVersionOrInput: string | StaticSkewCheckInput,
  baselineFingerprintArg?: string | null,
  remoteMetaArg?: RemoteStaticVersionMeta | null
): StaticSkewCheckResult {
  const input: StaticSkewCheckInput =
    typeof compiledVersionOrInput === 'object'
      ? compiledVersionOrInput
      : {
          compiledVersion: compiledVersionOrInput,
          baselineFingerprint: baselineFingerprintArg ?? null,
          remoteMeta: remoteMetaArg ?? null,
        };

  const {
    compiledVersion,
    domEntryScript = '',
    baselineFingerprint,
    alreadyRefreshedFingerprint = null,
    remoteMeta,
  } = input;

  if (!remoteMeta || !remoteMeta.version) {
    return {
      hasSkew: false,
      nextBaselineFingerprint: baselineFingerprint || '',
      remoteFingerprint: '',
      remoteVersion: '',
      reason: 'none',
    };
  }

  const cleanCompiled = String(compiledVersion || '')
    .trim()
    .replace(/^[vV]/, '');
  const cleanRemote = String(remoteMeta.version || '')
    .trim()
    .replace(/^[vV]/, '');
  const remoteEntry = String(remoteMeta.entryScript || '').trim();
  const remoteFp = buildVersionFingerprint(remoteMeta);

  if (!cleanRemote) {
    return {
      hasSkew: false,
      nextBaselineFingerprint: baselineFingerprint || '',
      remoteFingerprint: '',
      remoteVersion: '',
      reason: 'none',
    };
  }

  // 防死循环门闩：若刚针对该完全相同的远端指纹点击过「立即刷新」，直接锁定为当前基线，绝不重复弹窗
  if (alreadyRefreshedFingerprint && alreadyRefreshedFingerprint === remoteFp) {
    return {
      hasSkew: false,
      nextBaselineFingerprint: remoteFp,
      remoteFingerprint: remoteFp,
      remoteVersion: cleanRemote,
      reason: 'none',
    };
  }

  // 1. 精确入口 JS 分包哈希对账（两边均具备 entryScript 时最权威）
  if (domEntryScript && remoteEntry && domEntryScript !== remoteEntry) {
    return {
      hasSkew: true,
      nextBaselineFingerprint: baselineFingerprint || remoteFp,
      remoteFingerprint: remoteFp,
      remoteVersion: cleanRemote,
      reason: 'entry_hash_mismatch',
    };
  }

  // 2. 编译期版本号与远端 /version.json 不一致
  if (cleanCompiled && cleanRemote !== cleanCompiled) {
    return {
      hasSkew: true,
      nextBaselineFingerprint: baselineFingerprint || remoteFp,
      remoteFingerprint: remoteFp,
      remoteVersion: cleanRemote,
      reason: 'version_mismatch',
    };
  }

  // 3. 首次探测一致：记录本次页面生命周期的基线指纹
  if (!baselineFingerprint) {
    return {
      hasSkew: false,
      nextBaselineFingerprint: remoteFp,
      remoteFingerprint: remoteFp,
      remoteVersion: cleanRemote,
      reason: 'none',
    };
  }

  // 4. 页面长期驻留期间服务端静态产物重新构建（builtAt / commit / entryScript 变化）
  if (remoteFp && remoteFp !== baselineFingerprint) {
    return {
      hasSkew: true,
      nextBaselineFingerprint: baselineFingerprint,
      remoteFingerprint: remoteFp,
      remoteVersion: cleanRemote,
      reason: 'build_fingerprint_changed',
    };
  }

  return {
    hasSkew: false,
    nextBaselineFingerprint: baselineFingerprint,
    remoteFingerprint: remoteFp,
    remoteVersion: cleanRemote,
    reason: 'none',
  };
}

export async function fetchLiveStaticVersionMeta(
  signal?: AbortSignal
): Promise<RemoteStaticVersionMeta | null> {
  try {
    const res = await fetch(`/version.json?_t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: {
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
      signal,
    });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('json')) return null;
    const data = (await res.json()) as RemoteStaticVersionMeta;
    if (!data || typeof data.version !== 'string') return null;
    return data;
  } catch {
    return null;
  }
}

export function broadcastStaticAssetUpdated(newVersion: string): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const ch = new BroadcastChannel(ASSET_UPDATE_CHANNEL);
    ch.postMessage({
      type: 'KTAB_STATIC_ASSET_UPDATED',
      version: String(newVersion || '').replace(/^[vV]/, ''),
      at: Date.now(),
    });
    ch.close();
  } catch {
    // ignore unsupported contexts
  }
}

/**
 * 一键清空浏览器 CacheStorage + 更新 Service Worker + 写入单次刷新防循环门闩并重载页面。
 */
export async function purgeStaticCachesAndReload(options?: {
  broadcastVersion?: string;
  targetFingerprint?: string;
}): Promise<void> {
  if (options?.targetFingerprint) {
    writeRefreshedAssetLatch(options.targetFingerprint);
  } else {
    // 若未预传指纹，尝试现场读取一次最新 /version.json 记录门闩
    const live = await fetchLiveStaticVersionMeta();
    if (live) {
      writeRefreshedAssetLatch(buildVersionFingerprint(live));
    }
  }

  if (options?.broadcastVersion) {
    broadcastStaticAssetUpdated(options.broadcastVersion);
  }

  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
  } catch {
    // ignore cache deletion errors
  }

  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations.map(async (reg) => {
          reg.active?.postMessage({ type: 'PURGE_CACHES' });
          reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
          await reg.update().catch(() => {});
        })
      );
    }
  } catch {
    // ignore sw errors
  }

  try {
    await fetch(window.location.pathname || '/', {
      method: 'GET',
      cache: 'reload',
      credentials: 'same-origin',
    });
  } catch {
    // ignore offline/network errors
  }

  window.location.reload();
}
