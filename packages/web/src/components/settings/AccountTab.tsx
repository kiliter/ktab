import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Chrome,
  Copy,
  Fingerprint,
  KeyRound,
  LogIn,
  LogOut,
  QrCode,
  Shield,
  Smartphone,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  createAdminUser,
  deleteAdminUser,
  deletePasskeyRecord,
  disableTotpOnServer,
  fetchAccountSecurity,
  fetchAdminUsers,
  registerPasskey,
  setupTotpSecret,
  verifyTotpCode,
  type AdminUserItem,
} from '../../auth/webauthnClient';
import { isRunningInExtensionHost } from '../../bridge/extensionBridge';
import type { SecuritySettings, SyncLogEntry, UserSession } from '../../types';
import type { ConfirmDialogState } from '../ConfirmDialog';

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
  const [registeringPk, setRegisteringPk] = useState(false);
  const [pkFeedback, setPkFeedback] = useState<string | null>(null);
  const [newPkName, setNewPkName] = useState('');
  const [showTotpSetup, setShowTotpSetup] = useState(false);
  const [showTotpDisable, setShowTotpDisable] = useState(false);
  const [totpSecret, setTotpSecret] = useState('');
  const [totpVerifyInput, setTotpVerifyInput] = useState('');
  const [totpDisableInput, setTotpDisableInput] = useState('');
  const [totpFeedback, setTotpFeedback] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [adminUsers, setAdminUsers] = useState<AdminUserItem[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<'member' | 'admin'>('member');
  const [creatingUser, setCreatingUser] = useState(false);
  const [adminFeedback, setAdminFeedback] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const totpSetupRef = useRef<HTMLDivElement>(null);
  const inExtension = isRunningInExtensionHost();
  const isAuthenticated = Boolean(userSession?.token && userSession?.serverUrl);
  const isAdmin = userSession?.role === 'admin';

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  // Load real Passkey list & TOTP status from PocketBase whenever signed in
  useEffect(() => {
    if (!userSession?.token || !userSession?.serverUrl) return;
    let cancelled = false;
    void fetchAccountSecurity(userSession.serverUrl, userSession.token)
      .then((remoteSec) => {
        if (!cancelled) onChangeSecurity(remoteSec);
      })
      .catch(() => {
        // Keep current state if backend temporarily unreachable
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userSession?.serverUrl, userSession?.token]);

  // Admin-only: load all system user accounts
  useEffect(() => {
    if (!isAdmin || !userSession?.token || !userSession?.serverUrl) {
      setAdminUsers([]);
      return;
    }
    let cancelled = false;
    setLoadingUsers(true);
    void fetchAdminUsers(userSession.serverUrl, userSession.token)
      .then((list) => {
        if (!cancelled) setAdminUsers(list);
      })
      .catch(() => {
        // ignore transient error
      })
      .finally(() => {
        if (!cancelled) setLoadingUsers(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, userSession?.serverUrl, userSession?.token]);

  const handleAdminCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !userSession?.token || creatingUser) return;
    setCreatingUser(true);
    setAdminFeedback(null);
    try {
      const created = await createAdminUser(userSession.serverUrl, userSession.token, {
        email: newUserEmail.trim(),
        name: newUserName.trim(),
        password: newUserPassword,
        role: newUserRole,
      });
      setAdminUsers((prev) => [created, ...prev]);
      setNewUserEmail('');
      setNewUserName('');
      setNewUserPassword('');
      setNewUserRole('member');
      setAdminFeedback(`已创建账号：${created.email}`);
    } catch (err) {
      setAdminFeedback(err instanceof Error ? err.message : '创建账号失败');
    } finally {
      setCreatingUser(false);
    }
  };

  useEffect(() => {
    if (!showTotpSetup || security.totpEnabled) return;
    const rafId = window.requestAnimationFrame(() => {
      totpSetupRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [showTotpSetup, security.totpEnabled]);

  // Directly invokes browser WebAuthn API (ZERO manual platform type dropdown!)
  const handleRegisterPasskey = async () => {
    if (registeringPk) return;
    setRegisteringPk(true);
    setPkFeedback(null);
    try {
      const result = await registerPasskey({
        serverUrl: userSession?.serverUrl || '',
        token: userSession?.token,
        customName: newPkName.trim(),
        existingCount: security.passkeys.length,
      });
      onChangeSecurity({
        ...security,
        passkeys: [result.device, ...security.passkeys],
      });
      setNewPkName('');
      setPkFeedback(`已绑定 Passkey：${result.device.name}`);
    } catch (err) {
      setPkFeedback(err instanceof Error ? err.message : 'Passkey 绑定未完成');
    } finally {
      setRegisteringPk(false);
    }
  };

  const handleToggleTotpPanel = async () => {
    setTotpFeedback(null);
    if (!isAuthenticated || !userSession?.token) {
      setTotpFeedback('请先登录 PocketBase 账号后再管理 TOTP 验证器');
      return;
    }
    if (security.totpEnabled) {
      setShowTotpDisable((v) => !v);
      setTotpDisableInput('');
      return;
    }
    const nextOpen = !showTotpSetup;
    if (!nextOpen) {
      setShowTotpSetup(false);
      return;
    }
    try {
      const setup = await setupTotpSecret(userSession.serverUrl, userSession.token);
      setTotpSecret(setup.secret);
      setShowTotpSetup(true);
    } catch (err) {
      setTotpFeedback(err instanceof Error ? err.message : '生成 TOTP 密钥失败');
    }
  };

  const handleConfirmTotpDisable = async () => {
    setTotpFeedback(null);
    if (!userSession?.token) return;
    if (!/^\d{6}$/.test(totpDisableInput)) {
      setTotpFeedback('请输入验证器中的 6 位动态码以确认关闭');
      return;
    }
    try {
      await disableTotpOnServer(userSession.serverUrl, userSession.token, totpDisableInput);
      onChangeSecurity({ ...security, totpEnabled: false });
      setShowTotpDisable(false);
      setShowTotpSetup(false);
      setTotpDisableInput('');
      setTotpSecret('');
      setTotpFeedback('已关闭 TOTP 两步验证');
    } catch (err) {
      setTotpFeedback(err instanceof Error ? err.message : '关闭 TOTP 失败');
    }
  };

  const handleConfirmTotpEnable = async () => {
    setTotpFeedback(null);
    const res = await verifyTotpCode({
      serverUrl: userSession?.serverUrl || '',
      code: totpVerifyInput,
      token: userSession?.token,
      email: userSession?.email,
      mode: 'enroll',
    });
    if (res.ok) {
      onChangeSecurity({ ...security, totpEnabled: true });
      setShowTotpSetup(false);
      setTotpVerifyInput('');
      setTotpFeedback(res.message);
    } else {
      setTotpFeedback(res.message);
    }
  };

  const formattedTotpSecret = totpSecret.replace(/(.{4})(?=.)/g, '$1-');

  return (
    <div className="space-y-4">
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

      {/* Admin-Only User Account Management (public registration is permanently disabled) */}
      {isAdmin && userSession?.token && (
        <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#8E7347]" />
              管理员 · 成员账号管理
            </span>
            <span className="font-mono-tech text-[10.5px] text-[#8E7347] bg-[#FAF6EC] border border-[#DFD2B8] px-2 py-0.5 rounded-full">
              共 {adminUsers.length} 个账号 · 禁止自主注册
            </span>
          </div>

          <form
            onSubmit={(e) => void handleAdminCreateAccount(e)}
            className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 rounded-xl bg-white border border-slate-200/80"
          >
            <input
              type="email"
              required
              value={newUserEmail}
              onChange={(e) => setNewUserEmail(e.target.value)}
              placeholder="新账号邮箱（必填）"
              className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs outline-none focus:border-[#B89A62]"
            />
            <input
              type="text"
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              placeholder="昵称（可选）"
              className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs outline-none focus:border-[#B89A62]"
            />
            <input
              type="password"
              required
              minLength={8}
              value={newUserPassword}
              onChange={(e) => setNewUserPassword(e.target.value)}
              placeholder="初始密码（至少 8 位）"
              className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs outline-none focus:border-[#B89A62]"
            />
            <div className="flex items-center gap-2">
              <select
                value={newUserRole}
                onChange={(e) => setNewUserRole(e.target.value === 'admin' ? 'admin' : 'member')}
                className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs outline-none"
              >
                <option value="member">普通成员</option>
                <option value="admin">管理员</option>
              </select>
              <button
                type="submit"
                disabled={creatingUser}
                className="flex-1 codex-fast-btn px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <UserPlus className="w-3.5 h-3.5 text-[#DFC695]" />
                {creatingUser ? '创建中...' : '创建账号'}
              </button>
            </div>
          </form>

          {adminFeedback && (
            <div className="text-[11px] font-medium text-[#7A5B22] bg-[#FAF6EC] border border-[#DFD2B8] rounded-xl px-3 py-1.5">
              {adminFeedback}
            </div>
          )}

          <div className="space-y-1.5">
            {loadingUsers ? (
              <div className="text-xs text-slate-400 px-2 py-2">正在加载系统账号列表...</div>
            ) : (
              adminUsers.map((u) => {
                const isSelf = u.id === userSession.userId;
                return (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200/70"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {u.name}
                        </span>
                        <span
                          className={`px-1.5 py-[0.5px] rounded-full text-[9.5px] font-semibold border ${
                            u.role === 'admin'
                              ? 'bg-[#FAF6EC] border-[#C9AE7C] text-[#8E7347]'
                              : 'bg-slate-50 border-slate-200 text-slate-500'
                          }`}
                        >
                          {u.role === 'admin' ? '管理员' : '成员'}
                        </span>
                        {isSelf && (
                          <span className="text-[9.5px] text-emerald-600 font-semibold">当前</span>
                        )}
                      </div>
                      <div className="font-mono-tech text-[10px] text-slate-400 truncate">
                        {u.email}
                      </div>
                    </div>

                    {!isSelf && (
                      <button
                        type="button"
                        onClick={() =>
                          onRequestConfirm({
                            title: `删除成员账号「${u.email}」？`,
                            description: '删除后该账号及其名下的全部书签与分组数据将被级联清除且不可恢复。',
                            confirmText: '确认删除',
                            onConfirm: () => {
                              if (!userSession.token) return;
                              void deleteAdminUser(userSession.serverUrl, userSession.token, u.id)
                                .then(() => {
                                  setAdminUsers((prev) => prev.filter((item) => item.id !== u.id));
                                  setAdminFeedback(`已删除账号：${u.email}`);
                                })
                                .catch((err) => {
                                  setAdminFeedback(
                                    err instanceof Error ? err.message : '删除账号失败'
                                  );
                                });
                            },
                          })
                        }
                        title="删除该账号"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Passkey Management Panel (NO manual platform dropdown — directly calls browser WebAuthn!) */}
      <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
            <Fingerprint className="w-4 h-4 text-sky-600" />
            Passkey 通行密钥（WebAuthn）
          </span>
          <span className="font-mono-tech text-[10.5px] text-sky-700 bg-sky-500/10 px-2 py-0.5 rounded-full">
            {security.passkeys.length} 台已绑定
          </span>
        </div>

        <div className="space-y-1.5">
          {security.passkeys.length === 0 ? (
            <div className="px-3 py-2.5 rounded-xl bg-white border border-dashed border-slate-200 text-[11px] text-slate-500">
              {isAuthenticated
                ? '当前账号暂未绑定任何 Passkey，点击下方按钮立即绑定设备或密码管理器。'
                : '请先登录 PocketBase 账号以查看和绑定云端 Passkey 设备。'}
            </div>
          ) : (
            security.passkeys.map((pk) => (
              <div
                key={pk.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200/70"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 truncate">
                    {pk.name}
                  </div>
                  <div className="font-mono-tech text-[10px] text-slate-400">
                    {pk.platform} · 上次使用：{pk.lastUsed}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onRequestConfirm({
                      title: `移除 Passkey「${pk.name}」？`,
                      description: '移除后将从 PocketBase 服务端删除此通行密钥，无法再用于无密码登录。',
                      confirmText: '确认移除',
                      onConfirm: () => {
                        if (userSession?.token && userSession?.serverUrl) {
                          void deletePasskeyRecord(userSession.serverUrl, userSession.token, pk.id)
                            .then(() => {
                              onChangeSecurity({
                                ...security,
                                passkeys: security.passkeys.filter((p) => p.id !== pk.id),
                              });
                            })
                            .catch((err) => {
                              setPkFeedback(
                                err instanceof Error ? err.message : '移除 Passkey 失败'
                              );
                            });
                        }
                      },
                    })
                  }
                  title="移除此 Passkey"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <input
            value={newPkName}
            onChange={(e) => setNewPkName(e.target.value)}
            placeholder="可选备注名（留空将按浏览器/AAGUID 自动命名）"
            className="flex-1 min-w-[180px] px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs outline-none focus:border-amber-500"
          />
          <button
            type="button"
            disabled={registeringPk}
            onClick={() => void handleRegisterPasskey()}
            className="codex-fast-btn px-3.5 py-1.5 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Fingerprint className={`w-3.5 h-3.5 text-amber-400 ${registeringPk ? 'animate-pulse' : ''}`} />
            {registeringPk ? '正在唤起浏览器 Passkey...' : '绑定新 Passkey'}
          </button>
        </div>
        {pkFeedback && (
          <div className="text-[11px] font-medium text-sky-700 bg-sky-50 border border-sky-200/70 rounded-xl px-3 py-1.5">
            {pkFeedback}
          </div>
        )}
        <p className="text-[10.5px] text-slate-400 leading-relaxed">
          直接调用浏览器标准 WebAuthn API（不限制验证器类型），系统生物识别、Bitwarden 等密码管理器扩展与物理安全密钥均可自动接管，绑定后由凭证 AAGUID 自动识别来源。
        </p>
      </div>

      {/* TOTP 2FA Panel */}
      <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-3">
        <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
          <KeyRound className="w-4 h-4 text-indigo-600" />
          TOTP 动态口令验证器
        </div>

        <div className="p-2.5 rounded-xl bg-white border border-slate-200/70 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-900 flex items-center gap-2">
                <span>身份验证器 App (TOTP 2FA)</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${
                    security.totpEnabled
                      ? 'bg-emerald-500/12 text-emerald-700'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {security.totpEnabled ? '已启用' : '未启用'}
                </span>
              </div>
              <div className="text-[11px] text-slate-500">
                使用 Google Authenticator / 1Password / Apple 密码生成 6 位动态口令
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleToggleTotpPanel()}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer ${
                security.totpEnabled
                  ? 'bg-rose-50 text-rose-600 hover:bg-rose-100'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              {security.totpEnabled ? (showTotpDisable ? '取消' : '关闭 2FA') : '配置验证器'}
            </button>
          </div>

          {showTotpDisable && security.totpEnabled && (
            <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-2">
              <input
                value={totpDisableInput}
                onChange={(e) => setTotpDisableInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="输入当前 6 位 TOTP 验证码以确认关闭"
                className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 font-mono-tech text-xs outline-none focus:border-rose-400"
              />
              <button
                type="button"
                onClick={() => void handleConfirmTotpDisable()}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                确认关闭 2FA
              </button>
            </div>
          )}

          {showTotpSetup && !security.totpEnabled && (
            <div
              ref={totpSetupRef}
              className="pt-2.5 border-t border-slate-100 flex flex-col sm:flex-row items-center gap-4"
            >
              <div className="w-24 h-24 rounded-xl bg-white border border-slate-200 p-2 flex items-center justify-center shrink-0">
                <QrCode className="w-20 h-20 text-slate-900" />
              </div>
              <div className="flex-1 space-y-2 w-full">
                <div className="text-[11px] text-slate-600 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-indigo-500" />
                  扫描二维码或复制密钥导入验证器：
                </div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-2.5 py-1 rounded-lg bg-slate-100 font-mono-tech text-[11px] text-slate-800">
                    {formattedTotpSecret}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(totpSecret).catch(() => {});
                      setCopiedSecret(true);
                      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
                      copyTimerRef.current = window.setTimeout(() => {
                        copyTimerRef.current = null;
                        setCopiedSecret(false);
                      }, 1500);
                    }}
                    className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedSecret ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    {copiedSecret ? '已复制' : '复制'}
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    value={totpVerifyInput}
                    onChange={(e) => setTotpVerifyInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="输入验证器 6 位动态码"
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 font-mono-tech text-xs outline-none focus:border-sky-400"
                  />
                  <button
                    type="button"
                    onClick={() => void handleConfirmTotpEnable()}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    确认启用
                  </button>
                </div>
              </div>
            </div>
          )}

          {totpFeedback && (
            <div className="text-[11px] font-medium text-indigo-700 bg-indigo-50 border border-indigo-200/70 rounded-xl px-3 py-1.5">
              {totpFeedback}
            </div>
          )}
        </div>
      </div>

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
              <span className="font-mono-tech text-[10px] text-slate-400">
                {log.time}
              </span>
              <span className="text-slate-700">{log.message}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
