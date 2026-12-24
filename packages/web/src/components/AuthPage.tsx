import React, { useState } from 'react';
import { ArrowLeft, Fingerprint, Lock, Mail } from 'lucide-react';
import {
  getDefaultServerUrl,
  loginWithPasskey,
  loginWithPassword,
  verifyTotpCode,
} from '../auth/webauthnClient';
import { isRunningInExtensionHost } from '../bridge/extensionBridge';
import { useTimeoutRef } from '../hooks/useTimeoutRef';
import type { UserSession } from '../types';
import { AuthCardLayout, AuthFloatingInput } from './auth/AuthCardLayout';
import { OtpCodeInput } from './ui/OtpCodeInput';

interface Props {
  initialSession: UserSession | null;
  canReturnToWorkspace?: boolean;
  onLoginSuccess: (session: UserSession) => void;
  onContinueOffline: () => void;
}

type AuthStep = 'email' | 'password' | 'totp2fa';

const EMPTY_DIGITS = ['', '', '', '', '', ''];

export const AuthPage: React.FC<Props> = ({
  initialSession,
  canReturnToWorkspace = false,
  onLoginSuccess,
  onContinueOffline,
}) => {
  const [step, setStep] = useState<AuthStep>('email');
  const [serverUrl, setServerUrl] = useState(
    initialSession?.serverUrl || getDefaultServerUrl()
  );
  const [email, setEmail] = useState(initialSession?.email || '');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);

  const [pkPhase, setPkPhase] = useState<'idle' | 'scanning' | 'verified'>('idle');
  const [pendingSession, setPendingSession] = useState<UserSession | null>(null);
  const [totpDigits, setTotpDigits] = useState<string[]>([...EMPTY_DIGITS]);

  const [submitting, setSubmitting] = useState(false);
  const [verifiedMsg, setVerifiedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const loginTimer = useTimeoutRef();
  const inExtensionHost = isRunningInExtensionHost();
  const scanningLabel = inExtensionHost
    ? '正在独立窗口唤起通行密钥...'
    : '正在验证通行密钥...';

  const completeLogin = (session: UserSession, message: string) => {
    setErrorMsg(null);
    setVerifiedMsg(message);
    loginTimer.schedule(() => onLoginSuccess(session), 360);
  };

  const handleEmailNext = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@')) {
      setErrorMsg('请输入有效的电子邮箱地址');
      return;
    }
    setEmail(trimmed);
    setStep('password');
  };

  const handlePasskeyAuth = async () => {
    if (pkPhase !== 'idle' || submitting) return;
    setErrorMsg(null);
    setPkPhase('scanning');
    try {
      const result = await loginWithPasskey({
        serverUrl,
        email: email.trim(),
        syncToExtension: true,
        fallbackDisplayName: initialSession?.displayName,
      });
      setPkPhase('verified');
      completeLogin(result.session, result.message);
    } catch (err) {
      setPkPhase('idle');
      setErrorMsg(err instanceof Error ? err.message : '通行密钥验证失败');
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const result = await loginWithPassword({
        serverUrl,
        email,
        password,
        syncToExtension: true,
        fallbackDisplayName: initialSession?.displayName,
      });

      if (result.requiresTotp) {
        setPendingSession(result.session);
        setTotpDigits([...EMPTY_DIGITS]);
        setStep('totp2fa');
      } else {
        completeLogin(result.session, result.message);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '邮箱或密码不正确');
    } finally {
      setSubmitting(false);
    }
  };

  const verifyTotp2FA = async (overrideCode?: string) => {
    if (submitting) return;
    const code = overrideCode ?? totpDigits.join('');
    if (!/^\d{6}$/.test(code)) {
      setErrorMsg('请输入完整的 6 位动态验证码');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await verifyTotpCode({
        serverUrl,
        code,
        email,
        token: pendingSession?.token,
        mode: '2fa',
        syncToExtension: true,
        fallbackDisplayName: pendingSession?.displayName || initialSession?.displayName,
      });
      if (res.ok && res.session) {
        completeLogin(
          {
            ...res.session,
            token: res.session.token || pendingSession?.token,
            userId: res.session.userId || pendingSession?.userId,
            role: res.session.role || pendingSession?.role,
            authMethod: 'password+totp',
          },
          res.message
        );
      } else {
        setErrorMsg(res.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const stepTitle =
    step === 'email'
      ? '登录你的账号'
      : step === 'password'
      ? '输入访问密码'
      : '两步安全验证';

  return (
    <AuthCardLayout
      serverUrl={serverUrl}
      onChangeServerUrl={setServerUrl}
      title={stepTitle}
      successMsg={verifiedMsg}
      errorMsg={errorMsg}
      footerHint="私有部署 · 仅管理员可创建账号"
      topRightAction={
        canReturnToWorkspace ? (
          <button
            type="button"
            onClick={onContinueOffline}
            className="glass-pill rounded-full px-3.5 py-1.5 text-xs font-semibold text-[#5C4E3A] hover:text-[#221F1C] transition-all cursor-pointer"
          >
            返回工作台 →
          </button>
        ) : undefined
      }
    >
      {step === 'email' && (
        <div>
          <form onSubmit={handleEmailNext} className="space-y-5">
            <AuthFloatingInput
              id="ktab-login-email"
              label="电子邮箱"
              icon={Mail}
              type="email"
              required
              autoFocus
              autoComplete="username webauthn"
              value={email}
              onChange={(val) => {
                setEmail(val);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="name@example.com"
            />

            <button
              type="submit"
              className="w-full h-11 rounded-full codex-fast-btn text-[14.5px] font-semibold flex items-center justify-center transition-all cursor-pointer"
            >
              下一步
            </button>
          </form>

          <div className="my-5 gold-hairline-divider" />

          <button
            type="button"
            onClick={() => void handlePasskeyAuth()}
            disabled={pkPhase !== 'idle'}
            className="w-full h-11 rounded-full border border-[#B89A62] bg-white/75 hover:bg-[#FAF6EC] active:scale-[0.99] text-[#7A5B22] text-[14px] font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
          >
            <Fingerprint
              className={`w-[18px] h-[18px] text-[#8E7347] ${
                pkPhase === 'scanning' ? 'animate-pulse' : ''
              }`}
            />
            <span>
              {pkPhase === 'scanning'
                ? scanningLabel
                : pkPhase === 'verified'
                ? '验证通过，正在进入...'
                : '使用通行密钥器登录'}
            </span>
          </button>
        </div>
      )}

      {step === 'password' && (
        <div>
          <div className="mb-5 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/75 border border-[#E2D6BF]">
            <div className="flex items-center gap-2 min-w-0">
              <Mail className="w-3.5 h-3.5 text-[#8E7347] shrink-0" />
              <span className="text-[13px] font-medium text-[#2C2721] truncate">{email}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setStep('email');
                setPassword('');
                setErrorMsg(null);
              }}
              className="text-[11.5px] font-semibold text-[#8E7347] hover:text-[#221F1C] inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3 h-3" />
              更换
            </button>
          </div>

          <form onSubmit={(e) => void handlePasswordSubmit(e)} className="space-y-5">
            <AuthFloatingInput
              id="ktab-login-password"
              label="密码"
              icon={Lock}
              type="password"
              required
              autoFocus
              autoComplete="current-password"
              value={password}
              onChange={(val) => {
                setPassword(val);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="请输入账号密码"
              showPasswordToggle
              passwordVisible={showPwd}
              onTogglePasswordVisible={() => setShowPwd((v) => !v)}
            />

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-full codex-fast-btn disabled:opacity-55 text-[14.5px] font-semibold flex items-center justify-center transition-all cursor-pointer"
            >
              {submitting ? '正在登录...' : '登录'}
            </button>
          </form>

          <div className="my-5 gold-hairline-divider" />

          <button
            type="button"
            onClick={() => void handlePasskeyAuth()}
            disabled={pkPhase !== 'idle' || submitting}
            className="w-full h-11 rounded-full border border-[#B89A62] bg-white/75 hover:bg-[#FAF6EC] text-[#7A5B22] text-[14px] font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
          >
            <Fingerprint className="w-[18px] h-[18px] text-[#8E7347]" />
            <span>{pkPhase === 'scanning' ? scanningLabel : '改用通行密钥器登录'}</span>
          </button>
        </div>
      )}

      {step === 'totp2fa' && (
        <div className="space-y-5">
          <p className="text-[13px] text-[#6B5A40] leading-relaxed -mt-3">
            账号 <span className="font-medium text-[#221F1C]">{email}</span> 已开启两步验证，请输入验证器中的 6 位动态验证码。
          </p>

          <div className="p-4 rounded-2xl bg-white/80 border border-[#E2D6BF]">
            <OtpCodeInput
              digits={totpDigits}
              onChange={setTotpDigits}
              onComplete={(code) => void verifyTotp2FA(code)}
              autoFocusFirst
            />
          </div>

          <button
            type="button"
            onClick={() => void verifyTotp2FA()}
            disabled={totpDigits.some((d) => !d) || submitting}
            className="w-full h-11 rounded-full codex-fast-btn disabled:opacity-50 text-[14.5px] font-semibold flex items-center justify-center transition-all cursor-pointer"
          >
            {submitting ? '正在校验...' : '验证并登录'}
          </button>

          <div className="flex items-center justify-between pt-1 text-xs">
            <button
              type="button"
              onClick={() => {
                setStep('password');
                setTotpDigits([...EMPTY_DIGITS]);
                setErrorMsg(null);
              }}
              className="text-[#786852] hover:text-[#221F1C] inline-flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              返回上一步
            </button>
            <button
              type="button"
              onClick={() => void handlePasskeyAuth()}
              className="text-[#8E7347] hover:text-[#5C451C] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Fingerprint className="w-3.5 h-3.5" />
              使用通行密钥验证
            </button>
          </div>
        </div>
      )}
    </AuthCardLayout>
  );
};
