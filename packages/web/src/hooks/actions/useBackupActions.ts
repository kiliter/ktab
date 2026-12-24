import { useCallback } from 'react';
import { GROUP_ACCENT_PALETTE, generatePbId, isValidPbId } from '@ktab/shared';
import { DEFAULT_APPEARANCE } from '../../data/seedData';
import type { LocalWorkspaceSnapshot } from '../../db/localDb';
import type { RemoteMergedState } from '../../sync/syncEngine';
import type {
  AppearanceConfig,
  BookmarkItem,
  CustomSearchEngine,
  GroupItem,
  OutboxCollection,
  OutboxOp,
  OutboxPayloadMap,
  SyncLogEntry,
} from '../../types';
import { triggerBlobDownload } from '../../utils/browserIo';
import { withInitialOrders } from '../useWorkspacePersistence';

interface BackupActionParams {
  latestSnapshotRef: React.MutableRefObject<LocalWorkspaceSnapshot>;
  setGroups: React.Dispatch<React.SetStateAction<GroupItem[]>>;
  setBookmarks: React.Dispatch<React.SetStateAction<BookmarkItem[]>>;
  setAppearance: React.Dispatch<React.SetStateAction<AppearanceConfig>>;
  setEngines: React.Dispatch<React.SetStateAction<CustomSearchEngine[]>>;
  setActiveGroupId: React.Dispatch<React.SetStateAction<string>>;
  setSettingsUpdatedAtMs: React.Dispatch<React.SetStateAction<number>>;
  enqueueMutation: <C extends OutboxCollection>(
    collection: C,
    recordId: string,
    op: OutboxOp,
    payload: OutboxPayloadMap[C],
    updatedAtMs: number
  ) => void;
  broadcastState: (patch: RemoteMergedState) => void;
  pushSyncEvent: (message: string, channel?: SyncLogEntry['channel'], withPulse?: boolean) => void;
  pushNotice: (text: string, kind?: 'launch' | 'info', badge?: string) => void;
  resetAllWorkspaceData: () => Promise<void>;
}

