import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TOMBSTONE_TTL_MS,
  compactTombstones,
  filterActiveRecords,
  isTombstoned,
  mergeRecordsLWW,
  mergeSingleRecordLWW,
} from './sync-merge.js';
import type { BookmarkRecord, GroupRecord, SyncEntity } from './schema.js';

interface TestRecord extends SyncEntity {
  title: string;
  sortOrder: number;
}

function makeRec(overrides: Partial<TestRecord> & { id: string }): TestRecord {
  return {
    title: 'Untitled',
    sortOrder: 1000,
    updatedAtMs: 1000,
    ...overrides,
  };
}

describe('isTombstoned', () => {
  it('treats undefined and 0 as active (PocketBase empty number compatibility)', () => {
    expect(isTombstoned({ deletedAtMs: undefined })).toBe(false);
    expect(isTombstoned({ deletedAtMs: 0 })).toBe(false);
    expect(isTombstoned({ deletedAtMs: -1 })).toBe(false);
    expect(isTombstoned({ deletedAtMs: Number.NaN })).toBe(false);
  });

  it('treats positive finite deletedAtMs as tombstoned', () => {
    expect(isTombstoned({ deletedAtMs: 1 })).toBe(true);
    expect(isTombstoned({ deletedAtMs: 1700000000000 })).toBe(true);
  });
});

