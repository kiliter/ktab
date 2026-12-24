import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Fingerprint, Loader2, ShieldAlert, X } from 'lucide-react';
import { loginWithPasskey, registerPasskey } from '../../auth/passkeyClient';
import {
  PASSKEY_POPUP_CHANNEL,
  isPasskeyPopupMessage,
  type PasskeyPopupInitPayload,
  type PasskeyPopupMessage,
  type PasskeyPopupQuery,
} from '../../auth/passkeyPopupBridge';
import { useTimeoutRef } from '../../hooks/useTimeoutRef';
import { KtabLogo } from '../KtabLogo';

interface Props {
  query: PasskeyPopupQuery;
}

type Phase = 'connecting' | 'invoking' | 'need_click' | 'success' | 'error';

/**
 * 独立顶层同源 Passkey 认证小窗（供扩展新标签页唤醒 Bitwarden / 1Password 等顶层 Content Script 密码器扩展）。
 * 验证成功后通过同源 window.opener.postMessage 穿透三方存储分区回填结果并自动关闭小窗。
 */
export const PasskeyPopupWindow: React.FC<Props> = ({ query }) => {
  const [payload, setPayload] = useState<PasskeyPopupInitPayload | null>(null);
  const [phase, setPhase] = useState<Phase>('connecting');
  const [hintText, setHintText] = useState<string>(
    query.mode === 'register'
      ? '正在准备通行密钥绑定环境...'
      : '正在唤醒 Bitwarden / 通行密钥器...'
  );
  const [errorText, setErrorText] = useState<string | null>(null);
  const initializedRef = useRef(false);
  const invokingRef = useRef(false);
  const autoStartTimer = useTimeoutRef();
  const autoCloseTimer = useTimeoutRef();
  const readyRetryTimer = useTimeoutRef();
  const handshakeTimeoutTimer = useTimeoutRef();

  const postToOpener = useCallback((msg: PasskeyPopupMessage) => {
    if (typeof window === 'undefined' || !window.opener) return;
    try {
      window.opener.postMessage(msg, window.location.origin);
    } catch {
      // opener unavailable
    }
  }, []);

  const executeWebAuthn = useCallback(
    async (initData: PasskeyPopupInitPayload, isAutoAttempt: boolean) => {
      if (invokingRef.current) return;
      invokingRef.current = true;
      setPhase('invoking');
      setErrorText(null);
      setHintText(
        initData.mode === 'register'
          ? '请在弹出的 Bitwarden 或系统密钥窗口中确认保存...'
          : '请在弹出的 Bitwarden 或系统密钥窗口中确认登录...'
      );

      const startedAt = Date.now();
      try {
        if (initData.mode === 'login') {
          const result = await loginWithPasskey({
            serverUrl: initData.serverUrl,
            email: initData.email,
            syncToExtension: initData.syncToExtension,
            fallbackDisplayName: initData.fallbackDisplayName,
            forceInCurrentWindow: true,
          });
          setPhase('success');
          setHintText('通行密钥验证通过，正在自动返回新标签页...');
          postToOpener({
            channel: PASSKEY_POPUP_CHANNEL,
            nonce: query.nonce,
            type: 'POPUP_LOGIN_OK',
            result,
          });
        } else {
          const result = await registerPasskey({
            serverUrl: initData.serverUrl,
            token: initData.token,
            customName: initData.customName,
            existingCount: initData.existingCount,
            forceInCurrentWindow: true,
          });
          setPhase('success');
          setHintText(`已绑定「${result.device.name}」，正在自动返回...`);
          postToOpener({
            channel: PASSKEY_POPUP_CHANNEL,
            nonce: query.nonce,
            type: 'POPUP_REGISTER_OK',
            result,
          });
        }

        autoCloseTimer.schedule(() => {
          window.close();
        }, 260);
      } catch (err) {
        const elapsed = Date.now() - startedAt;
        const msg = err instanceof Error ? err.message : '通行密钥验证未完成';
        const isCancelLike = msg.includes('已取消');

        // 若自动首次拉起在 450ms 内因浏览器要求当前窗口点击手势（Transient Activation）被拒，温和引导单击按钮即可 100% 唤起
        if (isAutoAttempt && isCancelLike && elapsed < 450) {
          setPhase('need_click');
          setHintText('浏览器要求在当前窗口点击一次以唤起 Bitwarden / 通行密钥器');
        } else {
          setPhase('error');
          setErrorText(msg);
        }
      } finally {
        invokingRef.current = false;
      }
    },
    [query.nonce, postToOpener, autoCloseTimer]
  );

  useEffect(() => {
    if (!window.opener) {
      setPhase('error');
      setErrorText('未检测到发起验证的新标签页窗口，请关闭此窗口后重试');
      return;
    }

    const targetOrigin = window.location.origin;
    const sendReady = () => {
      postToOpener({
        channel: PASSKEY_POPUP_CHANNEL,
        nonce: query.nonce,
        type: 'POPUP_READY',
      });
    };

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== targetOrigin) return;
      if (event.source !== window.opener) return;
      if (!isPasskeyPopupMessage(event.data, query.nonce)) return;
      if (event.data.type !== 'POPUP_INIT') return;
      if (initializedRef.current) return;
      initializedRef.current = true;
      readyRetryTimer.clear();
      handshakeTimeoutTimer.clear();

      const initPayload = event.data.payload;
      setPayload(initPayload);
      setPhase('invoking');

      // 预留 220ms 让 Bitwarden / 1Password 浏览器扩展向当前顶层 http(s) 文档完成 WebAuthn Content Script 注入
      autoStartTimer.schedule(() => {
        void executeWebAuthn(initPayload, true);
      }, 220);
    };

    window.addEventListener('message', onMessage);
    sendReady();

    // 1.5s 未收到 POPUP_INIT 时自动补发一次 POPUP_READY，防止父页面监听器延迟就绪丢失首次握手
    readyRetryTimer.schedule(() => {
      if (!initializedRef.current) {
        sendReady();
      }
    }, 1500);

    // 6s 仍未收到初始化参数（如发起页已刷新或关闭）时转入明确中文错误态，避免永久卡在 connecting 禁用态
    handshakeTimeoutTimer.schedule(() => {
      if (!initializedRef.current) {
        setPhase('error');
        setHintText('未能连接到发起验证的新标签页');
        setErrorText('与原标签页握手超时（原页面可能已刷新或关闭），请关闭此窗口后重试');
      }
    }, 6000);

    return () => {
      window.removeEventListener('message', onMessage);
      readyRetryTimer.clear();
      handshakeTimeoutTimer.clear();
      autoStartTimer.clear();
      autoCloseTimer.clear();
    };
  }, [
    query.nonce,
    postToOpener,
    executeWebAuthn,
    autoStartTimer,
    autoCloseTimer,
    readyRetryTimer,
    handshakeTimeoutTimer,
  ]);

  const handleCancelClose = () => {
    postToOpener({
      channel: PASSKEY_POPUP_CHANNEL,
      nonce: query.nonce,
      type: 'POPUP_CANCEL',
    });
    window.close();
  };

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-[#FAF6EE] via-[#F5ECDC] to-[#EDE0C9] flex items-center justify-center p-5 select-none">
      <div className="relative w-full max-w-[380px] glass-popover hud-corners rounded-3xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <KtabLogo size="sm" />
            <span className="font-display font-bold text-base text-[#1C1917]">ktab</span>
          </div>
          <button
            type="button"
            onClick={handleCancelClose}
            aria-label="取消并关闭"
            className="w-7 h-7 rounded-full hover:bg-[#EFE4CF] flex items-center justify-center text-[#786852] hover:text-[#1C1917] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1.5">
          <h1 className="font-display font-bold text-lg text-[#1C1917]">
            {query.mode === 'register' ? '绑定新通行密钥' : '通行密钥安全验证'}
          </h1>
          <p className="text-xs text-[#6B5A40] leading-relaxed">{hintText}</p>
        </div>

        {phase === 'success' && (
          <div className="p-4 rounded-2xl bg-emerald-50/90 border border-emerald-400/50 flex items-center gap-3 text-emerald-900">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span className="text-xs font-semibold">验证已完成，窗口即将自动关闭</span>
          </div>
        )}

        {errorText && (
          <div className="p-3.5 rounded-2xl bg-rose-50/90 border border-rose-300/60 flex items-start gap-2.5 text-rose-900">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span className="text-xs leading-relaxed">{errorText}</span>
          </div>
        )}

        <div className="space-y-2.5 pt-1">
          {phase !== 'success' && (
            <button
              type="button"
              disabled={!payload || phase === 'connecting' || phase === 'invoking'}
              onClick={() => {
                if (payload) {
                  void executeWebAuthn(payload, false);
                }
              }}
              className="w-full h-11 rounded-full codex-fast-btn disabled:opacity-60 text-[14px] font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              {phase === 'connecting' || phase === 'invoking' ? (
                <>
                  <Loader2 className="w-4 h-4 text-[#E5C158] animate-spin" />
                  <span>正在等待密码器响应...</span>
                </>
              ) : (
                <>
                  <Fingerprint className="w-[18px] h-[18px] text-[#E5C158]" />
                  <span>
                    {phase === 'error'
                      ? '重新唤起通行密钥'
                      : '点击唤起 Bitwarden / 通行密钥'}
                  </span>
                </>
              )}
            </button>
          )}

          {phase !== 'success' && (
            <button
              type="button"
              onClick={handleCancelClose}
              className="w-full h-9 rounded-full border border-[#D5C3A1] bg-white/70 hover:bg-[#FAF6EC] text-xs font-semibold text-[#5C4E3A] transition-colors cursor-pointer"
            >
              取消并返回新标签页
            </button>
          )}
        </div>

        <p className="text-[11px] text-[#8C7A5B] text-center leading-relaxed">
          独立顶层验证窗口 · 原生支持 Bitwarden / 1Password 扩展与系统生物识别，验证后自动关闭
        </p>
      </div>
    </div>
  );
};

export default PasskeyPopupWindow;
