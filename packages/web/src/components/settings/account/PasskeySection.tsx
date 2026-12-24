import React, { useState } from 'react';
import { Fingerprint, Trash2 } from 'lucide-react';
import { deletePasskeyRecord, registerPasskey } from '../../../auth/webauthnClient';
import { isRunningInExtensionHost } from '../../../bridge/extensionBridge';
import type { SecuritySettings, UserSession } from '../../../types';
import type { ConfirmDialogState } from '../../ConfirmDialog';

interface Props {
  userSession: UserSession | null;
  security: SecuritySettings;
  onChangeSecurity: (next: SecuritySettings) => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
}

/**
 * Passkey Management Panel (NO manual platform dropdown — directly invokes standard WebAuthn!).
 */
export const PasskeySection: React.FC<Props> = ({
  userSession,
  security,
  onChangeSecurity,
  onRequestConfirm,
}) => {
  const [registeringPk, setRegisteringPk] = useState(false);
  const [pkFeedback, setPkFeedback] = useState<string | null>(null);
  const [newPkName, setNewPkName] = useState('');
  const isAuthenticated = Boolean(userSession?.token && userSession?.serverUrl);
  const inExtensionHost = isRunningInExtensionHost();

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

  return (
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
                <div className="text-xs font-semibold text-slate-900 truncate">{pk.name}</div>
                <div className="font-mono-tech text-[10px] text-slate-400">
                  {pk.platform} · 上次使用：{pk.lastUsed}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onRequestConfirm({
                    title: `移除 Passkey「${pk.name}」？`,
                    description:
                      '移除后将从 PocketBase 服务端删除此通行密钥，无法再用于无密码登录。',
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
          <Fingerprint
            className={`w-3.5 h-3.5 text-amber-400 ${registeringPk ? 'animate-pulse' : ''}`}
          />
          {registeringPk
            ? inExtensionHost
              ? '正在独立窗口绑定 Passkey...'
              : '正在唤起浏览器 Passkey...'
            : '绑定新 Passkey'}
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
  );
};
