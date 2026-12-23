import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Server,
  User,
} from 'lucide-react';
import { getDefaultServerUrl, initializeAdminAccount } from '../auth/webauthnClient';
import type { UserSession } from '../types';
import { KtabLogo } from './KtabLogo';

interface Props {
  onSetupComplete: (session: UserSession) => void;
}

/**
 * First-Boot System Administrator Setup Wizard.
 * Shown automatically when PocketBase has 0 users; permanently disables public registration once initialized.
 */
export const SetupWizardPage: React.FC<Props> = ({ onSetupComplete }) => {
  const [serverUrl, setServerUrl] = useState(getDefaultServerUrl());
  const [showServerField, setShowServerField] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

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
      window.setTimeout(() => {
        onSetupComplete(result.session);
      }, 360);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '初始化管理员失败，请检查后端连接');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center px-4 py-10 relative z-20">
      <div className="w-full max-w-[440px] relative animate-card-enter">
        <div className="relative glass-popover rounded-[22px] px-7 sm:px-8 py-8 overflow-hidden">
          <div aria-hidden="true" className="hud-corners" />

          <div className="relative z-10">
            {/* Brand Header Row */}
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2.5">
                <KtabLogo size="sm" />
                <span className="font-display font-bold text-[21px] tracking-[-0.02em] text-[#1E1B18]">
                  ktab
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowServerField((v) => !v)}
                title={`服务端节点：${serverUrl}`}
                aria-label="切换服务端节点"
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  showServerField
                    ? 'bg-[#FAF6EC] text-[#8E7347] border border-[#D8C7A6]'
                    : 'text-[#8C7A5E] hover:text-[#221F1C] hover:bg-black/[0.04]'
                }`}
              >
                <Server className="w-4 h-4" />
              </button>
            </div>

            {showServerField && (
              <div className="mb-5 p-3 rounded-xl bg-white/75 border border-[#E2D6BF]">
                <label className="block text-[11px] font-semibold text-[#786852] mb-1">
                  PocketBase 服务端地址
                </label>
                <input
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  placeholder="https://tab.yourdomain.com"
                  className="w-full px-3 py-1.5 rounded-lg bg-white border border-[#D8C7A6] font-mono-tech text-xs text-[#221F1C] outline-none focus:border-[#9E8150]"
                />
              </div>
            )}

            <h1 className="font-display font-bold text-[22px] tracking-tight text-[#1E1B18]">
              初始化管理员账号
            </h1>
            <p className="mt-1.5 mb-6 text-[13px] text-[#786852] leading-relaxed">
              首次部署请先创建系统管理员。初始化完成后将自动关闭公开注册，仅管理员可在设置中创建其他成员账号。
            </p>

            {successMsg && (
              <div className="mb-5 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            {errorMsg && (
              <div className="mb-5 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200/80 text-rose-700 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div className="relative">
                <label
                  htmlFor="ktab-setup-name"
                  className="absolute -top-2 left-3.5 px-1.5 text-[11.5px] font-medium text-[#786852] bg-[#FCFBF8] rounded-sm leading-none z-10"
                >
                  管理员名称
                </label>
                <div className="relative">
                  <User className="w-[17px] h-[17px] text-[#8C7A5E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="ktab-setup-name"
                    type="text"
                    autoFocus
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Admin"
                    className="w-full h-11 pl-10 pr-4 rounded-xl bg-white/85 border border-[#D4C5AA] text-[14px] text-[#1E1B18] placeholder:text-[#B5A78F] focus:bg-white focus:border-[#8E7347] focus:ring-2 focus:ring-[#B89A62]/20 outline-none transition-all"
                  />
                </div>
              </div>

              <div className="relative">
                <label
                  htmlFor="ktab-setup-email"
                  className="absolute -top-2 left-3.5 px-1.5 text-[11.5px] font-medium text-[#786852] bg-[#FCFBF8] rounded-sm leading-none z-10"
                >
                  电子邮箱
                </label>
                <div className="relative">
                  <Mail className="w-[17px] h-[17px] text-[#8C7A5E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="ktab-setup-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@yourdomain.com"
                    className="w-full h-11 pl-10 pr-4 rounded-xl bg-white/85 border border-[#D4C5AA] text-[14px] text-[#1E1B18] placeholder:text-[#B5A78F] focus:bg-white focus:border-[#8E7347] focus:ring-2 focus:ring-[#B89A62]/20 outline-none transition-all"
                  />
                </div>
              </div>

              <div className="relative">
                <label
                  htmlFor="ktab-setup-password"
                  className="absolute -top-2 left-3.5 px-1.5 text-[11.5px] font-medium text-[#786852] bg-[#FCFBF8] rounded-sm leading-none z-10"
                >
                  管理员密码
                </label>
                <div className="relative">
                  <Lock className="w-[17px] h-[17px] text-[#8C7A5E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="ktab-setup-password"
                    type={showPwd ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="至少 8 位字符"
                    className="w-full h-11 pl-10 pr-10 rounded-xl bg-white/85 border border-[#D4C5AA] text-[14px] text-[#1E1B18] placeholder:text-[#B5A78F] focus:bg-white focus:border-[#8E7347] focus:ring-2 focus:ring-[#B89A62]/20 outline-none transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    aria-label={showPwd ? '隐藏密码' : '显示密码'}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8C7A5E] hover:text-[#221F1C] cursor-pointer"
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="relative">
                <label
                  htmlFor="ktab-setup-confirm"
                  className="absolute -top-2 left-3.5 px-1.5 text-[11.5px] font-medium text-[#786852] bg-[#FCFBF8] rounded-sm leading-none z-10"
                >
                  确认密码
                </label>
                <div className="relative">
                  <Lock className="w-[17px] h-[17px] text-[#8C7A5E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="ktab-setup-confirm"
                    type={showPwd ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="再次输入管理员密码"
                    className="w-full h-11 pl-10 pr-4 rounded-xl bg-white/85 border border-[#D4C5AA] text-[14px] text-[#1E1B18] placeholder:text-[#B5A78F] focus:bg-white focus:border-[#8E7347] focus:ring-2 focus:ring-[#B89A62]/20 outline-none transition-all"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 mt-1 rounded-full codex-fast-btn disabled:opacity-55 text-[14.5px] font-semibold flex items-center justify-center transition-all cursor-pointer"
              >
                {submitting ? '正在初始化...' : '创建管理员并开始使用'}
              </button>
            </form>

            <div className="mt-6 text-center text-[12px] text-[#8C7A5E]">
              完成后可在设置中绑定通行密钥器 (Passkey) 与 TOTP
            </div>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-center gap-1.5 text-[12px] text-[#6B5A40]/80 select-none">
          <span>Powered by</span>
          <span className="font-display font-semibold text-[#3C3326]">ktab</span>
        </div>
      </div>
    </div>
  );
};
