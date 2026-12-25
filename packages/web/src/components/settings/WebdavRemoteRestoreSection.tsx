import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CloudDownload,
  Loader2,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import {
  listWebdavBackups,
  probeServerInstanceId,
  restoreWebdavBackup,
  type WebdavDraftCredentials,
  type WebdavRemoteBackupItem,
} from '../../auth/webdavClient';
import {
  broadcastDatabaseRestoredReload,
  clearWorkspaceCacheKeepSession,
  freezeLocalPersistence,
  markRestoredBackupNotice,
} from '../../db/localDb';
import type { UserSession } from '../../types';
import type { ConfirmDialogState } from '../ConfirmDialog';

interface Props {
  userSession: UserSession;
  savedUrl: string;
  draft: WebdavDraftCredentials;
  refreshSeq: number;
  busy: boolean;
  formatBytes: (bytes: number) => string;
  onRestoringChange: (restoring: boolean) => void;
  onFeedback: (feedback: { ok: boolean; text: string } | null) => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
}

type RemoteListState = {
  loading: boolean;
  loadedOnce: boolean;
  backups: WebdavRemoteBackupItem[];
  error: string | null;
};

type RestorePhase =
  | { stage: 'idle' }
  | { stage: 'downloading'; fileName: string; text: string }
  | { stage: 'restarting'; fileName: string; text: string };

