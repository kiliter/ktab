import type {
  AppearanceConfig,
  BookmarkRecord,
  GridPosition,
  GroupRecord,
  SyncEntity,
  WorkspaceFolder,
} from './schema.js';

/** 默认 Tombstone 保留时长：30 天 (ms) */
export const DEFAULT_TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface MergeRecordsOptions {
  /**
   * 当同 ID 记录一边被软删除 (Tombstone)、另一边为活跃状态时，是否强制 Tombstone 胜出。
   * 默认为 `true`，确保离线旧编辑或时钟偏移下的编辑永远不会复活已删除条目。
   */
  tombstoneWins?: boolean;
}

/**
 * 判断同步实体是否处于软删除 (Tombstone) 状态
 * 兼容 PocketBase 空数字字段返回 `0` 的行为：仅 `deletedAtMs > 0` 视为已删除
 */
export function isTombstoned(record: Pick<SyncEntity, 'deletedAtMs'>): boolean {
  return (
    typeof record.deletedAtMs === 'number' &&
    Number.isFinite(record.deletedAtMs) &&
    record.deletedAtMs > 0
  );
}

function effectiveTimestamp(record: SyncEntity): number {
  const updated = Number.isFinite(record.updatedAtMs) ? record.updatedAtMs : 0;
  const deleted = isTombstoned(record) ? record.deletedAtMs! : 0;
  return Math.max(updated, deleted);
}

/**
 * 单条同 ID 记录的 LWW + Tombstone 纯函数合并
 * - `local` 为本地版本，`remote` 为远端版本
 * - 任一方为 Tombstone 且 `tombstoneWins !== false` 时，保留 Tombstone 并提升 `updatedAtMs` 防止后续同步复活
 * - 双方均为活跃状态时，`updatedAtMs` 更大者胜出；完全相同时由 `remote`（服务端规范态）胜出
 */
export function mergeSingleRecordLWW<T extends SyncEntity>(
  local: T,
  remote: T,
  options?: MergeRecordsOptions
): T {
  const tombstoneWins = options?.tombstoneWins ?? true;
  const localDeleted = isTombstoned(local);
  const remoteDeleted = isTombstoned(remote);

  // 双方均已软删除：保留较新的 Tombstone，合并最大时间戳
  if (localDeleted && remoteDeleted) {
    const localTs = effectiveTimestamp(local);
    const remoteTs = effectiveTimestamp(remote);
    const winner = remoteTs >= localTs ? remote : local;
    const maxUpdated = Math.max(local.updatedAtMs, remote.updatedAtMs);
    const maxDeleted = Math.max(local.deletedAtMs!, remote.deletedAtMs!);
    return {
      ...winner,
      updatedAtMs: Math.max(maxUpdated, maxDeleted),
      deletedAtMs: maxDeleted,
    };
  }

  // 单方已软删除
  if (localDeleted || remoteDeleted) {
    const tomb = localDeleted ? local : remote;
    const live = localDeleted ? remote : local;
    const tombTs = effectiveTimestamp(tomb);
    const liveTs = effectiveTimestamp(live);

    if (tombstoneWins || tombTs >= liveTs) {
      const mergedUpdated = Math.max(tomb.updatedAtMs, live.updatedAtMs, tomb.deletedAtMs!);
      return {
        ...tomb,
        updatedAtMs: mergedUpdated,
        deletedAtMs: tomb.deletedAtMs,
      };
    }

    // 仅在显式关闭 tombstoneWins 且 live 严格更新时允许恢复
    return { ...live };
  }

  // 双方均活跃：纯条目级 LWW（remote 在完全同毫秒时作为权威胜出）
  if (remote.updatedAtMs >= local.updatedAtMs) {
    return { ...remote };
  }
  return { ...local };
}

/**
 * 纯函数条目级 LWW + Tombstone 集合合并：
 * - 不修改输入数组及元素
 * - 保留仅存在于本地的新增条目（支持离线并发新增）
 * - 保留仅存在于远端的新增条目（支持多端并发新增）
 * - 同 ID 条目按 LWW + Tombstone 语义归并，防止离线编辑复活已删除数据
 * - 若同一输入数组内出现重复 ID，也会按相同规则幂等去重
 */
