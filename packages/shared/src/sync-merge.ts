import type { SyncEntity } from './schema.js';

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
