import { useEffect, useMemo, useRef } from 'react';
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
 * - KTAB_AUTH_SYNC when session or group summary fields change (skips redundant postMessage on group wallpaper edits)
 * - KTAB_THEME_SYNC (extension-only, cached by URL & delayed 700ms so rapid tab switches never stall)
 */
export function useExtensionBridgeSync({
  userSession,
  groups,
  activeWallpaperUrl,
  wallpaperTone,
}: Options) {
  const blurThumbCacheRef = useRef<Map<string, string | null>>(new Map());
  const groupsRef = useRef(groups);
  groupsRef.current = groups;

  const groupSummarySig = useMemo(
    () =>
      groups
        .filter((g) => !g.deletedAtMs)
        .map((g) => `${g.id}:${g.name}:${g.accent}:${g.sortOrder ?? 0}`)
        .join('|'),
    [groups]
  );

  useEffect(() => {
    notifyExtensionReady();
  }, []);

  useEffect(() => {
    if (!isRunningInExtensionHost()) return;
    if (userSession && userSession.syncToExtension) {
      syncAuthToExtension({
        serverUrl: userSession.serverUrl,
        token: userSession.token ?? null,
        userId: userSession.userId ?? null,
        email: userSession.email,
        displayName: userSession.displayName,
        groups: groupsRef.current,
      });
    } else if (!userSession) {
      syncAuthToExtension(null);
    }
  }, [userSession, groupSummarySig]);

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
