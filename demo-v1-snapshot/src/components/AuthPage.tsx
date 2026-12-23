import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Chrome,
  Eye,
  EyeOff,
  Fingerprint,
  Lock,
  Mail,
  Server,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import type { SecuritySettings, UserSession } from '../types';

interface Props {
  initialSession: UserSession | null;
  security: SecuritySettings;
  onLoginSuccess: (session: UserSession) => void;
  onContinueOffline: () => void;
}

type AuthTab = 'passkey' | 'totp' | 'password';

export const AuthPage: React.FC<Props> = ({
  initialSession,
  security,
  onLoginSuccess,
  onContinueOffline,
}) => {
  const [tab, setTab] = useState<AuthTab>('passkey');
  const [serverUrl, setServerUrl] = useState(
    initialSession?.serverUrl || 'https://tab.yourdomain.com'
  );
  const [showServerField, setShowServerField] = useState(false);
  const [email, setEmail] = useState(initialSession?.email || 'kevin@ktab.dev');
  const [password, setPassword] = useState('••••••••••••');
  const [showPwd, setShowPwd] = useState(false);
  const [syncToExtension, setSyncToExtension] = useState(true);

  // Passkey scanning state
  const [pkPhase, setPkPhase] = useState<'idle' | 'scanning' | 'verified'>('idle');

  // Direct TOTP login state
  const [directTotpDigits, setDirectTotpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const directTotpRefs = useRef<Array<HTMLInputElement | null>>([]);

  // Password + TOTP 2FA second step
  const [mfaStep, setMfaStep] = useState(false);
  const [totpDigits, setTotpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const totpRefs = useRef<Array<HTMLInputElement | null>>([]);

  const [submitting, setSubmitting] = useState(false);
  const [verifiedMsg, setVerifiedMsg] = useState<string | null>(null);

  const finishLogin = (method: UserSession['authMethod'], message: string) => {
    setVerifiedMsg(message);
    setTimeout(() => {
      const cleanEmail = email.trim() || 'kevin@ktab.dev';
      const baseName = cleanEmail.split('@')[0] || 'Kevin';
      onLoginSuccess({
        email: cleanEmail,
        displayName:
          initialSession?.displayName ||
          baseName.charAt(0).toUpperCase() + baseName.slice(1),
        serverUrl: serverUrl.trim() || 'https://tab.yourdomain.com',
        syncToExtension,
        authMethod: method,
        loggedInAt: new Date().toLocaleTimeString('zh-CN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }),
      });
    }, 520);
  };

  // 1. Passkey WebAuthn flow
  const handlePasskeyAuth = () => {
    if (pkPhase !== 'idle') return;
    setPkPhase('scanning');
    setTimeout(() => {
      setPkPhase('verified');
      finishLogin('passkey', 'WebAuthn 通行密钥签名通过 · 正在同步空间...');
    }, 900);
  };

  const handleDigitChange = (
    digits: string[],
    setDigits: React.Dispatch<React.SetStateAction<string[]>>,
    refs: React.MutableRefObject<Array<HTMLInputElement | null>>,
    idx: number,
    val: string,
    onComplete?: () => void
  ) => {
    const cleaned = val.replace(/\D/g, '');
    if (cleaned.length > 1) {
      const next = [...digits];
      for (let i = 0; i < 6; i++) {
        next[i] = cleaned[i] || '';
      }
      setDigits(next);
      refs.current[Math.min(5, cleaned.length - 1)]?.focus();
      if (cleaned.length >= 6 && onComplete) onComplete();
      return;
    }
    const next = [...digits];
    next[idx] = cleaned;
    setDigits(next);
    if (cleaned && idx < 5) {
      refs.current[idx + 1]?.focus();
    }
    if (next.every((d) => d.length === 1) && onComplete) {
      onComplete();
    }
  };

  const handleDigitKeyDown = (
    digits: string[],
    refs: React.MutableRefObject<Array<HTMLInputElement | null>>,
    idx: number,
    e: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      refs.current[idx - 1]?.focus();
    }
  };

  const verifyDirectTotp = () => {
    if (submitting) return;
    setSubmitting(true);
    setTimeout(() => {
      finishLogin('totp', 'TOTP 身份验证器口令通过 · 正在建立 SSE 同步...');
    }, 480);
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setTimeout(() => {
      setSubmitting(false);
      if (security.totpEnabled) {
        setMfaStep(true);
        setTimeout(() => totpRefs.current[0]?.focus(), 80);
      } else {
        finishLogin('password', '密码验证通过 · 正在拉取空间缓存...');
      }
    }, 480);
  };

  const verifyTotp2FA = () => {
    if (submitting) return;
    setSubmitting(true);
    setTimeout(() => {
      finishLogin('password+totp', 'TOTP 两步验证通过 · 欢迎回来');
    }, 480);
  };

  const fillDemoCode = (
    setDigits: React.Dispatch<React.SetStateAction<string[]>>,
    code: string,
    onDone: () => void
  ) => {
    setDigits(code.split(''));
    setTimeout(onDone, 240);
  };

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center px-4 py-10 relative z-20">
      {/* Top minimal HUD breadcrumb */}
      <div className="fixed top-5 inset-x-6 flex items-center justify-between pointer-events-none select-none">
        <div className="glass-pill rounded-2xl px-3 py-1.5 flex items-center gap-2.5 pointer-events-auto">
          <div className="w-6 h-6 rounded-lg flex items-center justify-center shadow-sm bg-gradient-to-tr from-sky-500 via-indigo-500 to-fuchsia-400">
            <div className="w-2.5 h-2.5 bg-white/95 rotate-45 rounded-[2px]" />
          </div>
          <span className="font-display font-bold tracking-tight text-slate-900 text-[15px]">
            ktab
          </span>
          <span className="font-mono-tech text-[10px] text-sky-700 bg-sky-500/10 px-1.5 py-0.5 rounded-md">
            AUTH.GATE
          </span>
        </div>

        <button
          type="button"
          onClick={onContinueOffline}
          className="pointer-events-auto glass-pill rounded-full px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white transition-all cursor-pointer"
        >
          返回工作台 →
        </button>
      </div>

      {/* Centered Frosted Holographic Auth Monolith */}
      <div className="w-full max-w-[460px] relative animate-card-enter">
        <div className="prism-search-shell rounded-[30px]" data-focused="true">
          <div className="relative z-10 rounded-[28px] bg-white/92 backdrop-blur-3xl p-7 sm:p-8">
            {/* Hero Header */}
            <div className="text-center mb-5">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-gradient-to-tr from-sky-500 via-indigo-500 to-fuchsia-400 p-[1.5px] shadow-lg shadow-sky-500/20 mb-3">
                <div className="w-full h-full rounded-[14.5px] bg-white/15 backdrop-blur-md flex items-center justify-center">
                  <div className="w-4.5 h-4.5 bg-white rotate-45 rounded-[3px] shadow-sm" />
                </div>
              </div>
              <div className="font-mono-tech text-[10px] tracking-[0.2em] text-sky-600 uppercase font-semibold">
                PASSKEY · TOTP · POCKETBASE SYNC
              </div>
              <h1 className="mt-1 font-display font-extrabold text-2xl tracking-tight text-slate-900">
                {mfaStep ? '两步安全验证 (TOTP)' : '登录你的 ktab 空间'}
              </h1>
              <p className="mt-1 text-xs text-slate-500">
                {mfaStep
                  ? '请输入身份验证器 App 生成的 6 位动态口令，或改用 Passkey 秒过'
                  : '支持 Passkey 通行密钥、TOTP 动态口令与密码两步验证'}
              </p>
            </div>

            {/* Verified Success Banner */}
            {verifiedMsg && (
              <div className="mb-4 px-3.5 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center justify-center gap-2 animate-card-enter">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{verifiedMsg}</span>
              </div>
            )}

            {/* Self-Hosted Node Strip */}
            {!mfaStep && (
              <div className="mb-4 rounded-2xl bg-sky-50/65 border border-sky-200/60 px-3.5 py-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <Server className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                    <span className="font-mono-tech text-[11px] text-slate-700 truncate">
                      {serverUrl}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowServerField((v) => !v)}
                    className="text-[11px] font-semibold text-sky-600 hover:text-sky-700 shrink-0 ml-2 cursor-pointer"
                  >
                    {showServerField ? '收起' : '切换节点'}
                  </button>
                </div>
                {showServerField && (
                  <input
                    value={serverUrl}
                    onChange={(e) => setServerUrl(e.target.value)}
                    placeholder="https://tab.yourdomain.com"
                    className="mt-2 w-full px-3 py-1.5 rounded-xl bg-white border border-sky-200 font-mono-tech text-xs text-slate-800 outline-none focus:border-sky-400"
                  />
                )}
              </div>
            )}

            {/* MFA Step 2 (TOTP 6-digit after password) */}
            {mfaStep ? (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 text-center space-y-3">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-semibold">
                    <Smartphone className="w-3.5 h-3.5" />
                    Authenticator / 1Password / Apple 密码
                  </div>

                  <div className="flex items-center justify-center gap-2">
                    {totpDigits.map((d, idx) => (
                      <input
                        key={idx}
                        ref={(el) => {
                          totpRefs.current[idx] = el;
                        }}
                        value={d}
                        inputMode="numeric"
                        maxLength={6}
                        onChange={(e) =>
                          handleDigitChange(
                            totpDigits,
                            setTotpDigits,
                            totpRefs,
                            idx,
                            e.target.value,
                            verifyTotp2FA
                          )
                        }
                        onKeyDown={(e) => handleDigitKeyDown(totpDigits, totpRefs, idx, e)}
                        className="w-11 h-12 rounded-xl bg-white border border-slate-200/90 focus:border-sky-500 focus:ring-2 focus:ring-sky-400/25 text-center font-mono-tech text-lg font-bold text-slate-900 outline-none shadow-2xs"
                      />
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => fillDemoCode(setTotpDigits, '391042', verifyTotp2FA)}
                    className="text-[11px] font-semibold text-sky-600 hover:text-sky-700 cursor-pointer"
                  >
                    Demo 快捷填入 6 位 TOTP (391042) →
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handlePasskeyAuth}
                  className="w-full py-2.5 rounded-2xl bg-sky-50 hover:bg-sky-100/80 border border-sky-200/70 text-sky-700 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Fingerprint className="w-4 h-4" />
                  改用 Passkey（Bitwarden 插件 / Touch ID）秒过
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMfaStep(false);
                    setTotpDigits(['', '', '', '', '', '']);
                  }}
                  className="w-full py-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  返回重新选择登录方式
                </button>
              </div>
            ) : (
              <>
                {/* 3-Way Auth Method Switcher: Passkey / TOTP / Password */}
                <div className="grid grid-cols-3 p-1 rounded-2xl bg-slate-100/90 border border-slate-200/70 mb-5 gap-1">
                  {[
                    { id: 'passkey' as const, label: 'Passkey', icon: Fingerprint },
                    { id: 'totp' as const, label: 'TOTP 口令', icon: Smartphone },
                    { id: 'password' as const, label: '密码登录', icon: Lock },
                  ].map((item) => {
                    const Icon = item.icon;
                    const active = tab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setTab(item.id)}
                        className={`py-2 px-2 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                          active
                            ? 'bg-white text-sky-700 shadow-xs ring-1 ring-slate-200/70'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* TAB A: PASSKEY (WEBAUTHN) */}
                {tab === 'passkey' && (
                  <div className="space-y-4">
                    <div className="relative p-5 rounded-2xl bg-gradient-to-b from-sky-50/80 via-white to-indigo-50/50 border border-sky-200/60 text-center overflow-hidden">
                      <button
                        type="button"
                        onClick={handlePasskeyAuth}
                        disabled={pkPhase !== 'idle'}
                        className="relative mx-auto w-20 h-20 rounded-full flex items-center justify-center cursor-pointer group focus:outline-none"
                      >
                        <span
                          className={`absolute inset-0 rounded-full border-2 border-sky-400/50 ${
                            pkPhase === 'scanning'
                              ? 'animate-ping'
                              : 'group-hover:scale-110 transition-transform'
                          }`}
                        />
                        <span
                          className={`absolute inset-1.5 rounded-full bg-gradient-to-tr ${
                            pkPhase === 'verified'
                              ? 'from-emerald-400 to-teal-500'
                              : 'from-sky-500 via-indigo-500 to-fuchsia-500'
                          } shadow-lg shadow-sky-500/30 flex items-center justify-center transition-all group-hover:scale-105`}
                        >
                          {pkPhase === 'verified' ? (
                            <CheckCircle2 className="w-9 h-9 text-white" />
                          ) : (
                            <Fingerprint
                              className={`w-9 h-9 text-white ${
                                pkPhase === 'scanning' ? 'animate-pulse scale-110' : ''
                              }`}
                            />
                          )}
                        </span>
                      </button>

                      <div className="mt-3.5">
                        <div className="text-sm font-bold text-slate-900">
                          {pkPhase === 'scanning'
                            ? '正在呼起 WebAuthn（Bitwarden 扩展 / Touch ID）...'
                            : pkPhase === 'verified'
                            ? 'Passkey 签名验证成功'
                            : '轻触使用 Passkey 一键无密码登录'}
                        </div>
                        <p className="mt-1 text-[11.5px] text-slate-500 leading-relaxed">
                          原生支持 Bitwarden Chrome 插件 · 1Password · Touch ID · Face ID · Windows Hello
                        </p>
                      </div>

                      {security.passkeys.length > 0 && (
                        <div className="mt-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/90 border border-slate-200/80 font-mono-tech text-[10.5px] text-slate-600">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          已检测到 {security.passkeys.length} 台绑定通行密钥设备
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handlePasskeyAuth}
                      disabled={pkPhase !== 'idle'}
                      className="w-full py-3 rounded-2xl bg-gradient-to-r from-sky-600 via-blue-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-lg shadow-sky-500/25 transition-all cursor-pointer"
                    >
                      <Fingerprint className="w-4 h-4" />
                      <span>
                        {pkPhase === 'scanning'
                          ? '等待本机 Passkey 授权...'
                          : '使用 Passkey 登录工作台'}
                      </span>
                    </button>
                  </div>
                )}

                {/* TAB B: AUTHENTICATOR TOTP */}
                {tab === 'totp' && (
                  <div className="space-y-3.5">
                    <div>
                      <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                        账号邮箱
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@domain.com"
                          className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-white border border-slate-200/90 text-sm text-slate-900 focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20 outline-none"
                        />
                      </div>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-3">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-slate-700 inline-flex items-center gap-1.5">
                          <Smartphone className="w-3.5 h-3.5 text-indigo-600" />
                          验证器 6 位 TOTP 动态口令
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            fillDemoCode(setDirectTotpDigits, '582714', verifyDirectTotp)
                          }
                          className="text-sky-600 hover:text-sky-700 font-semibold cursor-pointer"
                        >
                          填入示例 (582714)
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        {directTotpDigits.map((d, idx) => (
                          <input
                            key={idx}
                            ref={(el) => {
                              directTotpRefs.current[idx] = el;
                            }}
                            value={d}
                            inputMode="numeric"
                            maxLength={6}
                            onChange={(e) =>
                              handleDigitChange(
                                directTotpDigits,
                                setDirectTotpDigits,
                                directTotpRefs,
                                idx,
                                e.target.value,
                                verifyDirectTotp
                              )
                            }
                            onKeyDown={(e) =>
                              handleDigitKeyDown(directTotpDigits, directTotpRefs, idx, e)
                            }
                            className="w-11 h-12 rounded-xl bg-white border border-slate-200/90 focus:border-sky-500 focus:ring-2 focus:ring-sky-400/25 text-center font-mono-tech text-lg font-bold text-slate-900 outline-none shadow-2xs"
                          />
                        ))}
                      </div>

                      <div className="text-[11px] text-slate-400 text-center">
                        打开 Google Authenticator / 1Password / Apple 密码查看 30 秒动态码
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={verifyDirectTotp}
                      disabled={directTotpDigits.some((d) => !d) || submitting}
                      className="w-full py-3 rounded-2xl bg-gradient-to-r from-sky-600 to-indigo-600 disabled:opacity-45 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-lg shadow-sky-500/20 cursor-pointer"
                    >
                      <span>校验 TOTP 口令并登录</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {/* TAB C: PASSWORD (+ TOTP 2FA) */}
                {tab === 'password' && (
                  <form onSubmit={handlePasswordSubmit} className="space-y-3.5">
                    <div>
                      <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                        邮箱账号
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-white border border-slate-200/90 text-sm text-slate-900 focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20 outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11.5px] font-semibold text-slate-700">
                          访问密码
                        </label>
                        {security.totpEnabled && (
                          <span className="text-[10.5px] font-semibold text-emerald-600">
                            已启用 TOTP 两步验证
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type={showPwd ? 'text' : 'password'}
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-white border border-slate-200/90 text-sm text-slate-900 focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPwd((v) => !v)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-lg transition-all cursor-pointer"
                    >
                      <span>{security.totpEnabled ? '下一步：TOTP 动态验证' : '密码登录'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>
                )}

                {/* Extension Auth Token Sync Option */}
                <label className="mt-4 flex items-start gap-2.5 p-3 rounded-2xl bg-slate-50/90 border border-slate-200/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncToExtension}
                    onChange={(e) => setSyncToExtension(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-sky-600 rounded cursor-pointer"
                  />
                  <div className="text-xs leading-snug">
                    <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                      <Chrome className="w-3.5 h-3.5 text-sky-600" />
                      同步登录态至 Chrome 扩展 Popup
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      登录一次即可让扩展一键收藏内网与外网图标，免二次登录
                    </div>
                  </div>
                </label>
              </>
            )}

            {/* Footer */}
            <div className="mt-5 pt-4 border-t border-slate-200/70 flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                零第三方追踪 · 私有云鉴权
              </span>
              <button
                type="button"
                onClick={onContinueOffline}
                className="font-semibold text-slate-600 hover:text-sky-600 inline-flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                离线本地体验
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
