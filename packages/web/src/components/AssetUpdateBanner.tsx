import React from 'react';
import { Loader2, RefreshCw, Sparkles, X } from 'lucide-react';
import type { StaticAssetUpdatePromptState } from '../hooks/useStaticAssetUpdatePrompt';

interface Props {
  prompt: StaticAssetUpdatePromptState | null;
  reloading: boolean;
  onRefresh: () => void;
  onDismiss: () => void;
}

/**
 * 前端静态资源更新悬浮提示胶囊（零 backdrop-filter、零空闲无限动画，坚守 18K 香槟烫金视觉语言）。
 */
export const AssetUpdateBanner: React.FC<Props> = React.memo(
  ({ prompt, reloading, onRefresh, onDismiss }) => {
    if (!prompt?.visible) return null;

    const title = prompt.urgent
      ? '前端界面资源已升级'
      : prompt.remoteVersion
      ? `发现新版前端资源 v${prompt.remoteVersion}`
      : '发现新版前端静态资源';

    const subtitle = prompt.urgent
      ? '旧缓存分包已失效，请立即刷新以加载最新弹窗与功能'
      : '服务端静态产物已更新，点击清理本地缓存并载入新版本';

    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed top-16 right-5 z-[140] w-[min(368px,calc(100vw-2.5rem))] glass-popover rounded-2xl p-3.5 animate-card-enter shadow-[0_16px_38px_-14px_rgba(23,21,18,0.34)] border border-[#D4AF37]/65"
      >
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-xl bg-[#171512] text-[#F5E1A4] ring-1 ring-[#D4AF37]/65 flex items-center justify-center shrink-0 mt-0.5">
            <Sparkles className="w-4 h-4" />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display font-bold text-xs text-[#1C1917] truncate">
                {title}
              </span>
              {!reloading && (
                <button
                  type="button"
                  onClick={onDismiss}
                  title="稍后刷新"
                  className="w-5 h-5 rounded-full hover:bg-[#EFE4CF] text-[#8C7A5B] hover:text-[#1C1917] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <p className="text-[11px] text-[#6B5B45] leading-relaxed mt-0.5">
              {subtitle}
            </p>

            <div className="flex items-center justify-end gap-2 mt-2.5">
              {!prompt.urgent && !reloading && (
                <button
                  type="button"
                  onClick={onDismiss}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[#6B5B45] hover:bg-[#EFE4CF]/75 transition-colors cursor-pointer"
                >
                  稍后
                </button>
              )}
              <button
                type="button"
                disabled={reloading}
                onClick={onRefresh}
                className="px-3 py-1.5 rounded-lg codex-fast-btn text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {reloading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>正在清缓存刷新...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>立即刷新</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
);

AssetUpdateBanner.displayName = 'AssetUpdateBanner';
