import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  ExternalLink,
  Globe,
  History,
  KeyRound,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  applySystemUpdate,
  checkSystemUpdate,
  fetchSystemUpdateStatus,
  rollbackSystemUpdate,
  saveSystemUpdateConfig,
  type SystemUpdateStatus,
  type UpdateChannel,
} from '../../auth/updateClient';
import type { UserSession } from '../../types';
import {
  getCompiledAppVersion,
  purgeStaticCachesAndReload,
} from '../../utils/staticCacheRefresh';
import type { ConfirmDialogState } from '../ConfirmDialog';

interface Props {
  userSession: UserSession | null;
  onUpdateAvailabilityChange?: (hasUpdate: boolean) => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
}

type SwitchPhase =
  | { stage: 'idle' }
  | { stage: 'downloading'; label: string }
  | { stage: 'restarting'; targetVersion: string; backupFile: string }
  | { stage: 'reloading'; targetVersion: string };

const PROXY_EXAMPLES = ['https://ghfast.top', 'https://gh-proxy.com'];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('zh-CN', { hour12: false });
}

export const UpdateTab: React.FC<Props> = ({
  userSession,
  onUpdateAvailabilityChange,
  onRequestConfirm,
}) => {
  const isAdmin = Boolean(
    userSession?.token && userSession?.serverUrl && userSession?.role === 'admin'
  );
  const compiledWebVersion = getCompiledAppVersion();

  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<SystemUpdateStatus | null>(null);

  // Configuration form state
  const [repo, setRepo] = useState('kiliter/ktab');
  const [channel, setChannel] = useState<UpdateChannel>('stable');
  const [autoCheck, setAutoCheck] = useState(true);
  const [githubProxy, setGithubProxy] = useState('');
  const [githubToken, setGithubToken] = useState('');
  const [clearToken, setClearToken] = useState(false);

  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [purgingCache, setPurgingCache] = useState(false);
  const [switchPhase, setSwitchPhase] = useState<SwitchPhase>({ stage: 'idle' });
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  const unmountedRef = useRef(false);
  const pollTimerRef = useRef<number | null>(null);
  const autoTriggeredInitialCheckRef = useRef(false);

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

  const syncStateFromStatus = useCallback(
    (next: SystemUpdateStatus, syncDraft = false) => {
      setStatus(next);
      onUpdateAvailabilityChange?.(Boolean(next.hasUpdate));
      if (syncDraft) {
        setRepo(next.config.repo || 'kiliter/ktab');
        setChannel(next.config.channel || 'stable');
        setAutoCheck(next.config.autoCheck);
        setGithubProxy(next.config.githubProxy || '');
        setGithubToken('');
        setClearToken(false);
      }
    },
    [onUpdateAvailabilityChange]
  );

  useEffect(() => {
    if (!isAdmin || !userSession?.token || !userSession?.serverUrl) return;
    const serverUrl = userSession.serverUrl;
    const token = userSession.token;
    let cancelled = false;
    setLoading(true);
    void fetchSystemUpdateStatus(serverUrl, token)
      .then((st) => {
        if (cancelled) return;
        syncStateFromStatus(st, true);

        // 首次打开「系统更新」且从未检查过远端版本时，若已开启自动检查则静默执行一次非阻塞查询
        if (
          st.config.autoCheck &&
          !st.lastCheckedAtMs &&
          !autoTriggeredInitialCheckRef.current
        ) {
          autoTriggeredInitialCheckRef.current = true;
          setChecking(true);
          void checkSystemUpdate(serverUrl, token)
            .then((checked) => {
              if (!cancelled) syncStateFromStatus(checked.status, false);
            })
            .catch(() => {})
            .finally(() => {
              if (!cancelled) setChecking(false);
            });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setFeedback({
            ok: false,
            text: err instanceof Error ? err.message : '读取系统更新状态失败',
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isAdmin, userSession?.serverUrl, userSession?.token, syncStateFromStatus]);

  const waitForProcessRotation = useCallback(
    (previousBootId: string, targetVersion: string) => {
      if (!userSession?.serverUrl || !userSession?.token) return;
      const serverUrl = userSession.serverUrl;
      const token = userSession.token;
      const startedAt = Date.now();
      const maxWaitMs = 28_000;

      const pollOnce = async () => {
        if (unmountedRef.current) return;
        try {
          const next = await fetchSystemUpdateStatus(serverUrl, token);
          if (unmountedRef.current) return;

          // 确认新 PocketBase 子进程已完成切换并通过健康门控（bootId 已轮换）
          if (next.bootId && next.bootId !== previousBootId) {
            syncStateFromStatus(next, false);
            if (
              next.lastSwitchResult === 'rolled_back' &&
              next.currentVersion !== targetVersion
            ) {
              setSwitchPhase({ stage: 'idle' });
              setFeedback({
                ok: false,
                text:
                  next.lastSwitchError ||
                  `版本 v${targetVersion} 启动自检未通过，守护进程已自动安全回滚至 v${next.currentVersion}`,
              });
              return;
            }

            setSwitchPhase({ stage: 'reloading', targetVersion: next.currentVersion });
            await purgeStaticCachesAndReload({
              broadcastVersion: next.currentVersion,
            });
            return;
          }
        } catch {
          // 热重启瞬间的短暂连接断开属于预期行为，继续轮询
        }

        if (Date.now() - startedAt >= maxWaitMs) {
          setSwitchPhase({ stage: 'idle' });
          setFeedback({
            ok: false,
            text: '等待新进程响应超时，请稍后手动点击下方「清理静态缓存并刷新」确认服务状态',
          });
          return;
        }

        pollTimerRef.current = window.setTimeout(() => {
          void pollOnce();
        }, 850);
      };

      // 预留 1.1s 让后端完成 0.8s 延迟信号触发旧进程优雅退出
      pollTimerRef.current = window.setTimeout(() => {
        void pollOnce();
      }, 1100);
    },
    [userSession?.serverUrl, userSession?.token, syncStateFromStatus]
  );

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !userSession?.token || saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await saveSystemUpdateConfig(
        userSession.serverUrl,
        userSession.token,
        {
          repo: repo.trim() || 'kiliter/ktab',
          channel,
          autoCheck,
          githubProxy: githubProxy.trim(),
          githubToken: githubToken.trim() || undefined,
          clearGithubToken: clearToken || undefined,
        }
      );
      syncStateFromStatus(res.status, true);
      setFeedback({ ok: true, text: res.message });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : '保存更新配置失败',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCheckNow = async () => {
    if (!isAdmin || !userSession?.token || checking || switchPhase.stage !== 'idle') {
      return;
    }
    setChecking(true);
    setFeedback(null);
    try {
      const res = await checkSystemUpdate(
        userSession.serverUrl,
        userSession.token,
        {
          repo: repo.trim() || 'kiliter/ktab',
          channel,
          githubProxy: githubProxy.trim(),
          githubToken: githubToken.trim() || undefined,
        }
      );
      syncStateFromStatus(res.status, false);
      setFeedback({ ok: true, text: res.message });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : '检查更新失败',
      });
    } finally {
      setChecking(false);
    }
  };

  const executeOnlineUpgrade = async () => {
    if (!isAdmin || !userSession?.token || switchPhase.stage !== 'idle') return;
    setFeedback(null);
    setSwitchPhase({
      stage: 'downloading',
      label: '正在下载 Release 更新包、校验 SHA-256 签名并自动备份 SQLite 数据库...',
    });
    try {
      // 若表单中调整了代理地址尚未点击保存，先静默持久化配置
      if (
        status &&
        (githubProxy.trim() !== status.config.githubProxy ||
          repo.trim() !== status.config.repo ||
          channel !== status.config.channel ||
          Boolean(githubToken.trim()))
      ) {
        const saved = await saveSystemUpdateConfig(
          userSession.serverUrl,
          userSession.token,
          {
            repo: repo.trim() || 'kiliter/ktab',
            channel,
            autoCheck,
            githubProxy: githubProxy.trim(),
            githubToken: githubToken.trim() || undefined,
          }
        );
        syncStateFromStatus(saved.status, false);
      }

      const res = await applySystemUpdate(userSession.serverUrl, userSession.token);
      setSwitchPhase({
        stage: 'restarting',
        targetVersion: res.targetVersion,
        backupFile: res.backupFile,
      });
      waitForProcessRotation(res.previousBootId, res.targetVersion);
    } catch (err) {
      setSwitchPhase({ stage: 'idle' });
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : '执行在线热更新失败',
      });
    }
  };

  const executeOnlineRollback = async () => {
    if (!isAdmin || !userSession?.token || switchPhase.stage !== 'idle') return;
    setFeedback(null);
    setSwitchPhase({
      stage: 'downloading',
      label: '正在创建回滚前数据库快照并准备切换至上一版本...',
    });
    try {
      const res = await rollbackSystemUpdate(
        userSession.serverUrl,
        userSession.token
      );
      setSwitchPhase({
        stage: 'restarting',
        targetVersion: res.targetVersion,
        backupFile: res.backupFile,
      });
      waitForProcessRotation(res.previousBootId, res.targetVersion);
    } catch (err) {
      setSwitchPhase({ stage: 'idle' });
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : '执行版本回滚失败',
      });
    }
  };

  const requestOnlineUpgrade = () => {
    const targetVer = status?.latest?.version || '最新版本';
    onRequestConfirm({
      title: `在线热更新至 v${targetVer}`,
      description: `系统将先通过 SHA-256 校验更新包完整性、自动创建当前 SQLite 数据库备份快照，随后由容器内守护进程在 1~3 秒内原地热重启至 v${targetVer}（若新版本 8 秒健康自检未通过将自动回滚）。确定立即升级吗？`,
      confirmText: '立即备份并在线更新',
      tone: 'warning',
      onConfirm: () => {
        void executeOnlineUpgrade();
      },
    });
  };

  const requestOnlineRollback = () => {
    if (!status?.previousVersion) return;
    const prevVer = status.previousVersion;
    onRequestConfirm({
      title: `回滚系统版本至 v${prevVer}`,
      description: `回滚前同样会自动创建当前 SQLite 数据库快照，随后容器守护进程将热切换回上一可用版本 v${prevVer} 并自动清理浏览器静态缓存。确定回滚吗？`,
      confirmText: `确认回滚至 v${prevVer}`,
      tone: 'danger',
      onConfirm: () => {
        void executeOnlineRollback();
      },
    });
  };

  const handleManualCacheRefresh = async () => {
    if (purgingCache) return;
    setPurgingCache(true);
    await purgeStaticCachesAndReload();
  };

  if (!userSession?.token) {
    return (
      <div className="space-y-4">
        <div className="p-4 rounded-2xl bg-[#FFFDF9] border border-[#C89E42]/30 flex items-start gap-3">
          <Shield className="w-5 h-5 text-[#8C6620] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="text-xs font-bold text-[#1C1917]">
              前端离线包版本 v{compiledWebVersion} · 登录后可管理服务端在线热更新
            </div>
            <p className="text-[11px] text-[#6B5B45] leading-relaxed">
              使用系统管理员账号登录 PocketBase 后端后，可在此直接检测 GitHub Releases、配置{' '}
              <code className="font-mono-tech">GITHUB_PROXY</code>{' '}
              国内下载加速，并免挂载 <code className="font-mono-tech">docker.sock</code>{' '}
              一键在线升级或回滚。
            </p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#FFFDF9] border border-[#C89E42]/25 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-[#1C1917]">
              前端静态资源缓存强制刷新
            </div>
            <div className="text-[11px] text-[#786852] mt-0.5">
              清空浏览器 CacheStorage 与 Service Worker 静态缓存并重新加载最新界面
            </div>
          </div>
          <button
            type="button"
            disabled={purgingCache}
            onClick={() => void handleManualCacheRefresh()}
            className="px-3 py-1.5 rounded-xl bg-[#EFE4CF]/80 hover:bg-[#E7D7B8] text-[#1C1917] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${purgingCache ? 'animate-spin' : ''}`} />
            <span>清缓存并刷新</span>
          </button>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="space-y-4">
        <div className="p-4 rounded-2xl bg-[#FFFDF9] border border-[#C89E42]/30 flex items-start gap-3">
          <Shield className="w-5 h-5 text-[#8C6620] shrink-0 mt-0.5" />
          <div>
            <div className="text-xs font-bold text-[#1C1917]">
              当前前端版本 v{compiledWebVersion}（仅系统管理员可执行服务端在线更新）
            </div>
            <p className="text-[11px] text-[#6B5B45] mt-1">
              你当前登录的是普通成员账号；如需升级服务端版本，请切换管理员账号操作。若界面静态资源滞后，可点击下方按钮刷新本地缓存。
            </p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#FFFDF9] border border-[#C89E42]/25 flex items-center justify-between gap-3">
          <div className="text-xs font-semibold text-[#1C1917]">
            清理本地 PWA / 静态资源缓存并刷新
          </div>
          <button
            type="button"
            disabled={purgingCache}
            onClick={() => void handleManualCacheRefresh()}
            className="px-3 py-1.5 rounded-xl codex-fast-btn text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${purgingCache ? 'animate-spin' : ''}`} />
            <span>立即刷新缓存</span>
          </button>
        </div>
      </div>
    );
  }

  const currentVer = status?.currentVersion || compiledWebVersion;
  const webSkewed =
    Boolean(status?.currentVersion) &&
    status!.currentVersion !== compiledWebVersion;

  return (
    <div className="space-y-5">
      {/* 1. 正在热切换实时进度遮罩卡 */}
      {switchPhase.stage !== 'idle' && (
        <div className="p-4 rounded-2xl bg-[#171512] text-[#FAF6EE] ring-1 ring-[#D4AF37]/75 space-y-2.5">
          <div className="flex items-center gap-2.5">
            <Loader2 className="w-4 h-4 text-[#E5C158] animate-spin shrink-0" />
            <span className="font-display font-bold text-xs text-[#F5E1A4]">
              {switchPhase.stage === 'downloading' && switchPhase.label}
              {switchPhase.stage === 'restarting' &&
                `守护进程正在原地热重启至 v${switchPhase.targetVersion}（正在执行 /api/health 健康自检）...`}
              {switchPhase.stage === 'reloading' &&
                `v${switchPhase.targetVersion} 已就绪！正在清理静态资源缓存并刷新工作台...`}
            </span>
          </div>
          {switchPhase.stage === 'restarting' && switchPhase.backupFile && (
            <div className="font-mono-tech text-[10.5px] text-[#C8B99E] pl-6">
              已生成升级前 SQLite 快照：{switchPhase.backupFile}
            </div>
          )}
        </div>
      )}

      {/* 2. 守护进程自动回滚告警提示 */}
      {status?.lastSwitchResult === 'rolled_back' && status.lastSwitchError && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-400/60 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-[11.5px] text-amber-950 leading-relaxed">
            <span className="font-bold">自动回滚保护已生效：</span>
            {status.lastSwitchError}
          </div>
        </div>
      )}

      {/* 3. 前端内存 Bundle 与服务端运行版本不一致提示 */}
      {webSkewed && (
        <div className="p-3.5 rounded-2xl bg-[#FFF8E7] border border-[#D4AF37]/70 flex items-center justify-between gap-3">
          <div className="text-[11.5px] text-[#3C3120]">
            <span className="font-bold">检测到前端静态缓存滞后：</span>
            当前浏览器内存为 <code className="font-mono-tech">v{compiledWebVersion}</code>
            ，服务端已运行 <code className="font-mono-tech">v{status?.currentVersion}</code>
          </div>
          <button
            type="button"
            onClick={() => void handleManualCacheRefresh()}
            className="px-3 py-1.5 rounded-xl codex-fast-btn text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>立即刷新前端</span>
          </button>
        </div>
      )}

      {/* 4. 操作反馈提示条 */}
      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
            feedback.ok
              ? 'bg-emerald-50/90 border-emerald-400/50 text-emerald-900'
              : 'bg-rose-50/90 border-rose-300/60 text-rose-900'
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          )}
          <span className="leading-relaxed">{feedback.text}</span>
        </div>
      )}

      {/* 5. 当前版本与容器守护状态总览卡 */}
      <section className="p-4 rounded-2xl bg-[#FFFDF9] border border-[#C89E42]/30 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#171512] text-[#F5E1A4] ring-1 ring-[#D4AF37]/65 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-display font-bold text-sm text-[#1C1917]">
                  ktab v{currentVer}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full font-mono-tech text-[10px] font-semibold ${
                    status?.supervised
                      ? 'bg-emerald-500/12 text-emerald-800 border border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-800 border border-amber-500/30'
                  }`}
                >
                  {status?.supervised
                    ? `守护热更已就绪 (${status.activeSource === 'ota' ? 'OTA 热更包' : '镜像基线'})`
                    : '旧版直启容器（需重建一次镜像）'}
                </span>
              </div>
              <div className="font-mono-tech text-[10.5px] text-[#786852] mt-0.5">
                镜像基线 v{status?.imageVersion || currentVer}
                {status?.commit && status.commit !== 'unknown'
                  ? ` · commit ${status.commit.slice(0, 8)}`
                  : ''}
                {status?.lastCheckedAt
                  ? ` · 上次检查 ${formatDateTime(status.lastCheckedAt)}`
                  : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={purgingCache || switchPhase.stage !== 'idle'}
              onClick={() => void handleManualCacheRefresh()}
              title="强制清空浏览器 CacheStorage 与 Service Worker 缓存并重新加载"
              className="px-2.5 py-1.5 rounded-xl bg-[#F5ECDB]/85 hover:bg-[#EFE2C8] text-[#4A3E2D] text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${purgingCache ? 'animate-spin' : ''}`}
              />
              <span>清静态缓存</span>
            </button>

            <button
              type="button"
              disabled={checking || loading || switchPhase.stage !== 'idle'}
              onClick={() => void handleCheckNow()}
              className="px-3 py-1.5 rounded-xl codex-fast-btn text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {checking ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>检查中...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>检查更新</span>
                </>
              )}
            </button>
          </div>
        </div>

        {status && !status.supervised && (
          <div className="p-3 rounded-xl bg-[#FBF4E4] border border-[#D4AF37]/40 text-[11px] text-[#5C4A2B] leading-relaxed">
            当前后端容器尚未通过新版 <code className="font-mono-tech">/pb/entrypoint.sh</code>{' '}
            守护进程启动（可能仍在使用旧版 4 目录挂载编排）。在服务器执行一次{' '}
            <code className="font-mono-tech font-semibold">
              docker compose up -d --build
            </code>{' '}
            后，后续版本即可全部在此页面免 <code className="font-mono-tech">docker.sock</code>{' '}
            一键在线升级与回滚。
          </div>
        )}

        {/* 远端新版本 / 最新 Release 详情卡 */}
        {status?.latest && (
          <div
            className={`p-3.5 rounded-xl border space-y-2.5 ${
              status.hasUpdate
                ? 'bg-[#FFF9EB] border-[#D4AF37]/75'
                : 'bg-[#FAF6EE]/70 border-[#C89E42]/25'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-display font-bold text-xs text-[#1C1917]">
                  远端最新 Release：v{status.latest.version}
                </span>
                {status.hasUpdate ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#171512] text-[#F5E1A4] ring-1 ring-[#D4AF37]/60">
                    可在线升级
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/12 text-emerald-800">
                    当前已是最新
                  </span>
                )}
                {status.latest.assetSize > 0 && (
                  <span className="font-mono-tech text-[10px] text-[#786852]">
                    {formatBytes(status.latest.assetSize)}
                  </span>
                )}
              </div>

              {status.latest.htmlUrl && (
                <a
                  href={status.latest.htmlUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8C6620] hover:text-[#1C1917]"
                >
                  <span>查看 GitHub Release</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            {status.latest.sha256 && (
              <div className="font-mono-tech text-[10px] text-[#8C7A5B] truncate">
                SHA-256: {status.latest.sha256}
              </div>
            )}

            {status.latest.notes && (
              <pre className="max-h-36 overflow-y-auto ktab-scroll p-2.5 rounded-lg bg-[#FFFDF9] border border-[#C89E42]/20 text-[11px] text-[#3C3326] whitespace-pre-wrap font-sans leading-relaxed">
                {status.latest.notes}
              </pre>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {status.canRollback && status.previousVersion && (
                <button
                  type="button"
                  disabled={switchPhase.stage !== 'idle'}
                  onClick={requestOnlineRollback}
                  className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-300/70 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>回滚至 v{status.previousVersion}</span>
                </button>
              )}

              {status.hasUpdate && (
                <button
                  type="button"
                  disabled={!status.supervised || switchPhase.stage !== 'idle'}
                  onClick={requestOnlineUpgrade}
                  className="px-3.5 py-1.5 rounded-xl codex-fast-btn text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <ArrowUpCircle className="w-3.5 h-3.5" />
                  <span>立即在线更新至 v{status.latest.version}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {!status?.latest && status?.canRollback && status.previousVersion && (
          <div className="flex items-center justify-between pt-2 border-t border-[#C89E42]/20">
            <span className="text-[11px] text-[#6B5B45]">
              本地持久化卷保留有上一可用版本 <code className="font-mono-tech">v{status.previousVersion}</code>
            </span>
            <button
              type="button"
              disabled={switchPhase.stage !== 'idle'}
              onClick={requestOnlineRollback}
              className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-300/70 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>回滚至 v{status.previousVersion}</span>
            </button>
          </div>
        )}
      </section>

      {/* 6. 更新通道与 GITHUB_PROXY 国内加速设置（借鉴 MoviePilot V3） */}
      <form
        onSubmit={(e) => void handleSaveConfig(e)}
        className="p-4 rounded-2xl bg-[#FFFDF9] border border-[#C89E42]/30 space-y-3.5"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#8C6620]" />
            <h3 className="font-display font-bold text-xs text-[#1C1917]">
              更新源与 GITHUB_PROXY 加速配置
            </h3>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-[#3C3326] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoCheck}
              onChange={(e) => setAutoCheck(e.target.checked)}
              className="accent-[#171512] rounded cursor-pointer"
            />
            <span>后台定时检测新版本并提示</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#5C4E3A] mb-1">
              GitHub 仓库路径
            </label>
            <input
              type="text"
              value={repo}
              onChange={(e) => setRepo(e.target.value)}
              placeholder="kiliter/ktab"
              className="w-full px-3 py-2 rounded-xl bg-white border border-[#C89E42]/35 focus:border-[#D4AF37] text-xs font-mono-tech text-[#1C1917] outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#5C4E3A] mb-1">
              发布通道
            </label>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F5ECDB]/75 border border-[#C89E42]/25">
              {(['stable', 'beta'] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannel(ch)}
                  className={`py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    channel === ch
                      ? 'bg-[#171512] text-[#F5E1A4]'
                      : 'text-[#5C4E3A] hover:text-[#1C1917]'
                  }`}
                >
                  {ch === 'stable' ? '稳定版 (Stable)' : '预览版 (Beta)'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label className="text-[11px] font-semibold text-[#5C4E3A]">
              GitHub 下载加速代理（GITHUB_PROXY，可选）
            </label>
            <div className="flex items-center gap-1">
              {PROXY_EXAMPLES.map((px) => (
                <button
                  key={px}
                  type="button"
                  onClick={() => setGithubProxy(px)}
                  className="px-2 py-0.5 rounded-md bg-[#F5ECDB] hover:bg-[#EBDDbf] text-[10px] font-mono-tech text-[#6B5322] cursor-pointer"
                >
                  {px.replace('https://', '')}
                </button>
              ))}
              {githubProxy && (
                <button
                  type="button"
                  onClick={() => setGithubProxy('')}
                  className="px-2 py-0.5 rounded-md bg-stone-100 hover:bg-stone-200 text-[10px] text-[#6B5B45] cursor-pointer"
                >
                  直连
                </button>
              )}
            </div>
          </div>
          <input
            type="url"
            value={githubProxy}
            onChange={(e) => setGithubProxy(e.target.value)}
            placeholder="留空为直连 GitHub；国内网络可填如 https://ghfast.top"
            className="w-full px-3 py-2 rounded-xl bg-white border border-[#C89E42]/35 focus:border-[#D4AF37] text-xs font-mono-tech text-[#1C1917] outline-none"
          />
          <p className="text-[10.5px] text-[#8C7A5B] mt-1">
            拉取 Release 更新包与 <code className="font-mono-tech">.sha256</code>{' '}
            校验文件时优先走代理前缀加速，代理不可达时自动回退官方源站。
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label className="text-[11px] font-semibold text-[#5C4E3A] inline-flex items-center gap-1">
              <KeyRound className="w-3 h-3 text-[#8C6620]" />
              <span>GitHub Token（可选，解除匿名 API 60 次/小时限流）</span>
            </label>
            {status?.config.hasGithubToken && (
              <label className="inline-flex items-center gap-1.5 text-[10.5px] text-rose-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearToken}
                  onChange={(e) => setClearToken(e.target.checked)}
                  className="accent-rose-700 cursor-pointer"
                />
                <span>清空已保存 Token</span>
              </label>
            )}
          </div>
          <input
            type="password"
            value={githubToken}
            disabled={clearToken}
            onChange={(e) => setGithubToken(e.target.value)}
            placeholder={
              status?.config.hasGithubToken
                ? '已加密保存 Token（留空保持不变，输入新值可覆盖）'
                : 'ghp_...（公开仓库不填也可通过页面重定向兜底检测稳定版）'
            }
            className="w-full px-3 py-2 rounded-xl bg-white border border-[#C89E42]/35 focus:border-[#D4AF37] text-xs font-mono-tech text-[#1C1917] outline-none disabled:opacity-50"
          />
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={saving || switchPhase.stage !== 'idle'}
            className="px-4 py-1.5 rounded-xl codex-fast-btn text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>保存更新配置</span>
          </button>
        </div>
      </form>

      {/* 7. 升级与回滚历史审计记录 */}
      {status && status.history.length > 0 && (
        <section className="p-4 rounded-2xl bg-[#FFFDF9] border border-[#C89E42]/30 space-y-2.5">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#8C6620]" />
            <h3 className="font-display font-bold text-xs text-[#1C1917]">
              最近升级与回滚记录
            </h3>
          </div>
          <div className="space-y-1.5 max-h-44 overflow-y-auto ktab-scroll pr-1">
            {status.history.map((item, idx) => (
              <div
                key={`${item.at}-${idx}`}
                className="p-2.5 rounded-xl bg-[#FAF6EE]/80 border border-[#C89E42]/20 text-[11px] flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold text-[#1C1917]">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        item.ok ? 'bg-emerald-600' : 'bg-rose-600'
                      }`}
                    />
                    <span>
                      {item.action === 'rollback' ? '版本回滚' : '在线升级'}：v
                      {item.fromVersion} → v{item.version}
                    </span>
                  </div>
                  <div className="text-[10.5px] text-[#786852] truncate mt-0.5">
                    {item.message}
                    {item.backupFile ? ` · 备份 ${item.backupFile}` : ''}
                  </div>
                </div>
                <span className="font-mono-tech text-[10px] text-[#8C7A5B] shrink-0">
                  {formatDateTime(item.at)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
