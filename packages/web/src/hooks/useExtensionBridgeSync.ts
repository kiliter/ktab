import { useEffect, useRef } from 'react';
import {
  isRunningInExtensionHost,
  notifyExtensionReady,
  syncAuthToExtension,
  syncThemeToExtension,
} from '../bridge/extensionBridge';
import { generateAntiFlashBlurThumb } from '../icons/iconResolver';
import type { GroupItem, UserSession } from '../types';
import type { WallpaperTone } from '../utils/wallpaperTone';

interface Options {
  userSession: UserSession | null;
  groups: GroupItem[];
  activeWallpaperUrl: string | null;
  wallpaperTone: WallpaperTone;
}

/**
 * Coordinates Chrome MV3 thin-shell extension iframe messaging:
 * - KTAB_READY on mount
 * - KTAB_AUTH_SYNC when session/groups change
 * - KTAB_THEME_SYNC (extension-only, cached by URL & delayed 700ms so rapid tab switches never stall)
 */
export function useExtensionBridgeSync({
  userSession,
  groups,
  activeWallpaperUrl,
  wallpaperTone,
}: Options) {
  const blurThumbCacheRef = useRef<Map<string, string | null>>(new Map());

  useEffect(() => {
    notifyExtensionReady();
  }, []);

  useEffect(() => {
    if (userSession && userSession.syncToExtension) {
      syncAuthToExtension({
        serverUrl: userSession.serverUrl,
        token: userSession.token ?? null,
        userId: userSession.userId ?? null,
        email: userSession.email,
        displayName: userSession.displayName,
        groups,
      });
    } else if (!userSession) {
      syncAuthToExtension(null);
    }
  }, [userSession, groups]);

  useEffect(() => {
    if (!isRunningInExtensionHost()) return;
    let cancelled = false;
    const bgColor = wallpaperTone === 'dark' ? '#0f172a' : '#eef4fb';

    if (!activeWallpaperUrl) {
      syncThemeToExtension({
        bgColor,
        blurThumbDataUrl: null,
        dominantTone: wallpaperTone,
        wallpaperUrl: null,
      });
      return;
    }

    const cachedThumb = blurThumbCacheRef.current.get(activeWallpaperUrl);
    if (cachedThumb !== undefined) {
      syncThemeToExtension({
        bgColor,
        blurThumbDataUrl: cachedThumb,
        dominantTone: wallpaperTone,
        wallpaperUrl: activeWallpaperUrl.startsWith('data:') ? null : activeWallpaperUrl,
      });
      return;
    }

    const timer = window.setTimeout(() => {
      if (cancelled) return;
      void generateAntiFlashBlurThumb(activeWallpaperUrl).then((thumb) => {
        if (cancelled) return;
        blurThumbCacheRef.current.set(activeWallpaperUrl, thumb);
        syncThemeToExtension({
          bgColor,
          blurThumbDataUrl: thumb,
          dominantTone: wallpaperTone,
          wallpaperUrl: activeWallpaperUrl.startsWith('data:') ? null : activeWallpaperUrl,
        });
      });
    }, 700);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeWallpaperUrl, wallpaperTone]);
}
