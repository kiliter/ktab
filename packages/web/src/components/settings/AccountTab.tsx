import React, { useEffect } from 'react';
import { Chrome, LogIn, LogOut, Shield } from 'lucide-react';
import { fetchAccountSecurity } from '../../auth/webauthnClient';
import { isRunningInExtensionHost } from '../../bridge/extensionBridge';
import type { SecuritySettings, SyncLogEntry, UserSession } from '../../types';
import type { ConfirmDialogState } from '../ConfirmDialog';
import { AdminUsersSection } from './account/AdminUsersSection';
import { AgentTokenSection } from './account/AgentTokenSection';
import { PasskeySection } from './account/PasskeySection';
import { TotpSection } from './account/TotpSection';

interface Props {
  userSession: UserSession | null;
  security: SecuritySettings;
  syncLogs: SyncLogEntry[];
  onChangeSecurity: (next: SecuritySettings) => void;
  onTriggerSync: () => void;
  onLogout: () => void;
  onOpenAuthPage: () => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
  onClose: () => void;
}

export const AccountTab: React.FC<Props> = ({
  userSession,
  security,
  syncLogs,
  onChangeSecurity,
  onTriggerSync,
  onLogout,
  onOpenAuthPage,
  onRequestConfirm,
  onClose,
}) => {
  const inExtension = isRunningInExtensionHost();
  const isAdmin = userSession?.role === 'admin';

  // Refresh Passkey list & TOTP status when opening Account settings
  useEffect(() => {
    if (!userSession?.token || !userSession?.serverUrl) return;
    let cancelled = false;
    void fetchAccountSecurity(userSession.serverUrl, userSession.token)
      .then((remoteSec) => {
        if (!cancelled) onChangeSecurity(remoteSec);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userSession?.serverUrl, userSession?.token]);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Pinned Account Header Card (never scrolls out of view) */}
      <div className="shrink-0 px-4 py-3 sm:px-6 sm:pt-5 sm:pb-4 border-b border-[#C89E42]/20">
        {userSession ? (
          <div className="p-4 rounded-2xl bg-gradient-to-br from-sky-50/90 to-indigo-50/70 border border-sky-200/70 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-slate-950 ring-1 ring-amber-400/40 text-amber-400 font-display font-bold text-lg flex items-center justify-center shadow-md">
                {userSession.displayName.slice(0, 1).toUpperCase()}
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <span>{userSession.displayName}</span>
                  {isAdmin && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#FAF6EC] border border-[#C9AE7C] text-[10px] font-semibold text-[#8E7347]">
                      <Shield className="w-2.5 h-2.5" />
                      系统管理员
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-600">{userSession.email}</div>
                <div className="font-mono-tech text-[10.5px] text-sky-700 mt-0.5">
                  节点：{userSession.serverUrl}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onTriggerSync}
                className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-800 hover:border-sky-300 cursor-pointer"
              >
                立即同步
              </button>
              <button
                type="button"
                onClick={() =>
                  onRequestConfirm({
                    title: '确认退出登录？',
                    description: '退出后将暂停 PocketBase 云同步并前往登录页，本地缓存数据不会丢失。',
                    confirmText: '退出登录',
                    tone: 'warning',
                    onConfirm: () => {
                      onLogout();
                      onClose();
                    },
                  })
                }
                className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                退出登录
              </button>
            </div>
          </div>
        ) : (
          <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-3">
            <div className="text-sm font-bold text-slate-900">当前为本地离线模式</div>
            <p className="text-xs text-slate-500">
              连接你的私有 PocketBase 节点后，可开启多设备 SSE 实时同步与图标云端持久化
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuthPage();
              }}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              前往登录页
            </button>
          </div>
        )}
      </div>

      {/* Independent Scrollable Security & Token Sections */}
      <div className="flex-1 min-h-0 overflow-y-auto ktab-scroll px-4 py-3.5 sm:px-6 sm:py-4 space-y-4">
        {isAdmin && userSession?.token && (
          <AdminUsersSection userSession={userSession} onRequestConfirm={onRequestConfirm} />
        )}

        <PasskeySection
          userSession={userSession}
          security={security}
          onChangeSecurity={onChangeSecurity}
          onRequestConfirm={onRequestConfirm}
        />

        <TotpSection
          userSession={userSession}
          security={security}
          onChangeSecurity={onChangeSecurity}
        />

        <AgentTokenSection
          userSession={userSession}
          onRequestConfirm={onRequestConfirm}
        />

        <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Chrome className="w-4 h-4 text-sky-600" />
              Chrome 扩展桥接状态
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                inExtension
                  ? 'bg-emerald-500/12 text-emerald-700'
                  : 'bg-slate-200/70 text-slate-600'
              }`}
            >
              {inExtension ? '已连接薄壳扩展（Token 已共享）' : '独立 PWA 模式'}
            </span>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            新标签页通过 postMessage 与薄壳扩展安全同步登录凭证与 64px 防闪白底图，点击浏览器插件图标或右键收藏网页时自动直传图标到云服务器。
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-slate-800">最近同步记录</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuthPage();
              }}
              className="text-[11px] font-semibold text-sky-600 hover:text-sky-700 cursor-pointer"
            >
              打开登录页 →
            </button>
          </div>
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {syncLogs.map((log) => (
              <div
                key={log.id}
                className="flex items-center gap-2 text-[11px] px-2.5 py-1.5 rounded-lg bg-white border border-slate-100"
              >
                <span className="font-mono-tech text-[10px] text-slate-400">{log.time}</span>
                <span className="text-slate-700">{log.message}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