export const WebdavRemoteRestoreSection: React.FC<Props> = ({
  userSession,
  savedUrl,
  draft,
  refreshSeq,
  busy,
  formatBytes,
  onRestoringChange,
  onFeedback,
  onRequestConfirm,
}) => {
  const [listState, setListState] = useState<RemoteListState>({
    loading: false,
    loadedOnce: false,
    backups: [],
    error: null,
  });
  const [restorePhase, setRestorePhase] = useState<RestorePhase>({ stage: 'idle' });

  const unmountedRef = useRef(false);
  const pollTimerRef = useRef<number | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const isRestoring = restorePhase.stage !== 'idle';

  const clearPollTimer = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      clearPollTimer();
    };
  }, [clearPollTimer]);

  useEffect(() => {
    onRestoringChange(isRestoring);
  }, [isRestoring, onRestoringChange]);

  const fetchBackups = useCallback(
    async (overrideDraft?: WebdavDraftCredentials) => {
      if (!userSession.token || !userSession.serverUrl) return;
      setListState((prev) => ({ ...prev, loading: true, error: null }));
      try {
        const res = await listWebdavBackups(
          userSession.serverUrl,
          userSession.token,
          overrideDraft
        );
        if (unmountedRef.current) return;
        setListState({
          loading: false,
          loadedOnce: true,
          backups: res.ok ? res.backups : [],
          error: res.ok ? null : res.message,
        });
      } catch (err) {
        if (unmountedRef.current) return;
        setListState({
          loading: false,
          loadedOnce: true,
          backups: [],
          error: err instanceof Error ? err.message : '读取 WebDAV 远端备份列表失败',
        });
      }
    },
    [userSession.serverUrl, userSession.token]
  );

  useEffect(() => {
    if (!savedUrl) return;
    void fetchBackups();
  }, [fetchBackups, refreshSeq, savedUrl]);

  const waitServerInstanceRotated = useCallback(
    (
      serverUrl: string,
      fileName: string,
      baselineInstanceId: string,
      session: UserSession
    ) => {
      clearPollTimer();
      const startedAt = Date.now();
      const maxWaitMs = 45_000;

      const poll = async () => {
        if (unmountedRef.current) return;
        const nextInstanceId = await probeServerInstanceId(serverUrl);
        if (unmountedRef.current) return;

        // 严格要求服务端进程内存代际 ID 发生真实变化（遵循 PIT-33，杜绝旧进程假阳性或断网误清库）
        if (nextInstanceId && nextInstanceId !== baselineInstanceId) {
          freezeLocalPersistence();
          await clearWorkspaceCacheKeepSession(session);
          markRestoredBackupNotice(fileName);
          broadcastDatabaseRestoredReload();
          window.location.reload();
          return;
        }

        if (Date.now() - startedAt >= maxWaitMs) {
          setRestorePhase({ stage: 'idle' });
          onFeedback({
            ok: false,
            text: '未检测到服务端完成恢复重启（可能因网络中断或大文件下载超时），本地数据已安全保留',
          });
          return;
        }

        pollTimerRef.current = window.setTimeout(() => {
          void poll();
        }, 750);
      };

      pollTimerRef.current = window.setTimeout(() => {
        void poll();
      }, 650);
    },
    [clearPollTimer, onFeedback]
  );

  const executeRestore = async (item: WebdavRemoteBackupItem) => {
    if (isRestoring || !userSession.token || !userSession.serverUrl) return;
    onFeedback(null);
    setRestorePhase({
      stage: 'downloading',
      fileName: item.fileName,
      text: `正在校验服务连通性并从 WebDAV 下载 ${item.fileName}...`,
    });

    try {
      const preInstanceId = await probeServerInstanceId(userSession.serverUrl);
      if (unmountedRef.current) return;
      if (!preInstanceId) {
        throw new Error('无法连接当前服务端获取进程状态，已取消恢复');
      }

      const res = await restoreWebdavBackup(userSession.serverUrl, userSession.token, {
        fileName: item.fileName,
        ...draftRef.current,
      });
      if (unmountedRef.current) return;

      const baselineId = res.previousInstanceId || preInstanceId;
      setRestorePhase({
        stage: 'restarting',
        fileName: item.fileName,
        text: res.preRestoreBackup
          ? `已留存本地安全快照（${res.preRestoreBackup}），正在等待服务端重启切换新数据库...`
          : '正在等待服务端重启切换恢复后的数据库...',
      });
      waitServerInstanceRotated(
        userSession.serverUrl,
        item.fileName,
        baselineId,
        userSession
      );
    } catch (err) {
      if (unmountedRef.current) return;
      setRestorePhase({ stage: 'idle' });
      onFeedback({
        ok: false,
        text: err instanceof Error ? err.message : '从 WebDAV 恢复备份失败',
      });
    }
  };

  const requestRestore = (item: WebdavRemoteBackupItem) => {
    if (isRestoring || busy) return;
    const sizeNote = item.sizeBytes > 0 ? `（${formatBytes(item.sizeBytes)}）` : '';
    onRequestConfirm({
      title: '确认回滚全站 SQLite 数据库？',
      description: `将从 WebDAV 下载并恢复 ${item.fileName}${sizeNote}。该操作会覆盖整个服务端数据库（涵盖所有用户的账号、Passkey/TOTP、分组、Link 与上传图标），该备份时间点之后的全员变更将被回滚；恢复前系统会自动在服务端本地留存一份当前数据库快照。`,
      confirmText: '确认全站恢复并重启',
      tone: 'danger',
      onConfirm: () => {
        void executeRestore(item);
      },
    });
  };

  const hasAnyUrl = Boolean(draft.url || savedUrl);
  const restoringFileName =
    restorePhase.stage !== 'idle' ? restorePhase.fileName : null;

  return (
    <div className="space-y-2.5">
      {restorePhase.stage !== 'idle' && (
        <div className="px-3 py-2.5 rounded-xl border border-[#D8C7A6] bg-[#FAF6EC] text-xs font-medium text-[#7A5B22] flex items-center gap-2">
          <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-[#8E7347]" />
          <span className="break-all">{restorePhase.text}</span>
        </div>
      )}

      <div className="pt-2.5 border-t border-[#E5DAC4] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#5C4E3A]">
            <CloudDownload className="w-3.5 h-3.5 text-[#8E7347]" />
            <span>WebDAV 远端备份（选择任意备份恢复）</span>
            {listState.backups.length > 0 && (
              <span className="font-mono-tech text-[10px] px-1.5 py-0.2 rounded-full bg-white border border-[#E2D6BF] text-[#786852]">
                {listState.backups.length} 份
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={listState.loading || isRestoring || busy || !hasAnyUrl}
            onClick={() => void fetchBackups(draftRef.current)}
            className="px-2 py-1 rounded-lg bg-white hover:bg-[#FAF6EC] border border-[#D8C7A6] text-[10.5px] font-semibold text-[#5C4E3A] inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
          >
            <RefreshCw
              className={`w-3 h-3 text-[#8E7347] ${listState.loading ? 'animate-spin' : ''}`}
            />
            {listState.loading ? '读取中...' : '刷新远端列表'}
          </button>
        </div>

        {listState.error ? (
          <div className="px-2.5 py-2 rounded-xl bg-rose-50/80 border border-rose-200/80 text-[11px] text-rose-700">
            {listState.error}
          </div>
        ) : listState.loading && !listState.loadedOnce ? (
          <div className="px-2.5 py-2.5 rounded-xl bg-white border border-[#ECE2CE] text-[11px] text-[#8C7A5E] flex items-center gap-1.5">
            <Loader2 className="w-3 h-3 animate-spin" />
            正在读取 WebDAV 远程目录中的备份列表...
          </div>
        ) : listState.backups.length > 0 ? (
          <div className="space-y-1.5 max-h-44 overflow-y-auto ktab-scroll pr-0.5">
            {listState.backups.map((item) => {
              const isRestoringThis = restoringFileName === item.fileName;
              const modText =
                item.lastModifiedMs > 0
                  ? new Date(item.lastModifiedMs).toLocaleString('zh-CN', {
                      year: 'numeric',
                      month: '2-digit',
                      day: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : item.lastModified || '—';
              return (
                <div
                  key={item.fileName}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white border border-[#ECE2CE] hover:border-[#D8C7A6] transition-colors text-[11px]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono-tech font-medium text-[#221F1C] truncate">
                        {item.fileName}
                      </span>
                      {!item.isKtabBackup && (
                        <span className="px-1.5 py-0.2 rounded bg-amber-50 border border-amber-200 text-[9.5px] font-semibold text-amber-800 shrink-0">
                          外部 ZIP
                        </span>
                      )}
                      {item.sizeBytes > 0 && (
                        <span className="font-mono-tech text-[10px] text-[#8C7A5E] shrink-0">
                          {formatBytes(item.sizeBytes)}
                        </span>
                      )}
                    </div>
                    <div className="font-mono-tech text-[10px] text-[#9A8A70] mt-0.5">
                      {modText}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isRestoring || busy}
                    onClick={() => requestRestore(item)}
                    className="px-2.5 py-1 rounded-lg bg-[#FAF6EC] hover:bg-[#F3EBD8] border border-[#D8C7A6] text-[11px] font-semibold text-[#7A5B22] inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-45"
                  >
                    {isRestoringThis ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <RotateCcw className="w-3 h-3" />
                    )}
                    {isRestoringThis ? '恢复中...' : '恢复'}
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="px-2.5 py-2 rounded-xl bg-white/80 border border-dashed border-[#E2D6BF] text-[11px] text-[#8C7A5E]">
            {hasAnyUrl
              ? listState.loadedOnce
                ? 'WebDAV 远程备份目录中暂无可恢复的 .zip 备份文件。'
                : '点击右上角「刷新远端列表」即可浏览 WebDAV 上的历史备份并选择恢复。'
              : '请先填写 WebDAV 服务地址，即可浏览远端备份并选择任意快照恢复。'}
          </div>
        )}
      </div>
    </div>
  );
};