describe('mergeRecordsLWW', () => {
  it('resolves live-vs-live conflicts by newer updatedAtMs (local newer wins)', () => {
    const local = [makeRec({ id: 'aaa111111111111', title: 'Local New', updatedAtMs: 2000 })];
    const remote = [makeRec({ id: 'aaa111111111111', title: 'Remote Old', updatedAtMs: 1500 })];

    const result = mergeRecordsLWW(local, remote);
    expect(result).toHaveLength(1);
    expect(result[0]?.title).toBe('Local New');
    expect(result[0]?.updatedAtMs).toBe(2000);
  });

  it('resolves live-vs-live conflicts by newer updatedAtMs (remote newer wins)', () => {
    const local = [makeRec({ id: 'aaa111111111111', title: 'Local Old', updatedAtMs: 1500 })];
    const remote = [makeRec({ id: 'aaa111111111111', title: 'Remote New', updatedAtMs: 2500 })];

    const result = mergeRecordsLWW(local, remote);
    expect(result).toHaveLength(1);
    expect(result[0]?.title).toBe('Remote New');
    expect(result[0]?.updatedAtMs).toBe(2500);
  });

  it('breaks exact timestamp ties deterministically in favor of remote', () => {
    const local = [makeRec({ id: 'aaa111111111111', title: 'Local Tie', updatedAtMs: 3000 })];
    const remote = [makeRec({ id: 'aaa111111111111', title: 'Remote Tie', updatedAtMs: 3000 })];

    const result = mergeRecordsLWW(local, remote);
    expect(result).toHaveLength(1);
    expect(result[0]?.title).toBe('Remote Tie');
  });

  it('preserves tombstone when remote deleted an item edited earlier offline', () => {
    const local = [makeRec({ id: 'bbb111111111111', title: 'Offline Edit', updatedAtMs: 1800 })];
    const remote = [
      makeRec({
        id: 'bbb111111111111',
        title: 'Deleted Remote',
        updatedAtMs: 2000,
        deletedAtMs: 2000,
      }),
    ];

    const result = mergeRecordsLWW(local, remote);
    expect(result).toHaveLength(1);
    expect(isTombstoned(result[0]!)).toBe(true);
    expect(result[0]?.deletedAtMs).toBe(2000);
    expect(filterActiveRecords(result)).toHaveLength(0);
  });

  it('never resurrects a tombstoned item even if an offline edit has a later clock timestamp', () => {
    const local = [
      makeRec({
        id: 'ccc111111111111',
        title: 'Offline Skewed Clock Edit',
        updatedAtMs: 9000,
        deletedAtMs: 0,
      }),
    ];
    const remote = [
      makeRec({
        id: 'ccc111111111111',
        title: 'Deleted Earlier',
        updatedAtMs: 2000,
        deletedAtMs: 2000,
      }),
    ];

    const result = mergeRecordsLWW(local, remote);
    expect(result).toHaveLength(1);
    expect(isTombstoned(result[0]!)).toBe(true);
    expect(result[0]?.deletedAtMs).toBe(2000);
    // Bumps updatedAtMs to >= 9000 so subsequent syncs stay tombstoned
    expect(result[0]?.updatedAtMs).toBe(9000);
  });

  it('preserves local tombstone when remote still holds stale live record', () => {
    const local = [
      makeRec({
        id: 'ddd111111111111',
        title: 'Locally Deleted',
        updatedAtMs: 3000,
        deletedAtMs: 3000,
      }),
    ];
    const remote = [makeRec({ id: 'ddd111111111111', title: 'Stale Live', updatedAtMs: 1000 })];

    const result = mergeRecordsLWW(local, remote);
    expect(result).toHaveLength(1);
    expect(isTombstoned(result[0]!)).toBe(true);
    expect(result[0]?.deletedAtMs).toBe(3000);
    expect(result[0]?.updatedAtMs).toBe(3000);
  });

  it('merges two tombstones by retaining the latest deletion and update timestamps', () => {
    const local = [
      makeRec({ id: 'eee111111111111', title: 'Del A', updatedAtMs: 2000, deletedAtMs: 2000 }),
    ];
    const remote = [
      makeRec({ id: 'eee111111111111', title: 'Del B', updatedAtMs: 4000, deletedAtMs: 3500 }),
    ];

    const result = mergeRecordsLWW(local, remote);
    expect(result).toHaveLength(1);
    expect(result[0]?.deletedAtMs).toBe(3500);
    expect(result[0]?.updatedAtMs).toBe(4000);
  });

  it('preserves concurrent offline inserts from both local and remote', () => {
    const local = [
      makeRec({ id: 'shared000000001', title: 'Shared Local', updatedAtMs: 2000 }),
      makeRec({ id: 'localonly000001', title: 'Offline Device A Insert', updatedAtMs: 2100 }),
    ];
    const remote = [
      makeRec({ id: 'shared000000001', title: 'Shared Remote', updatedAtMs: 1500 }),
      makeRec({ id: 'remoteonly00001', title: 'Device B Insert', updatedAtMs: 1900 }),
    ];

    const result = mergeRecordsLWW(local, remote);
    expect(result).toHaveLength(3);
    const byId = new Map(result.map((r) => [r.id, r]));
    expect(byId.get('shared000000001')?.title).toBe('Shared Local');
    expect(byId.get('localonly000001')?.title).toBe('Offline Device A Insert');
    expect(byId.get('remoteonly00001')?.title).toBe('Device B Insert');
  });

  it('supports optional tombstoneWins: false mode for explicit timestamp-ordered restore', () => {
    const local = makeRec({ id: 'fff111111111111', title: 'Restored', updatedAtMs: 5000 });
    const remote = makeRec({
      id: 'fff111111111111',
      title: 'Deleted',
      updatedAtMs: 3000,
      deletedAtMs: 3000,
    });

    const restored = mergeSingleRecordLWW(local, remote, { tombstoneWins: false });
    expect(isTombstoned(restored)).toBe(false);
    expect(restored.title).toBe('Restored');
  });

  it('is pure (does not mutate inputs) and deduplicates duplicate IDs within input arrays', () => {
    const local = [
      makeRec({ id: 'dup000000000001', title: 'V1', updatedAtMs: 1000 }),
      makeRec({ id: 'dup000000000001', title: 'V2', updatedAtMs: 2000 }),
    ];
    const remote = [makeRec({ id: 'dup000000000001', title: 'V1.5', updatedAtMs: 1500 })];

    const snapshotLocal = JSON.stringify(local);
    const snapshotRemote = JSON.stringify(remote);

    const result = mergeRecordsLWW(local, remote);
    expect(result).toHaveLength(1);
    expect(result[0]?.title).toBe('V2');
    expect(JSON.stringify(local)).toBe(snapshotLocal);
    expect(JSON.stringify(remote)).toBe(snapshotRemote);
  });

  it('works seamlessly with strongly typed BookmarkRecord and GroupRecord collections', () => {
    const localGroups: GroupRecord[] = [
      {
        id: 'grp000000000001',
        name: '工作台',
        accent: '#f59e0b',
        sortOrder: 1000,
        updatedAtMs: 5000,
      },
    ];
    const remoteGroups: GroupRecord[] = [
      {
        id: 'grp000000000001',
        name: 'Workspace',
        accent: '#0ea5e9',
        sortOrder: 1000,
        updatedAtMs: 4000,
      },
    ];
    const mergedGroups = mergeRecordsLWW(localGroups, remoteGroups);
    expect(mergedGroups[0]?.name).toBe('工作台');

    const localBookmarks: BookmarkRecord[] = [
      {
        id: 'bmk000000000001',
        groupId: 'grp000000000001',
        title: 'GitHub',
        url: 'https://github.com',
        iconType: 'brand',
        iconValue: 'github',
        accentColor: '#18181b',
        sourceTag: 'L1 品牌库',
        sortOrder: 1000,
        updatedAtMs: 1000,
      },
    ];
    const remoteBookmarks: BookmarkRecord[] = [
      {
        ...localBookmarks[0]!,
        environments: [
          {
            id: 'env-prod',
            label: '生产',
            tone: 'emerald',
            url: 'https://github.com',
          },
        ],
        updatedAtMs: 2000,
      },
    ];
    const mergedBookmarks = mergeRecordsLWW(localBookmarks, remoteBookmarks);
    expect(mergedBookmarks[0]?.environments).toHaveLength(1);
    expect(mergedBookmarks[0]?.environments?.[0]?.label).toBe('生产');
  });
});