export function mergeRecordsLWW<T extends SyncEntity>(
  local: readonly T[],
  remote: readonly T[],
  options?: MergeRecordsOptions
): T[] {
  const localMap = new Map<string, T>();
  for (const item of local) {
    const existing = localMap.get(item.id);
    localMap.set(item.id, existing ? mergeSingleRecordLWW(existing, item, options) : { ...item });
  }

  const remoteMap = new Map<string, T>();
  for (const item of remote) {
    const existing = remoteMap.get(item.id);
    remoteMap.set(item.id, existing ? mergeSingleRecordLWW(existing, item, options) : { ...item });
  }

  const merged = new Map<string, T>();

  // 先合并本地集合中出现的 ID（若远端亦有则执行 LWW + Tombstone 归并）
  for (const [id, localItem] of localMap) {
    const remoteItem = remoteMap.get(id);
    if (remoteItem) {
      merged.set(id, mergeSingleRecordLWW(localItem, remoteItem, options));
    } else {
      merged.set(id, localItem);
    }
  }

  // 追加仅存在于远端的记录
  for (const [id, remoteItem] of remoteMap) {
    if (!merged.has(id)) {
      merged.set(id, remoteItem);
    }
  }

  return Array.from(merged.values());
}

/**
 * 过滤掉所有已软删除 (Tombstone) 的记录，返回当前活跃记录列表
 */
export function filterActiveRecords<T extends SyncEntity>(records: readonly T[]): T[] {
  return records.filter((record) => !isTombstoned(record));
}

/**
 * 清理超过保留窗口 (`maxAgeMs`) 的过期 Tombstone 记录；所有活跃记录与窗口内 Tombstone 均保留
 */
export function compactTombstones<T extends SyncEntity>(
  records: readonly T[],
  nowMs: number = Date.now(),
  maxAgeMs: number = DEFAULT_TOMBSTONE_TTL_MS
): T[] {
  const cutoff = nowMs - Math.max(0, maxAgeMs);
  return records.filter((record) => {
    if (!isTombstoned(record)) {
      return true;
    }
    return record.deletedAtMs! > cutoff;
  });
}

const FOLDER_GRID_KEY_PREFIX = 'folder-item:';

function isPlainRecord<T = unknown>(val: unknown): val is Record<string, T> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isValidGridPosition(pos: unknown): pos is GridPosition {
  return (
    isPlainRecord(pos) &&
    typeof pos.col === 'number' &&
    Number.isFinite(pos.col) &&
    typeof pos.row === 'number' &&
    Number.isFinite(pos.row)
  );
}

/**
 * 当远端 `user_settings.updated_at_ms` 较新，而本地 Outbox 存在尚未同步的 `user_settings` 时：
 * 以远端较新的 `remoteApp` 为基底（保留远端 Agent 更新的 `dockBookmarkIds` / 外观开关），
 * 对 `appearance.folders`（按 `id` + `updatedAtMs` LWW 归并，并基于 `baseSyncAtMs` 水位线保留本地新建文件夹）
 * 与 `appearance.gridPositions` 做字段级智能合并，防止远端修改 Dock 时整包抹掉本地刚建的文件夹与摆放坐标。
 */
