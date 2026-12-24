import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, KeyRound, QrCode, Smartphone } from 'lucide-react';
import {
  disableTotpOnServer,
  setupTotpSecret,
  verifyTotpCode,
} from '../../../auth/webauthnClient';
import { useTimeoutRef } from '../../../hooks/useTimeoutRef';
import type { SecuritySettings, UserSession } from '../../../types';
import { copyTextToClipboard } from '../../../utils/browserIo';
import { buildQrSvgPath } from '../../../utils/qrCodeSvg';

interface Props {
  userSession: UserSession | null;
  security: SecuritySettings;
  onChangeSecurity: (next: SecuritySettings) => void;
}

export const TotpSection: React.FC<Props> = ({
  userSession,
  security,
  onChangeSecurity,
}) => {
  const [showTotpSetup, setShowTotpSetup] = useState(false);
  const [showTotpDisable, setShowTotpDisable] = useState(false);
  const [totpSecret, setTotpSecret] = useState('');
  const [totpOtpauthUrl, setTotpOtpauthUrl] = useState('');
  const [totpVerifyInput, setTotpVerifyInput] = useState('');
  const [totpDisableInput, setTotpDisableInput] = useState('');
  const [totpFeedback, setTotpFeedback] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const copyTimer = useTimeoutRef();
  const totpSetupRef = useRef<HTMLDivElement>(null);
  const isAuthenticated = Boolean(userSession?.token && userSession?.serverUrl);

  // PIT-09: Auto-scroll newly expanded TOTP QR panel into view inside settings modal
  useEffect(() => {
    if (!showTotpSetup || security.totpEnabled) return;
    const rafId = window.requestAnimationFrame(() => {
      totpSetupRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [showTotpSetup, security.totpEnabled]);

  const qrSvg = useMemo(
    () => (totpOtpauthUrl ? buildQrSvgPath(totpOtpauthUrl) : null),
    [totpOtpauthUrl]
  );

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
    if (showTotpSetup) {
      setShowTotpSetup(false);
      return;
    }
    try {
      const setup = await setupTotpSecret(userSession.serverUrl, userSession.token);
      setTotpSecret(setup.secret);
      setTotpOtpauthUrl(setup.otpauthUrl);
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
      setTotpOtpauthUrl('');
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
            <div className="w-28 h-28 rounded-xl bg-white border border-slate-200 p-2 flex items-center justify-center shrink-0">
              {qrSvg ? (
                <svg
                  viewBox={`0 0 ${qrSvg.viewBoxSize} ${qrSvg.viewBoxSize}`}
                  shapeRendering="crispEdges"
                  aria-label="TOTP 验证器二维码"
                  className="w-full h-full"
                >
                  <rect width={qrSvg.viewBoxSize} height={qrSvg.viewBoxSize} fill="#FFFFFF" />
                  <path d={qrSvg.pathD} fill="#0F172A" />
                </svg>
              ) : (
                <QrCode className="w-20 h-20 text-slate-900" />
              )}
            </div>
            <div className="flex-1 space-y-2 w-full">
              <div className="text-[11px] text-slate-600 flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-indigo-500" />
                使用身份验证器扫描左侧二维码，或手动复制密钥：
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-2.5 py-1 rounded-lg bg-slate-100 font-mono-tech text-[11px] text-slate-800 break-all">
                  {formattedTotpSecret}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    copyTextToClipboard(totpSecret);
                    setCopiedSecret(true);
                    copyTimer.schedule(() => setCopiedSecret(false), 1500);
                  }}
                  className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copiedSecret ? (
                    <Check className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  {copiedSecret ? '已复制' : '复制'}
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  value={totpVerifyInput}
                  onChange={(e) =>
                    setTotpVerifyInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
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
  );
};
