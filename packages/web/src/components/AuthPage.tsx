import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Fingerprint,
  Lock,
  Mail,
  Server,
} from 'lucide-react';
import {
  getDefaultServerUrl,
  loginWithPasskey,
  loginWithPassword,
  verifyTotpCode,
} from '../auth/webauthnClient';
import type { SecuritySettings, UserSession } from '../types';
import { KtabLogo } from './KtabLogo';
import { OtpCodeInput } from './ui/OtpCodeInput';

interface Props {
  initialSession: UserSession | null;
  security: SecuritySettings;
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
  const [showServerField, setShowServerField] = useState(false);
  const [email, setEmail] = useState(initialSession?.email || '');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);

  const [pkPhase, setPkPhase] = useState<'idle' | 'scanning' | 'verified'>('idle');
  const [pendingSession, setPendingSession] = useState<UserSession | null>(null);
  const [totpDigits, setTotpDigits] = useState<string[]>([...EMPTY_DIGITS]);

  const [submitting, setSubmitting] = useState(false);
  const [verifiedMsg, setVerifiedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const loginTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (loginTimerRef.current) window.clearTimeout(loginTimerRef.current);
    };
  }, []);

  const completeLogin = (session: UserSession, message: string) => {
    setErrorMsg(null);
    setVerifiedMsg(message);
    if (loginTimerRef.current) window.clearTimeout(loginTimerRef.current);
    loginTimerRef.current = window.setTimeout(() => {
      loginTimerRef.current = null;
      onLoginSuccess(session);
    }, 360);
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

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center px-4 py-10 relative z-20">
      {canReturnToWorkspace && (
        <div className="fixed top-5 right-6 z-30">
          <button
            type="button"
            onClick={onContinueOffline}
            className="glass-pill rounded-full px-3.5 py-1.5 text-xs font-semibold text-[#5C4E3A] hover:text-[#221F1C] transition-all cursor-pointer"
          >
            返回工作台 →
          </button>
        </div>
      )}

      {/* Centered Minimalist Progressive Auth Card (Cloudreve-inspired clarity + Etched Glass Gold Craft) */}
      <div className="w-full max-w-[420px] relative animate-card-enter">
        <div className="relative glass-popover rounded-[22px] px-7 sm:px-8 py-8 overflow-hidden">
          <div aria-hidden="true" className="hud-corners" />

          <div className="relative z-10">
            {/* Brand Header Row */}
            <div className="flex items-center justify-between mb-6">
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

            {/* Optional Server Node Input (collapsed by default to keep UI clean) */}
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

            {/* Step Title */}
            <h1 className="font-display font-bold text-[22px] tracking-tight text-[#1E1B18] mb-6">
              {step === 'email' && '登录你的账号'}
              {step === 'password' && '输入访问密码'}
              {step === 'totp2fa' && '两步安全验证'}
            </h1>

            {/* Status / Error Alerts */}
            {verifiedMsg && (
              <div className="mb-5 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{verifiedMsg}</span>
              </div>
            )}

            {errorMsg && (
              <div className="mb-5 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200/80 text-rose-700 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* STEP 1: Email Entry + Direct Passkey Button */}
            {step === 'email' && (
              <div>
                <form onSubmit={handleEmailNext} className="space-y-5">
                  <div className="relative">
                    <label
                      htmlFor="ktab-login-email"
                      className="absolute -top-2 left-3.5 px-1.5 text-[11.5px] font-medium text-[#786852] bg-[#FCFBF8] rounded-sm leading-none z-10"
                    >
                      电子邮箱
                    </label>
                    <div className="relative">
                      <Mail className="w-[18px] h-[18px] text-[#8C7A5E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="ktab-login-email"
                        type="email"
                        required
                        autoFocus
                        autoComplete="username webauthn"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (errorMsg) setErrorMsg(null);
                        }}
                        placeholder="name@example.com"
                        className="w-full h-12 pl-11 pr-4 rounded-xl bg-white/85 border border-[#D4C5AA] text-[14.5px] text-[#1E1B18] placeholder:text-[#B5A78F] focus:bg-white focus:border-[#8E7347] focus:ring-2 focus:ring-[#B89A62]/20 outline-none transition-all"
                      />
                    </div>
                  </div>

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
                      ? '正在验证通行密钥...'
                      : pkPhase === 'verified'
                      ? '验证通过，正在进入...'
                      : '使用通行密钥器登录'}
                  </span>
                </button>
              </div>
            )}

            {/* STEP 2: Password Verification */}
            {step === 'password' && (
              <div>
                <div className="mb-5 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/75 border border-[#E2D6BF]">
                  <div className="flex items-center gap-2 min-w-0">
                    <Mail className="w-3.5 h-3.5 text-[#8E7347] shrink-0" />
                    <span className="text-[13px] font-medium text-[#2C2721] truncate">
                      {email}
                    </span>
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
                  <div className="relative">
                    <label
                      htmlFor="ktab-login-password"
                      className="absolute -top-2 left-3.5 px-1.5 text-[11.5px] font-medium text-[#786852] bg-[#FCFBF8] rounded-sm leading-none z-10"
                    >
                      密码
                    </label>
                    <div className="relative">
                      <Lock className="w-[18px] h-[18px] text-[#8C7A5E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="ktab-login-password"
                        type={showPwd ? 'text' : 'password'}
                        required
                        autoFocus
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (errorMsg) setErrorMsg(null);
                        }}
                        placeholder="请输入账号密码"
                        className="w-full h-12 pl-11 pr-11 rounded-xl bg-white/85 border border-[#D4C5AA] text-[14.5px] text-[#1E1B18] placeholder:text-[#B5A78F] focus:bg-white focus:border-[#8E7347] focus:ring-2 focus:ring-[#B89A62]/20 outline-none transition-all"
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
                  <span>{pkPhase === 'scanning' ? '正在验证通行密钥...' : '改用通行密钥器登录'}</span>
                </button>
              </div>
            )}

            {/* STEP 3: Automatic TOTP 2FA (only shown when account has TOTP enabled) */}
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

            {/* Clean Private Instance Footer */}
            <div className="mt-6 text-center text-[12px] text-[#8C7A5E]">
              私有部署 · 仅管理员可创建账号
            </div>
          </div>
        </div>

        {/* Subtle bottom credit mark */}
        <div className="mt-5 flex items-center justify-center gap-1.5 text-[12px] text-[#6B5A40]/80 select-none">
          <span>Powered by</span>
          <span className="font-display font-semibold text-[#3C3326]">ktab</span>
        </div>
      </div>
    </div>
  );
};
