import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Server,
} from 'lucide-react';
import { KtabLogo } from '../KtabLogo';

interface AuthCardLayoutProps {
  maxWidthClass?: string;
  serverUrl: string;
  onChangeServerUrl: (url: string) => void;
  title: string;
  subtitle?: string;
  successMsg?: string | null;
  errorMsg?: string | null;
  footerHint: string;
  topRightAction?: React.ReactNode;
  children: React.ReactNode;
}

export const AuthCardLayout: React.FC<AuthCardLayoutProps> = ({
  maxWidthClass = 'max-w-[420px]',
  serverUrl,
  onChangeServerUrl,
  title,
  subtitle,
  successMsg,
  errorMsg,
  footerHint,
  topRightAction,
  children,
}) => {
  const [showServerField, setShowServerField] = useState(false);

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center px-4 py-10 relative z-20">
      {topRightAction && <div className="fixed top-5 right-6 z-30">{topRightAction}</div>}

      <div className={`w-full ${maxWidthClass} relative animate-card-enter`}>
        <div className="relative glass-popover rounded-[22px] px-7 sm:px-8 py-8 overflow-hidden">
          <div aria-hidden="true" className="hud-corners" />

          <div className="relative z-10">
            <div className={`flex items-center justify-between ${subtitle ? 'mb-5' : 'mb-6'}`}>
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
                  onChange={(e) => onChangeServerUrl(e.target.value)}
                  placeholder="https://tab.yourdomain.com"
                  className="w-full px-3 py-1.5 rounded-lg bg-white border border-[#D8C7A6] font-mono-tech text-xs text-[#221F1C] outline-none focus:border-[#9E8150]"
                />
              </div>
            )}

            <h1
              className={`font-display font-bold text-[22px] tracking-tight text-[#1E1B18] ${
                subtitle ? '' : 'mb-6'
              }`}
            >
              {title}
            </h1>
            {subtitle && (
              <p className="mt-1.5 mb-6 text-[13px] text-[#786852] leading-relaxed">
                {subtitle}
              </p>
            )}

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

            {children}

            <div className="mt-6 text-center text-[12px] text-[#8C7A5E]">{footerHint}</div>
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

interface AuthFloatingInputProps {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  type?: 'text' | 'email' | 'password';
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  required?: boolean;
  minLength?: number;
  autoFocus?: boolean;
  autoComplete?: string;
  compact?: boolean;
  showPasswordToggle?: boolean;
  passwordVisible?: boolean;
  onTogglePasswordVisible?: () => void;
}

export const AuthFloatingInput: React.FC<AuthFloatingInputProps> = ({
  id,
  label,
  icon: Icon,
  type = 'text',
  value,
  onChange,
  placeholder,
  required,
  minLength,
  autoFocus,
  autoComplete,
  compact = false,
  showPasswordToggle = false,
  passwordVisible = false,
  onTogglePasswordVisible,
}) => {
  const effectiveType =
    type === 'password' && showPasswordToggle
      ? passwordVisible
        ? 'text'
        : 'password'
      : type;

  return (
    <div className="relative">
      <label
        htmlFor={id}
        className="absolute -top-2 left-3.5 px-1.5 text-[11.5px] font-medium text-[#786852] bg-[#FCFBF8] rounded-sm leading-none z-10"
      >
        {label}
      </label>
      <div className="relative">
        <Icon
          className={`${
            compact ? 'w-[17px] h-[17px]' : 'w-[18px] h-[18px]'
          } text-[#8C7A5E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none`}
        />
        <input
          id={id}
          type={effectiveType}
          required={required}
          minLength={minLength}
          autoFocus={autoFocus}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`w-full ${
            compact
              ? `h-11 pl-10 ${showPasswordToggle ? 'pr-10' : 'pr-4'} text-[14px]`
              : `h-12 pl-11 ${showPasswordToggle ? 'pr-11' : 'pr-4'} text-[14.5px]`
          } rounded-xl bg-white/85 border border-[#D4C5AA] text-[#1E1B18] placeholder:text-[#B5A78F] focus:bg-white focus:border-[#8E7347] focus:ring-2 focus:ring-[#B89A62]/20 outline-none transition-all`}
        />
        {showPasswordToggle && onTogglePasswordVisible && (
          <button
            type="button"
            onClick={onTogglePasswordVisible}
            aria-label={passwordVisible ? '隐藏密码' : '显示密码'}
            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8C7A5E] hover:text-[#221F1C] cursor-pointer"
          >
            {passwordVisible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        )}
      </div>
    </div>
  );
};
