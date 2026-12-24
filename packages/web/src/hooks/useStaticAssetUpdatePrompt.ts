import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ASSET_UPDATE_CHANNEL,
  detectStaticAssetSkew,
  fetchLiveStaticVersionMeta,
  getCompiledAppVersion,
  getCurrentDomEntryScript,
  purgeStaticCachesAndReload,
  readRefreshedAssetLatch,
} from '../utils/staticCacheRefresh';

export interface StaticAssetUpdatePromptState {
  visible: boolean;
  remoteVersion: string;
  remoteFingerprint: string;
  urgent: boolean;
  reason: 'version' | 'sw' | 'chunk' | 'broadcast';
}

const VISIBILITY_THROTTLE_MS = 60_000;

export function useStaticAssetUpdatePrompt() {
  const [prompt, setPrompt] = useState<StaticAssetUpdatePromptState | null>(null);
  const [reloading, setReloading] = useState(false);

  const baselineFpRef = useRef<string | null>(null);
  const dismissedFpRef = useRef<string>('');
  const lastCheckAtRef = useRef<number>(0);

  const checkRemoteVersion = useCallback(async (force = false) => {
    if (!import.meta.env.PROD && !force) return;
    const now = Date.now();
    if (!force && now - lastCheckAtRef.current < VISIBILITY_THROTTLE_MS) {
      return;
    }
    lastCheckAtRef.current = now;

    const meta = await fetchLiveStaticVersionMeta();
    if (!meta) return;

    const res = detectStaticAssetSkew({
      compiledVersion: getCompiledAppVersion(),
      domEntryScript: getCurrentDomEntryScript(),
      baselineFingerprint: baselineFpRef.current,
      alreadyRefreshedFingerprint: readRefreshedAssetLatch(),
      remoteMeta: meta,
    });

    if (res.nextBaselineFingerprint && !baselineFpRef.current) {
      baselineFpRef.current = res.nextBaselineFingerprint;
    }

    if (res.hasSkew) {
      if (res.remoteFingerprint && dismissedFpRef.current === res.remoteFingerprint) {
        return;
      }
      setPrompt((prev) =>
        prev?.urgent
          ? prev
          : {
              visible: true,
              remoteVersion: res.remoteVersion,
              remoteFingerprint: res.remoteFingerprint,
              urgent: false,
              reason: 'version',
            }
      );
    }
  }, []);

  useEffect(() => {
    const onPreloadError = (event: Event) => {
      event.preventDefault();
      setPrompt((prev) => ({
        visible: true,
        remoteVersion: prev?.remoteVersion || '',
        remoteFingerprint: prev?.remoteFingerprint || '',
        urgent: true,
        reason: 'chunk',
      }));
    };
    window.addEventListener('vite:preloadError', onPreloadError);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(ASSET_UPDATE_CHANNEL);
        channel.onmessage = (ev: MessageEvent) => {
          const data = ev.data as { type?: string; version?: string } | null;
          if (data?.type === 'KTAB_STATIC_ASSET_UPDATED') {
            const ver = String(data.version || '').trim();
            setPrompt({
              visible: true,
              remoteVersion: ver,
              remoteFingerprint: '',
              urgent: false,
              reason: 'broadcast',
            });
          }
        };
      } catch {
        channel = null;
      }
    }

    let disposed = false;
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      void navigator.serviceWorker
        .getRegistration()
        .then((reg) => {
          if (!reg || disposed) return;
          if (reg.waiting && navigator.serviceWorker.controller) {
            setPrompt((prev) =>
              prev ?? {
                visible: true,
                remoteVersion: '',
                remoteFingerprint: '',
                urgent: false,
                reason: 'sw',
              }
            );
          }
          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (
                !disposed &&
                installing.state === 'installed' &&
                navigator.serviceWorker.controller
              ) {
                void checkRemoteVersion(true);
                setPrompt((prev) =>
                  prev ?? {
                    visible: true,
                    remoteVersion: '',
                    remoteFingerprint: '',
                    urgent: false,
                    reason: 'sw',
                  }
                );
              }
            });
          });
        })
        .catch(() => {});
    }

    let bootTimer: number | null = null;
    if (import.meta.env.PROD) {
      bootTimer = window.setTimeout(() => {
        void checkRemoteVersion(true);
      }, 2500);
    }

    const onVisibilityOrOnline = () => {
      if (document.visibilityState === 'visible') {
        void checkRemoteVersion(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityOrOnline);
    window.addEventListener('online', onVisibilityOrOnline);

    return () => {
      disposed = true;
      if (bootTimer !== null) window.clearTimeout(bootTimer);
      window.removeEventListener('vite:preloadError', onPreloadError);
      document.removeEventListener('visibilitychange', onVisibilityOrOnline);
      window.removeEventListener('online', onVisibilityOrOnline);
      try {
        channel?.close();
      } catch {
        // ignore
      }
    };
  }, [checkRemoteVersion]);

  const handleConfirmRefresh = useCallback(async () => {
    if (reloading) return;
    setReloading(true);
    await purgeStaticCachesAndReload({
      targetFingerprint: prompt?.remoteFingerprint || undefined,
    });
  }, [reloading, prompt?.remoteFingerprint]);

  const handleDismiss = useCallback(() => {
    setPrompt((prev) => {
      if (prev?.remoteFingerprint) {
        dismissedFpRef.current = prev.remoteFingerprint;
      }
      return null;
    });
  }, []);

  return {
    assetUpdatePrompt: prompt,
    assetReloading: reloading,
    onRefreshStaticAssets: handleConfirmRefresh,
    onDismissAssetPrompt: handleDismiss,
  };
}
