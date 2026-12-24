import { useCallback, useEffect, useRef, useState } from 'react';
import type { LocalWorkspaceSnapshot } from '../db/localDb';
import { KtabSyncEngine, type RemoteMergedState } from '../sync/syncEngine';
import type {
  OutboxCollection,
  OutboxOp,
  OutboxPayloadMap,
  SyncConnectionState,
  SyncLogEntry,
  UserSession,
} from '../types';

function nowTimeStr() {
  return new Date().toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

let logSeq = 0;

interface Options {
  userSession: UserSession | null;
  latestSnapshotRef: React.MutableRefObject<LocalWorkspaceSnapshot>;
  onRemoteStateMerged: (merged: RemoteMergedState) => void;
}

export function useWorkspaceSync({
  userSession,
  latestSnapshotRef,
  onRemoteStateMerged,
}: Options) {
  const [syncPulseKey, setSyncPulseKey] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [syncState, setSyncState] = useState<SyncConnectionState>(() =>
    userSession?.token && !userSession.offlineMode
      ? 'online'
      : userSession
      ? 'offline'
      : 'local-only'
  );
  const [syncLogs, setSyncLogs] = useState<SyncLogEntry[]>([
    {
      id: 'init-1',
      time: nowTimeStr(),
      message: 'Local-First 快照渲染完成（0ms 首屏）',
      channel: 'local',
    },
  ]);

  const applyingRemoteRef = useRef(false);
  const onRemoteMergedRef = useRef(onRemoteStateMerged);
  onRemoteMergedRef.current = onRemoteStateMerged;
  const syncTimerRef = useRef<number | null>(null);
  const remoteResetTimerRef = useRef<number | null>(null);

  const pushSyncEvent = useCallback(
    (
      message: string,
      channel: SyncLogEntry['channel'] = 'sse',
      withPulse = false
    ) => {
      setSyncing(true);
      if (withPulse) setSyncPulseKey((k) => k + 1);
      setSyncLogs((prev) => [
        { id: `log-${Date.now()}-${++logSeq}`, time: nowTimeStr(), message, channel },
        ...prev.slice(0, 14),
      ]);
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(() => {
        syncTimerRef.current = null;
        setSyncing(false);
      }, 520);
    },
    []
  );

  const syncEngineRef = useRef<KtabSyncEngine | null>(null);
  if (!syncEngineRef.current) {
    syncEngineRef.current = new KtabSyncEngine({
      getLocalState: () => ({
        groups: latestSnapshotRef.current.groups,
        bookmarks: latestSnapshotRef.current.bookmarks,
        wallpapers: latestSnapshotRef.current.wallpapers,
        appearance: latestSnapshotRef.current.appearance,
        engines: latestSnapshotRef.current.engines,
        settingsUpdatedAtMs: latestSnapshotRef.current.settingsUpdatedAtMs ?? 0,
      }),
      onRemoteStateMerged: (merged, source) => {
        applyingRemoteRef.current = true;
        onRemoteMergedRef.current(merged);
        if (source === 'broadcast') {
          pushSyncEvent('同机多标签页数据已实时同步', 'local');
        }
        if (remoteResetTimerRef.current) window.clearTimeout(remoteResetTimerRef.current);
        remoteResetTimerRef.current = window.setTimeout(() => {
          remoteResetTimerRef.current = null;
          applyingRemoteRef.current = false;
        }, 50);
      },
      onStatusChange: (nextState) => {
        setSyncState(nextState);
        setSyncing(nextState === 'syncing');
      },
      onLog: (message, channel, withPulse) => {
        pushSyncEvent(message, channel, withPulse);
      },
    });
  }

  useEffect(() => {
    const engine = syncEngineRef.current;
    const onOnline = () => {
      void engine?.syncNow(false);
    };
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      if (remoteResetTimerRef.current) window.clearTimeout(remoteResetTimerRef.current);
      engine?.dispose();
    };
  }, []);

  useEffect(() => {
    void syncEngineRef.current?.configure(userSession);
  }, [userSession]);

  const enqueueMutation = useCallback(
    <C extends OutboxCollection>(
      collection: C,
      recordId: string,
      op: OutboxOp,
      payload: OutboxPayloadMap[C],
      updatedAtMs: number
    ) => {
      void syncEngineRef.current?.enqueueMutation(
        collection,
        recordId,
        op,
        payload,
        updatedAtMs
      );
    },
    []
  );

  const broadcastState = useCallback((patch: RemoteMergedState) => {
    if (!applyingRemoteRef.current) {
      syncEngineRef.current?.broadcastLocalState(patch);
    }
  }, []);

  const syncNow = useCallback((manual = true) => {
    return syncEngineRef.current?.syncNow(manual) ?? Promise.resolve(false);
  }, []);

  const clearSyncLogs = useCallback(() => {
    setSyncLogs([]);
  }, []);

  return {
    syncPulseKey,
    syncing,
    syncState,
    syncLogs,
    pushSyncEvent,
    clearSyncLogs,
    enqueueMutation,
    broadcastState,
    syncNow,
  };
}