export function mergeAppearanceOnConflict(
  localApp: AppearanceConfig,
  localUpdatedAtMs: number,
  remoteApp: AppearanceConfig,
  baseSyncAtMs = 0
): { appearance: AppearanceConfig; hasLocalAdditions: boolean } {
  const remoteFolders = Array.isArray(remoteApp.folders) ? remoteApp.folders : [];
  const localFolders = Array.isArray(localApp.folders) ? localApp.folders : [];

  const remoteById = new Map<string, WorkspaceFolder>();
  for (const rf of remoteFolders) {
    if (rf && typeof rf.id === 'string' && rf.id) {
      remoteById.set(rf.id, rf);
    }
  }

  const mergedFolderMap = new Map<string, WorkspaceFolder>(remoteById);
  let foldersDiffFromRemote = false;

  for (const lf of localFolders) {
    if (!lf || typeof lf.id !== 'string' || !lf.id) continue;
    const rf = remoteById.get(lf.id);
    if (rf) {
      const localTs = Number.isFinite(lf.updatedAtMs) ? lf.updatedAtMs : 0;
      const remoteTs = Number.isFinite(rf.updatedAtMs) ? rf.updatedAtMs : 0;
      if (localTs > remoteTs) {
        mergedFolderMap.set(lf.id, {
          ...lf,
          bookmarkIds: Array.isArray(lf.bookmarkIds) ? [...lf.bookmarkIds] : [],
        });
        foldersDiffFromRemote = true;
      }
    } else {
      // 仅存在于本地的文件夹：若其在水位线 baseSyncAtMs 之后新建/更新（或首次尚未完成同步），予以保留
      const folderTs =
        Number.isFinite(lf.updatedAtMs) && lf.updatedAtMs > 0
          ? lf.updatedAtMs
          : localUpdatedAtMs;
      if (baseSyncAtMs <= 0 || folderTs > baseSyncAtMs) {
        mergedFolderMap.set(lf.id, {
          ...lf,
          bookmarkIds: Array.isArray(lf.bookmarkIds) ? [...lf.bookmarkIds] : [],
        });
        foldersDiffFromRemote = true;
      }
    }
  }

  const mergedFolders = Array.from(mergedFolderMap.values()).sort(
    (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
  );

  const remoteGrid = isPlainRecord<GridPosition>(remoteApp.gridPositions)
    ? remoteApp.gridPositions
    : {};
  const localGrid = isPlainRecord<GridPosition>(localApp.gridPositions)
    ? localApp.gridPositions
    : {};

  // 先铺入本地坐标（保留本地新文件夹 folder-item:<id> 及新拖放坐标），再叠加较新的远端坐标
  const mergedGrid: Record<string, GridPosition> = {};
  let gridDiffFromRemote = false;

  for (const [key, pos] of Object.entries(localGrid)) {
    if (!isValidGridPosition(pos)) continue;
    // 若对应的是已被远端明确删除的旧文件夹，则不从本地带回死坐标
    if (key.startsWith(FOLDER_GRID_KEY_PREFIX)) {
      const fid = key.slice(FOLDER_GRID_KEY_PREFIX.length);
      if (!mergedFolderMap.has(fid)) continue;
    }
    mergedGrid[key] = { col: pos.col, row: pos.row };
    if (!(key in remoteGrid)) {
      gridDiffFromRemote = true;
    }
  }
  for (const [key, pos] of Object.entries(remoteGrid)) {
    if (!isValidGridPosition(pos)) continue;
    mergedGrid[key] = { col: pos.col, row: pos.row };
  }

  const nextAppearance: AppearanceConfig = {
    ...remoteApp,
    ...(mergedFolders.length > 0 || localApp.folders !== undefined || remoteApp.folders !== undefined
      ? { folders: mergedFolders }
      : {}),
    ...(Object.keys(mergedGrid).length > 0 ||
    localApp.gridPositions !== undefined ||
    remoteApp.gridPositions !== undefined
      ? { gridPositions: mergedGrid }
      : {}),
  };

  return {
    appearance: nextAppearance,
    hasLocalAdditions: foldersDiffFromRemote || gridDiffFromRemote,
  };
}

export interface SanitizeAppearanceOptions {
  /** 当前合并后的全量存活分组 */
  activeGroups: readonly Pick<GroupRecord, 'id'>[];
  /** 当前合并后的全量存活书签（含最新 groupId） */
  activeBookmarks: readonly Pick<BookmarkRecord, 'id' | 'groupId'>[];
  /** 可选：合并前的本地书签列表，用于检测跨分组移动后需要清除旧分组 gridPositions 的条目 */
  previousBookmarks?: readonly Pick<BookmarkRecord, 'id' | 'groupId'>[];
}

/**
 * 清洗 `appearance` 中的孤儿引用与跨分组脏状态：
 * 1. `folders`：移除所属 `groupId` 已软删/不存在的文件夹；从 `bookmarkIds` 过滤已软删或 `bm.groupId !== folder.groupId` 的 ID；
 * 2. `gridPositions`：移除已删 `folder-item:<id>`、已删 `bookmark.id`、跨分组移动了的 `bookmark.id` 以及已进入文件夹内的 `bookmark.id`；
 * 3. `dockBookmarkIds`：过滤已软删/不存在的 `bookmark.id`。
 * 若无任何孤儿变更，原样返回入参引用（`changed: false`）。
 */
export function sanitizeAppearanceReferences(
  appearance: AppearanceConfig,
  options: SanitizeAppearanceOptions
): { appearance: AppearanceConfig; changed: boolean } {
  const { activeGroups, activeBookmarks, previousBookmarks } = options;
  const hasGroupAuthority = activeGroups.length > 0;
  const activeGroupIds = new Set<string>(activeGroups.map((g) => g.id));

  const activeBmGroupMap = new Map<string, string>();
  for (const bm of activeBookmarks) {
    activeBmGroupMap.set(bm.id, bm.groupId);
  }

  const movedGroupBmIds = new Set<string>();
  if (previousBookmarks) {
    for (const prev of previousBookmarks) {
      const nextGroupId = activeBmGroupMap.get(prev.id);
      if (nextGroupId !== undefined && nextGroupId !== prev.groupId) {
        movedGroupBmIds.add(prev.id);
      }
    }
  }

  let foldersChanged = false;
  let nextFolders = appearance.folders;
  const activeFolderIds = new Set<string>();
  const inFolderBookmarkIds = new Set<string>();

  if (Array.isArray(appearance.folders)) {
    const cleanedFolders: WorkspaceFolder[] = [];
    for (const folder of appearance.folders) {
      if (!folder || typeof folder.id !== 'string') {
        foldersChanged = true;
        continue;
      }
      if (hasGroupAuthority && !activeGroupIds.has(folder.groupId)) {
        foldersChanged = true;
        continue;
      }

      const rawBmIds = Array.isArray(folder.bookmarkIds) ? folder.bookmarkIds : [];
      const seenInThisFolder = new Set<string>();
      const cleanedBmIds: string[] = [];
      let bmListChanged = !Array.isArray(folder.bookmarkIds);

      for (const bmId of rawBmIds) {
        if (
          typeof bmId === 'string' &&
          !seenInThisFolder.has(bmId) &&
          !inFolderBookmarkIds.has(bmId) &&
          activeBmGroupMap.get(bmId) === folder.groupId
        ) {
          seenInThisFolder.add(bmId);
          inFolderBookmarkIds.add(bmId);
          cleanedBmIds.push(bmId);
        } else {
          bmListChanged = true;
        }
      }

      activeFolderIds.add(folder.id);
      if (bmListChanged) {
        foldersChanged = true;
        cleanedFolders.push({
          ...folder,
          bookmarkIds: cleanedBmIds,
        });
      } else {
        cleanedFolders.push(folder);
      }
    }
    if (cleanedFolders.length !== appearance.folders.length) {
      foldersChanged = true;
    }
    if (foldersChanged) {
      nextFolders = cleanedFolders;
    }
  }

  let dockChanged = false;
  let nextDockIds = appearance.dockBookmarkIds;
  if (Array.isArray(appearance.dockBookmarkIds)) {
    const seenDock = new Set<string>();
    const cleanedDock: string[] = [];
    for (const bmId of appearance.dockBookmarkIds) {
      if (typeof bmId === 'string' && !seenDock.has(bmId) && activeBmGroupMap.has(bmId)) {
        seenDock.add(bmId);
        cleanedDock.push(bmId);
      } else {
        dockChanged = true;
      }
    }
    if (cleanedDock.length !== appearance.dockBookmarkIds.length) {
      dockChanged = true;
    }
    if (dockChanged) {
      nextDockIds = cleanedDock;
    }
  }

  let gridChanged = false;
  let nextGrid = appearance.gridPositions;
  if (isPlainRecord<GridPosition>(appearance.gridPositions)) {
    const cleanedGrid: Record<string, GridPosition> = {};
    const hasFolderList = Array.isArray(appearance.folders);
    for (const [key, pos] of Object.entries(appearance.gridPositions)) {
      if (!isValidGridPosition(pos)) {
        gridChanged = true;
        continue;
      }
      if (key.startsWith(FOLDER_GRID_KEY_PREFIX)) {
        const folderId = key.slice(FOLDER_GRID_KEY_PREFIX.length);
        if (!hasFolderList || !activeFolderIds.has(folderId)) {
          gridChanged = true;
          continue;
        }
        cleanedGrid[key] = pos;
      } else {
        if (
          !activeBmGroupMap.has(key) ||
          inFolderBookmarkIds.has(key) ||
          movedGroupBmIds.has(key)
        ) {
          gridChanged = true;
          continue;
        }
        cleanedGrid[key] = pos;
      }
    }
    if (gridChanged) {
      nextGrid = cleanedGrid;
    }
  }

  if (!foldersChanged && !dockChanged && !gridChanged) {
    return { appearance, changed: false };
  }

  return {
    appearance: {
      ...appearance,
      ...(foldersChanged ? { folders: nextFolders } : {}),
      ...(dockChanged ? { dockBookmarkIds: nextDockIds } : {}),
      ...(gridChanged ? { gridPositions: nextGrid } : {}),
    },
    changed: true,
  };
}
