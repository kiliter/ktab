import React, { useState } from 'react';
import { Lock, Mail, User } from 'lucide-react';
import { getDefaultServerUrl, initializeAdminAccount } from '../auth/webauthnClient';
import { useTimeoutRef } from '../hooks/useTimeoutRef';
import type { UserSession } from '../types';
import { AuthCardLayout, AuthFloatingInput } from './auth/AuthCardLayout';

interface Props {
  onSetupComplete: (session: UserSession) => void;
}

/**
 * First-Boot System Administrator Setup Wizard.
 * Shown automatically when PocketBase has 0 users; permanently disables public registration once initialized.
 */
export const SetupWizardPage: React.FC<Props> = ({ onSetupComplete }) => {
  const [serverUrl, setServerUrl] = useState(getDefaultServerUrl());
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const completeTimer = useTimeoutRef();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    if (password.length < 8) {
      setErrorMsg('管理员密码至少需要 8 位字符');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('两次输入的密码不一致');
      return;
    }

    setSubmitting(true);
    try {
      const result = await initializeAdminAccount({
        serverUrl,
        email,
        password,
        displayName,
        syncToExtension: true,
      });
      setSuccessMsg(result.message);
      completeTimer.schedule(() => {
        onSetupComplete(result.session);
      }, 360);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '初始化管理员失败，请检查后端连接');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCardLayout
      maxWidthClass="max-w-[440px]"
      serverUrl={serverUrl}
      onChangeServerUrl={setServerUrl}
      title="初始化管理员账号"
      subtitle="首次部署请先创建系统管理员。初始化完成后将自动关闭公开注册，仅管理员可在设置中创建其他成员账号。"
      successMsg={successMsg}
      errorMsg={errorMsg}
      footerHint="完成后可在设置中绑定通行密钥器 (Passkey) 与 TOTP"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <AuthFloatingInput
          id="ktab-setup-name"
          label="管理员名称"
          icon={User}
          autoFocus
          compact
          value={displayName}
          onChange={setDisplayName}
          placeholder="Admin"
        />

        <AuthFloatingInput
          id="ktab-setup-email"
          label="电子邮箱"
          icon={Mail}
          type="email"
          required
          compact
          value={email}
          onChange={setEmail}
          placeholder="admin@yourdomain.com"
        />

        <AuthFloatingInput
          id="ktab-setup-password"
          label="管理员密码"
          icon={Lock}
          type="password"
          required
          minLength={8}
          compact
          value={password}
          onChange={setPassword}
          placeholder="至少 8 位字符"
          showPasswordToggle
          passwordVisible={showPwd}
          onTogglePasswordVisible={() => setShowPwd((v) => !v)}
        />

        <AuthFloatingInput
          id="ktab-setup-confirm"
          label="确认密码"
          icon={Lock}
          type={showPwd ? 'text' : 'password'}
          required
          minLength={8}
          compact
          value={confirmPassword}
          onChange={setConfirmPassword}
          placeholder="再次输入管理员密码"
        />

        <button
          type="submit"
          disabled={submitting}
          className="w-full h-11 mt-1 rounded-full codex-fast-btn disabled:opacity-55 text-[14.5px] font-semibold flex items-center justify-center transition-all cursor-pointer"
        >
          {submitting ? '正在初始化...' : '创建管理员并开始使用'}
        </button>
      </form>
    </AuthCardLayout>
  );
};
