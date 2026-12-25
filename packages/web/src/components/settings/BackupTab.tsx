import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Database,
  Download,
  HardDriveDownload,
  Link2,
  Loader2,
  Save,
  Shield,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  downloadSqliteBackup,
  fetchWebdavConfig,
  saveWebdavConfig,
  testWebdavConnection,
  triggerWebdavBackup,
  type WebdavBackupConfig,
  type WebdavDraftCredentials,
} from '../../auth/webdavClient';
import type { UserSession } from '../../types';
import type { ConfirmDialogState } from '../ConfirmDialog';
import { WebdavRemoteRestoreSection } from './WebdavRemoteRestoreSection';

interface Props {
  userSession: UserSession | null;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onResetDemo: () => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const BackupTab: React.FC<Props> = ({
  userSession,
  onExportJson,
  onImportJson,
  onResetDemo,
  onRequestConfirm,
  onClose,
}) => {
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  const isAdmin = Boolean(
    userSession?.token && userSession?.serverUrl && userSession?.role === 'admin'
  );

  const [wdLoading, setWdLoading] = useState(false);
  const [wdConfig, setWdConfig] = useState<WebdavBackupConfig | null>(null);
  const [wdEnabled, setWdEnabled] = useState(false);
  const [wdUrl, setWdUrl] = useState('');
  const [wdUsername, setWdUsername] = useState('');
  const [wdPassword, setWdPassword] = useState('');
  const [wdRemoteDir, setWdRemoteDir] = useState('ktab-backups');
  const [wdInterval, setWdInterval] = useState(24);
  const [wdKeepLocal, setWdKeepLocal] = useState(5);

  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [downloadingDb, setDownloadingDb] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [remoteRefreshSeq, setRemoteRefreshSeq] = useState(0);
  const [wdFeedback, setWdFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isAdmin || !userSession?.token || !userSession?.serverUrl) return;
    let cancelled = false;
    setWdLoading(true);
    void fetchWebdavConfig(userSession.serverUrl, userSession.token)
      .then((cfg) => {
        if (cancelled) return;
        setWdConfig(cfg);
        setWdEnabled(cfg.enabled);
        setWdUrl(cfg.url);
        setWdUsername(cfg.username);
        setWdRemoteDir(cfg.remoteDir ?? '');
        setWdInterval(cfg.autoIntervalHours);
        setWdKeepLocal(cfg.keepLocalCount || 5);
      })
      .catch((err) => {
        if (!cancelled) {
          setWdFeedback({
            ok: false,
            text: err instanceof Error ? err.message : '加载 WebDAV 备份配置失败',
          });
        }
      })
      .finally(() => {
        if (!cancelled) setWdLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, userSession?.serverUrl, userSession?.token]);

  const draftCredentials = useMemo<WebdavDraftCredentials>(
    () => ({
      url: wdUrl.trim() || undefined,
      username: wdUsername.trim(),
      password: wdPassword || undefined,
      remoteDir: wdRemoteDir.trim(),
    }),
    [wdPassword, wdRemoteDir, wdUrl, wdUsername]
  );

  const handleSaveWebdav = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !userSession?.token || saving || restoring) return;
    setSaving(true);
    setWdFeedback(null);
    try {
      const res = await saveWebdavConfig(userSession.serverUrl, userSession.token, {
        enabled: wdEnabled,
        url: wdUrl.trim(),
        username: wdUsername.trim(),
        password: wdPassword || undefined,
        remoteDir: wdRemoteDir.trim(),
        autoIntervalHours: wdInterval,
        keepLocalCount: wdKeepLocal,
      });
      setWdConfig(res.config);
      setWdPassword('');
      setWdFeedback({ ok: true, text: res.message });
      if (res.config.url) {
        setRemoteRefreshSeq((n) => n + 1);
      }
    } catch (err) {
      setWdFeedback({
        ok: false,
        text: err instanceof Error ? err.message : '保存 WebDAV 配置失败',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestWebdav = async () => {
    if (!isAdmin || !userSession?.token || testing || restoring) return;
    setTesting(true);
    setWdFeedback(null);
    try {
      const res = await testWebdavConnection(userSession.serverUrl, userSession.token, {
        url: wdUrl.trim(),
        username: wdUsername.trim(),
        password: wdPassword || undefined,
      });
      setWdFeedback({ ok: res.ok, text: res.message });
    } catch (err) {
      setWdFeedback({
        ok: false,
        text: err instanceof Error ? err.message : '测试 WebDAV 连接失败',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleRunWebdavBackup = async () => {
    if (!isAdmin || !userSession?.token || backingUp || restoring) return;
    setBackingUp(true);
    setWdFeedback(null);
    try {
      if (wdUrl.trim()) {
        const saved = await saveWebdavConfig(userSession.serverUrl, userSession.token, {
          enabled: wdEnabled,
          url: wdUrl.trim(),
          username: wdUsername.trim(),
          password: wdPassword || undefined,
          remoteDir: wdRemoteDir.trim(),
          autoIntervalHours: wdInterval,
          keepLocalCount: wdKeepLocal,
        });
        setWdConfig(saved.config);
        setWdPassword('');
      }
      const res = await triggerWebdavBackup(userSession.serverUrl, userSession.token);
      if (res.config) setWdConfig(res.config);
      setWdFeedback({
        ok: res.ok,
        text:
          res.ok && res.fileName
            ? `${res.message} · ${res.fileName} (${formatBytes(res.sizeBytes || 0)})`
            : res.message,
      });
      if (res.ok) {
        setRemoteRefreshSeq((n) => n + 1);
      }
    } catch (err) {
      setWdFeedback({
        ok: false,
        text: err instanceof Error ? err.message : '执行 SQLite WebDAV 备份失败',
      });
    } finally {
      setBackingUp(false);
    }
  };

  const handleDownloadSqlite = async () => {
    if (!isAdmin || !userSession?.token || downloadingDb || restoring) return;
    setDownloadingDb(true);
    setWdFeedback(null);
    try {
      const name = await downloadSqliteBackup(userSession.serverUrl, userSession.token);
      setWdFeedback({ ok: true, text: `已生成并下载全量 SQLite 备份包：${name}` });
    } catch (err) {
      setWdFeedback({
        ok: false,
        text: err instanceof Error ? err.message : '下载 SQLite 备份失败',
      });
    } finally {
      setDownloadingDb(false);
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onImportJson(file);
    setImportFeedback(`已从 ${file.name} 恢复配置与 Link`);
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => {
      feedbackTimerRef.current = null;
      setImportFeedback(null);
    }, 2600);
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      {/* 1. SQLite -> WebDAV Cloud Backup & Restore (System Admin) */}
      <div className="p-4 rounded-2xl bg-[#FCFBF7] border border-[#DDD0B6] space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[#8E7347]" />
            <span className="text-xs font-bold text-[#1E1B18]">
              PocketBase SQLite · WebDAV 云端备份
            </span>
            {wdConfig && (
              <span className="font-mono-tech text-[10px] px-2 py-0.5 rounded-full bg-white border border-[#E2D6BF] text-[#786852]">
                data.db {formatBytes(wdConfig.dbSizeBytes)}
              </span>
            )}
          </div>
          {isAdmin ? (
            <button
              type="button"
              disabled={downloadingDb || restoring}
              onClick={() => void handleDownloadSqlite()}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#FAF6EC] border border-[#D8C7A6] text-[11px] font-semibold text-[#7A5B22] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              {downloadingDb ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <HardDriveDownload className="w-3 h-3" />
              )}
              本地下载 SQLite (.zip)
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 text-[10.5px] text-[#8C7A5E]">
              <Shield className="w-3 h-3" />
              仅系统管理员可配置
            </span>
          )}
        </div>

        {isAdmin && userSession ? (
          wdLoading ? (
            <div className="py-4 text-xs text-[#8C7A5E] flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              正在加载 WebDAV 备份配置...
            </div>
          ) : (
            <form onSubmit={(e) => void handleSaveWebdav(e)} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-[#5C4E3A] mb-1">
                    WebDAV 服务地址（兼容坚果云 / 群晖 NAS / Alist / Nextcloud）
                  </label>
                  <input
                    value={wdUrl}
                    onChange={(e) => setWdUrl(e.target.value)}
                    placeholder="https://dav.jianguoyun.com/dav 或 https://nas.yourdomain.com:5006"
                    className="w-full px-3 py-1.5 rounded-xl bg-white border border-[#E2D6BF] font-mono-tech text-xs text-[#221F1C] outline-none focus:border-[#B89A62]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#5C4E3A] mb-1">
                    远程目录（留空则直接使用上方地址根目录）
                  </label>
                  <input
                    value={wdRemoteDir}
                    onChange={(e) => setWdRemoteDir(e.target.value)}
                    placeholder="ktab-backups"
                    className="w-full px-3 py-1.5 rounded-xl bg-white border border-[#E2D6BF] font-mono-tech text-xs text-[#221F1C] outline-none focus:border-[#B89A62]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#5C4E3A] mb-1">
                    定时自动备份周期
                  </label>
                  <select
                    value={wdInterval}
                    onChange={(e) => setWdInterval(Number(e.target.value))}
                    className="w-full px-3 py-1.5 rounded-xl bg-white border border-[#E2D6BF] text-xs text-[#221F1C] outline-none focus:border-[#B89A62]"
                  >
                    <option value={0}>仅手动触发</option>
                    <option value={6}>每 6 小时自动备份</option>
                    <option value={12}>每 12 小时自动备份</option>
                    <option value={24}>每天自动备份一次</option>
                    <option value={168}>每周自动备份一次</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#5C4E3A] mb-1">
                    WebDAV 用户名
                  </label>
                  <input
                    value={wdUsername}
                    onChange={(e) => setWdUsername(e.target.value)}
                    placeholder="账号 / 邮箱"
                    className="w-full px-3 py-1.5 rounded-xl bg-white border border-[#E2D6BF] text-xs text-[#221F1C] outline-none focus:border-[#B89A62]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#5C4E3A] mb-1">
                    WebDAV 密码 / 应用专用密码
                  </label>
                  <input
                    type="password"
                    value={wdPassword}
                    onChange={(e) => setWdPassword(e.target.value)}
                    placeholder={
                      wdConfig?.hasPassword
                        ? '已加密保存（留空则保持原密码不变）'
                        : '输入 WebDAV 访问密码'
                    }
                    className="w-full px-3 py-1.5 rounded-xl bg-white border border-[#E2D6BF] text-xs text-[#221F1C] outline-none focus:border-[#B89A62]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#3C3326] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wdEnabled}
                    onChange={(e) => setWdEnabled(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#8E7347] rounded cursor-pointer"
                  />
                  开启后台定时自动备份至 WebDAV
                </label>

                <div className="flex items-center gap-1.5 text-[11px] text-[#786852]">
                  <span>本地保留份数</span>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={wdKeepLocal}
                    onChange={(e) => setWdKeepLocal(Math.max(1, Number(e.target.value) || 5))}
                    className="w-14 px-2 py-0.5 rounded-lg bg-white border border-[#E2D6BF] font-mono-tech text-xs text-center text-[#221F1C] outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={testing || restoring || !wdUrl.trim()}
                  onClick={() => void handleTestWebdav()}
                  className="px-3 py-1.5 rounded-xl bg-white hover:bg-[#FAF6EC] border border-[#D8C7A6] text-xs font-semibold text-[#5C4E3A] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  {testing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5 text-[#8E7347]" />
                  )}
                  测试连接
                </button>

                <button
                  type="submit"
                  disabled={saving || restoring}
                  className="px-3 py-1.5 rounded-xl bg-white hover:bg-[#FAF6EC] border border-[#D8C7A6] text-xs font-semibold text-[#221F1C] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5 text-[#8E7347]" />
                  )}
                  保存配置
                </button>

                <button
                  type="button"
                  disabled={backingUp || restoring || !wdUrl.trim()}
                  onClick={() => void handleRunWebdavBackup()}
                  className="ml-auto px-3.5 py-1.5 rounded-xl codex-fast-btn text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  {backingUp ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#DFC695]" />
                  ) : (
                    <CloudUpload className="w-3.5 h-3.5 text-[#DFC695]" />
                  )}
                  {backingUp ? '正在快照并上传...' : '立即备份 SQLite 到 WebDAV'}
                </button>
              </div>

              {wdFeedback && (
                <div
                  className={`px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 ${
                    wdFeedback.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}
                >
                  {wdFeedback.ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="break-all">{wdFeedback.text}</span>
                </div>
              )}

              <WebdavRemoteRestoreSection
                userSession={userSession}
                savedUrl={wdConfig?.url || ''}
                draft={draftCredentials}
                refreshSeq={remoteRefreshSeq}
                busy={backingUp || saving || testing}
                formatBytes={formatBytes}
                onRestoringChange={setRestoring}
                onFeedback={setWdFeedback}
                onRequestConfirm={onRequestConfirm}
              />

              {wdConfig &&
                Array.isArray(wdConfig.history) &&
                wdConfig.history.some(
                  (item) => item && typeof item === 'object' && Boolean(item.fileName)
                ) && (
                  <div className="pt-2 border-t border-[#E5DAC4] space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#786852]">
                      最近 WebDAV SQLite 备份记录
                    </div>
                    <div className="space-y-1 max-h-32 overflow-y-auto ktab-scroll pr-0.5">
                      {wdConfig.history
                        .filter(
                          (item) => item && typeof item === 'object' && Boolean(item.fileName)
                        )
                        .slice(0, 6)
                        .map((item, idx) => (
                          <div
                            key={`${item.fileName}-${idx}`}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-[#ECE2CE] text-[11px]"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  item.ok ? 'bg-emerald-500' : 'bg-rose-500'
                                }`}
                              />
                              <span className="font-mono-tech text-[#221F1C] truncate">
                                {item.fileName}
                              </span>
                              <span className="font-mono-tech text-[10px] text-[#8C7A5E] shrink-0">
                                {formatBytes(item.sizeBytes)}
                              </span>
                            </div>
                            <span className="font-mono-tech text-[10px] text-[#8C7A5E] shrink-0">
                              {new Date(item.at).toLocaleString('zh-CN', {
                                month: '2-digit',
                                day: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
            </form>
          )
        ) : (
          <p className="text-xs text-[#786852] leading-relaxed">
            服务端全量 SQLite 数据库（含所有用户的 Link、分组、文件夹与图标资源）支持由系统管理员配置 WebDAV 定时快照备份、远端恢复或本地下载。
          </p>
        )}
      </div>

      {/* 2. Personal Workspace JSON Export / Import */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onExportJson}
          className="p-4 rounded-2xl bg-slate-50/80 hover:bg-white border border-slate-200/80 text-left transition-all cursor-pointer group"
        >
          <Download className="w-5 h-5 text-sky-600 mb-2 group-hover:translate-y-0.5 transition-transform" />
          <div className="text-xs font-bold text-slate-900">导出个人 JSON 备份</div>
          <div className="text-[11px] text-slate-500 mt-1">
            包含当前账号的所有分组、多环境 Link、文件夹、搜索引擎与外观参数
          </div>
        </button>

        <label className="p-4 rounded-2xl bg-slate-50/80 hover:bg-white border border-slate-200/80 text-left transition-all cursor-pointer group">
          <Upload className="w-5 h-5 text-indigo-600 mb-2 group-hover:-translate-y-0.5 transition-transform" />
          <div className="text-xs font-bold text-slate-900">从 JSON 文件恢复</div>
          <div className="text-[11px] text-slate-500 mt-1">
            选择之前导出的 ktab-backup.json 一键覆盖导入
          </div>
          <input
            type="file"
            accept="application/json"
            onChange={handleImportFile}
            className="hidden"
          />
        </label>
      </div>

      {importFeedback && (
        <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
          {importFeedback}
        </div>
      )}

      <div className="p-4 rounded-2xl bg-rose-50/60 border border-rose-200/70 flex items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold text-rose-800">重置全部本地数据</div>
          <div className="text-[11px] text-rose-600/80 mt-0.5">
            清空当前浏览器 IndexedDB 与快照缓存并恢复初始工作台
          </div>
        </div>
        <button
          type="button"
          onClick={() =>
            onRequestConfirm({
              title: '重置全部本地数据？',
              description: '将清空当前浏览器本地缓存的分组、Link、文件夹、自定义壁纸与外观参数。',
              confirmText: '确认重置',
              onConfirm: () => {
                onResetDemo();
                onClose();
              },
            })
          }
          className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
        >
          立即重置
        </button>
      </div>
    </div>
  );
};
