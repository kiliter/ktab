import React, { useEffect, useState } from 'react';
import { Trash2, UserPlus, Users } from 'lucide-react';
import {
  createAdminUser,
  deleteAdminUser,
  fetchAdminUsers,
  type AdminUserItem,
} from '../../../auth/webauthnClient';
import type { UserSession } from '../../../types';
import type { ConfirmDialogState } from '../../ConfirmDialog';

interface Props {
  userSession: UserSession;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
}

export const AdminUsersSection: React.FC<Props> = ({ userSession, onRequestConfirm }) => {
  const [adminUsers, setAdminUsers] = useState<AdminUserItem[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<'member' | 'admin'>('member');
  const [creatingUser, setCreatingUser] = useState(false);
  const [adminFeedback, setAdminFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!userSession.token || !userSession.serverUrl) return;
    let cancelled = false;
    setLoadingUsers(true);
    void fetchAdminUsers(userSession.serverUrl, userSession.token)
      .then((list) => {
        if (!cancelled) setAdminUsers(list);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingUsers(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userSession.serverUrl, userSession.token]);

  const handleAdminCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userSession.token || creatingUser) return;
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

  return (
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
                        description:
                          '删除后该账号及其名下的全部 Link、文件夹与分组数据将被级联清除且不可恢复。',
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
  );
};