describe('compactTombstones', () => {
  it('removes expired tombstones while keeping active records and recent tombstones', () => {
    const now = 100_000_000_000;
    const ttl = DEFAULT_TOMBSTONE_TTL_MS;

    const records: TestRecord[] = [
      makeRec({ id: 'active000000001', title: 'Active', updatedAtMs: 1000 }),
      makeRec({
        id: 'activezero00001',
        title: 'Active Zero Tombstone',
        updatedAtMs: 1000,
        deletedAtMs: 0,
      }),
      makeRec({
        id: 'recentdel000001',
        title: 'Recent Delete',
        updatedAtMs: now - ttl + 1000,
        deletedAtMs: now - ttl + 1000,
      }),
      makeRec({
        id: 'exactbound00001',
        title: 'Exact Boundary Delete',
        updatedAtMs: now - ttl,
        deletedAtMs: now - ttl,
      }),
      makeRec({
        id: 'olddel000000001',
        title: 'Expired Delete',
        updatedAtMs: now - ttl - 60_000,
        deletedAtMs: now - ttl - 60_000,
      }),
    ];

    const compacted = compactTombstones(records, now, ttl);
    const ids = compacted.map((r) => r.id);

    expect(ids).toEqual(['active000000001', 'activezero00001', 'recentdel000001']);
  });

  it('does not mutate the original array', () => {
    const now = 10_000;
    const records: TestRecord[] = [
      makeRec({ id: 'keep00000000001', updatedAtMs: 100 }),
      makeRec({ id: 'drop00000000001', updatedAtMs: 100, deletedAtMs: 100 }),
    ];

    const compacted = compactTombstones(records, now, 1000);
    expect(records).toHaveLength(2);
    expect(compacted).toHaveLength(1);
    expect(compacted[0]?.id).toBe('keep00000000001');
  });
});