export function useBackupActions({
  latestSnapshotRef,
  setGroups,
  setBookmarks,
  setAppearance,
  setEngines,
  setActiveGroupId,
  setSettingsUpdatedAtMs,
  enqueueMutation,
  broadcastState,
  pushSyncEvent,
  pushNotice,
  resetAllWorkspaceData,
}: BackupActionParams) {
  const handleExportJson = useCallback(() => {
    const { groups, bookmarks, engines, appearance } = latestSnapshotRef.current;
    const payload = {
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      groups,
      bookmarks,
      engines,
      appearance,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const fileName = `ktab-backup-${new Date().toISOString().slice(0, 10)}.json`;
    triggerBlobDownload(blob, fileName);
    pushNotice('已导出 ktab 全量 JSON 备份');
  }, [latestSnapshotRef, pushNotice]);

  /**
   * Imports workspace JSON backup with:
   * 1. Strict 15-char PocketBase ID normalization & automatic groupId remapping (PIT-13 safe)
   * 2. Outbox batch enqueueing so signed-in users immediately sync imported items to PocketBase
   * 3. Cross-tab BroadcastChannel state patch propagation
   */
  const handleImportJson = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onerror = () => {
        pushNotice('读取备份文件失败，请重试');
      };
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result)) as Record<string, unknown>;
          if (!parsed || typeof parsed !== 'object') {
            pushNotice('JSON 文件格式无效');
            return;
          }

          const now = Date.now();
          let importedAny = false;
          const broadcastPatch: RemoteMergedState = {};
          const groupIdMap = new Map<string, string>();
          const bookmarkIdMap = new Map<string, string>();
          let resolvedGroups = latestSnapshotRef.current.groups;

          if (Array.isArray(parsed.groups)) {
            const validGroups: GroupItem[] = parsed.groups
              .filter(
                (g): g is Record<string, unknown> =>
                  Boolean(g) &&
                  typeof g === 'object' &&
                  typeof (g as Record<string, unknown>).id === 'string' &&
                  Boolean((g as Record<string, unknown>).id) &&
                  typeof (g as Record<string, unknown>).name === 'string' &&
                  Boolean(String((g as Record<string, unknown>).name).trim())
              )
              .map((g, idx) => {
                const rawId = String(g.id);
                const safeId = isValidPbId(rawId) ? rawId : generatePbId();
                groupIdMap.set(rawId, safeId);
                return {
                  id: safeId,
                  name: String(g.name).trim(),
                  accent:
                    typeof g.accent === 'string' && g.accent
                      ? g.accent
                      : GROUP_ACCENT_PALETTE[idx % GROUP_ACCENT_PALETTE.length]!,
                  wallpaperUrl:
                    typeof g.wallpaperUrl === 'string' && g.wallpaperUrl
                      ? g.wallpaperUrl
                      : undefined,
                  sortOrder: typeof g.sortOrder === 'number' ? g.sortOrder : undefined,
                  updatedAtMs: now,
                };
              });

            if (validGroups.length > 0) {
              const orderedGroups = withInitialOrders(validGroups);
              resolvedGroups = orderedGroups;
              setGroups(orderedGroups);
              setActiveGroupId(orderedGroups[0]!.id);
              broadcastPatch.groups = orderedGroups;
              for (const grp of orderedGroups) {
                enqueueMutation('groups', grp.id, 'upsert', grp, now);
              }
              importedAny = true;
            }
          }

          const fallbackGroupId = resolvedGroups[0]?.id || '';

          if (Array.isArray(parsed.bookmarks)) {
            const knownGroupIds = new Set(resolvedGroups.map((g) => g.id));
            const validBookmarks: BookmarkItem[] = parsed.bookmarks
              .filter(
                (b): b is Record<string, unknown> =>
                  Boolean(b) &&
                  typeof b === 'object' &&
                  typeof (b as Record<string, unknown>).id === 'string' &&
                  Boolean((b as Record<string, unknown>).id) &&
                  typeof (b as Record<string, unknown>).groupId === 'string' &&
                  Boolean((b as Record<string, unknown>).groupId) &&
                  typeof (b as Record<string, unknown>).title === 'string' &&
                  Boolean(String((b as Record<string, unknown>).title).trim()) &&
                  typeof (b as Record<string, unknown>).url === 'string' &&
                  Boolean(String((b as Record<string, unknown>).url).trim())
              )
              .map((b) => {
                const rawId = String(b.id);
                const safeId = isValidPbId(rawId) ? rawId : generatePbId();
                bookmarkIdMap.set(rawId, safeId);
                const rawGroupId = String(b.groupId);
                const mappedGroupId =
                  groupIdMap.get(rawGroupId) ??
                  (knownGroupIds.has(rawGroupId) ? rawGroupId : fallbackGroupId);
                return {
                  id: safeId,
                  groupId: mappedGroupId,
                  title: String(b.title).trim(),
                  url: String(b.url).trim(),
                  environments: Array.isArray(b.environments)
                    ? (b.environments as BookmarkItem['environments'])
                    : undefined,
                  iconType:
                    b.iconType === 'brand' || b.iconType === 'uploaded' || b.iconType === 'letter'
                      ? b.iconType
                      : 'letter',
                  iconValue:
                    typeof b.iconValue === 'string' ? b.iconValue : String(b.title).slice(0, 2),
                  accentColor:
                    typeof b.accentColor === 'string' && b.accentColor
                      ? b.accentColor
                      : '#2563EB',
                  sourceTag:
                    typeof b.sourceTag === 'string'
                      ? (b.sourceTag as BookmarkItem['sourceTag'])
                      : 'L4 首字徽章',
                  subtitle: typeof b.subtitle === 'string' ? b.subtitle : undefined,
                  sortOrder: typeof b.sortOrder === 'number' ? b.sortOrder : undefined,
                  updatedAtMs: now,
                };
              });

            const orderedBookmarks = withInitialOrders(validBookmarks);
            setBookmarks(orderedBookmarks);
            broadcastPatch.bookmarks = orderedBookmarks;
            for (const bm of orderedBookmarks) {
              enqueueMutation('bookmarks', bm.id, 'upsert', bm, now);
            }
            importedAny = true;
          }

          let nextEngines = latestSnapshotRef.current.engines;
          let nextAppearance = latestSnapshotRef.current.appearance;
          let settingsChanged = false;

          if (Array.isArray(parsed.engines)) {
            const validEngines: CustomSearchEngine[] = parsed.engines
              .filter(
                (e): e is Record<string, unknown> =>
                  Boolean(e) &&
                  typeof e === 'object' &&
                  typeof (e as Record<string, unknown>).id === 'string' &&
                  typeof (e as Record<string, unknown>).name === 'string' &&
                  typeof (e as Record<string, unknown>).urlTemplate === 'string'
              )
              .map((e) => ({
                id: String(e.id),
                name: String(e.name),
                iconSrc: typeof e.iconSrc === 'string' ? e.iconSrc : undefined,
                urlTemplate: String(e.urlTemplate),
                placeholder:
                  typeof e.placeholder === 'string'
                    ? e.placeholder
                    : `在 ${String(e.name)} 中搜索...`,
              }));
            if (validEngines.length > 0) {
              nextEngines = validEngines;
              setEngines(validEngines);
              broadcastPatch.engines = validEngines;
              settingsChanged = true;
              importedAny = true;
            }
          }

          if (parsed.appearance && typeof parsed.appearance === 'object') {
            const rawAppearance = parsed.appearance as Partial<AppearanceConfig>;
            const remappedDockIds = Array.isArray(rawAppearance.dockBookmarkIds)
              ? rawAppearance.dockBookmarkIds
                  .filter((id): id is string => typeof id === 'string' && Boolean(id))
                  .map((id) => bookmarkIdMap.get(id) ?? id)
              : undefined;
            nextAppearance = {
              ...DEFAULT_APPEARANCE,
              ...rawAppearance,
              ...(remappedDockIds !== undefined ? { dockBookmarkIds: remappedDockIds } : {}),
            };
            setAppearance(nextAppearance);
            broadcastPatch.appearance = nextAppearance;
            settingsChanged = true;
            importedAny = true;
          }

          if (settingsChanged) {
            setSettingsUpdatedAtMs(now);
            broadcastPatch.settingsUpdatedAtMs = now;
            enqueueMutation(
              'user_settings',
              'singleton',
              'upsert',
              { appearance: nextAppearance, engines: nextEngines },
              now
            );
          }

          if (importedAny) {
            broadcastState(broadcastPatch);
            pushSyncEvent(`已从 ${file.name} 恢复全量备份并写入同步队列`, 'sse', true);
            pushNotice(`已导入备份：${file.name}`);
          } else {
            pushNotice('备份文件中未检测到有效的分组或 Link 数据');
          }
        } catch {
          pushNotice('JSON 文件格式无效');
        }
      };
      reader.readAsText(file);
    },
    [
      latestSnapshotRef,
      setGroups,
      setBookmarks,
      setEngines,
      setAppearance,
      setActiveGroupId,
      setSettingsUpdatedAtMs,
      enqueueMutation,
      broadcastState,
      pushSyncEvent,
      pushNotice,
    ]
  );

  const handleResetDemo = useCallback(async () => {
    await resetAllWorkspaceData();
    pushSyncEvent('已重置全部本地数据', 'local', true);
    pushNotice('已恢复默认工作台数据');
  }, [resetAllWorkspaceData, pushSyncEvent, pushNotice]);

  return {
    handleExportJson,
    handleImportJson,
    handleResetDemo,
  };
}
