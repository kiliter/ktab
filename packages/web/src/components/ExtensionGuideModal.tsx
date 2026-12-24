import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  FolderOpen,
  Puzzle,
  Sparkles,
  ToggleRight,
  X,
} from 'lucide-react';
import { isRunningInExtensionHost } from '../bridge/extensionBridge';
import { useTimeoutRef } from '../hooks/useTimeoutRef';
import type { UserSession } from '../types';
import { copyTextToClipboard } from '../utils/browserIo';
import { ModalShell } from './ui/ModalShell';

interface Props {
  open: boolean;
  userSession: UserSession | null;
  onClose: () => void;
}

type CopiedTarget = 'chrome' | 'edge' | 'server' | null;

export const ExtensionGuideModal: React.FC<Props> = ({
  open,
  userSession,
  onClose,
}) => {
  const [copiedTarget, setCopiedTarget] = useState<CopiedTarget>(null);
  const [downloadedOnce, setDownloadedOnce] = useState(false);
  const copyTimer = useTimeoutRef();

  const inExtensionHost = useMemo(() => isRunningInExtensionHost(), []);
  const currentWebUrl = useMemo(() => {
    if (typeof window !== 'undefined' && window.location.origin.startsWith('http')) {
      return window.location.origin;
    }
    return userSession?.serverUrl || 'http://localhost:8090';
  }, [userSession?.serverUrl]);

  if (!open) return null;

  const handleCopy = (target: Exclude<CopiedTarget, null>, text: string) => {
    copyTextToClipboard(text);
    setCopiedTarget(target);
    copyTimer.schedule(() => setCopiedTarget(null), 2200);
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      panelClassName="w-full max-w-[600px] max-h-[88vh]"
      header={
        <div className="px-6 py-4 border-b border-[#C89E42]/25 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#171512] text-[#F5E1A4] ring-1 ring-[#D4AF37]/65 flex items-center justify-center shrink-0">
              <Puzzle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display font-bold text-base text-[#1C1917]">
                  安装 ktab 浏览器扩展
                </h2>
                <span className="px-2 py-0.5 rounded-full font-mono-tech text-[10px] font-semibold bg-[#FAF3E3] text-[#8C6620] border border-[#C89E42]/38">
                  自有服务器直下 · 零 GitHub 依赖
                </span>
              </div>
              <p className="text-[11.5px] text-[#786852] truncate mt-0.5">
                接管浏览器新标签页（0ms 防白屏）· 一键收藏当前页 · 抓取内网图标
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭扩展安装引导"
            className="w-8 h-8 rounded-full hover:bg-[#EFE4CF] flex items-center justify-center text-[#786852] hover:text-[#1C1917] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      }
      footer={
        <div className="px-6 py-3.5 border-t border-[#C89E42]/25 bg-[#FAF5EB]/70 flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] text-[#786852]">
            兼容 Chrome / Edge / Arc / Brave 等 Chromium 浏览器 · 后续升级无需重装扩展
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <a
              href="/ktab-extension.zip"
              download="ktab-extension.zip"
              onClick={() => setDownloadedOnce(true)}
              className="px-3 py-1.5 rounded-xl bg-[#EFE4CF]/85 hover:bg-[#E7D7B8] text-[#2B241A] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#8C6620]" />
              <span>下载 ZIP</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-xl codex-fast-btn text-xs font-semibold cursor-pointer"
            >
              我知道了
            </button>
          </div>
        </div>
      }
    >
      <div className="p-6 space-y-4">
        {inExtensionHost && (
          <div className="p-3.5 rounded-2xl bg-emerald-50/90 border border-emerald-400/45 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div className="text-xs text-emerald-950 leading-relaxed">
              <span className="font-bold">当前已运行在 ktab 浏览器扩展中。</span>
              日常在网页「系统更新」升级服务端后新标签页会自动同步最新界面，无需重复重装扩展。
            </div>
          </div>
        )}

        {/* Step 1: Download & Unzip */}
        <section className="p-4 rounded-2xl bg-[#FFFDF9] border border-[#C89E42]/32 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-6 h-6 rounded-full bg-[#171512] text-[#F5E1A4] ring-1 ring-[#D4AF37]/60 font-mono-tech text-xs font-bold flex items-center justify-center shrink-0">
                1
              </span>
              <div>
                <div className="text-xs font-bold text-[#1C1917]">
                  从当前服务器下载扩展包并解压到固定目录
                </div>
                <div className="font-mono-tech text-[10.5px] text-[#8C7A5B] mt-0.5">
                  ktab-extension.zip · 镜像内置静态包（约 39 KB）
                </div>
              </div>
            </div>

            <a
              href="/ktab-extension.zip"
              download="ktab-extension.zip"
              onClick={() => setDownloadedOnce(true)}
              className="px-3.5 py-2 rounded-xl codex-fast-btn text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              {downloadedOnce ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>已触发下载（可重下）</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>下载扩展 ZIP</span>
                </>
              )}
            </a>
          </div>

          <div className="px-3 py-2 rounded-xl bg-[#FAF4E6] border border-[#D4AF37]/30 text-[11.5px] text-[#5C4A2B] leading-relaxed">
            将下载的 <code className="font-mono-tech font-semibold">ktab-extension.zip</code>{' '}
            解压到一个<strong>长期保留的固定文件夹</strong>（例如{' '}
            <code className="font-mono-tech">~/Documents/ktab-extension</code> 或{' '}
            <code className="font-mono-tech">D:\Apps\ktab-extension</code>
            ）。
            <span className="font-semibold text-[#7A5B22]">
              注意：安装完成后请勿移动或删除该文件夹
            </span>
            ，并确认文件夹内直接包含 <code className="font-mono-tech">manifest.json</code>。
          </div>
        </section>

        {/* Step 2: Open chrome://extensions & enable Developer mode */}
        <section className="p-4 rounded-2xl bg-[#FFFDF9] border border-[#C89E42]/28 space-y-3">
          <div className="flex items-start gap-2.5">
            <span className="w-6 h-6 rounded-full bg-[#171512] text-[#F5E1A4] ring-1 ring-[#D4AF37]/60 font-mono-tech text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
              2
            </span>
            <div className="space-y-1 min-w-0 flex-1">
              <div className="text-xs font-bold text-[#1C1917]">
                打开浏览器扩展管理页，开启右上角「开发者模式」
              </div>
              <p className="text-[11.5px] text-[#6B5B45] leading-relaxed">
                浏览器禁止网页直接跳转内部设置页，请点击下方按钮复制地址，在<strong>新标签页地址栏粘贴并回车</strong>：
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pl-8">
            <button
              type="button"
              onClick={() => handleCopy('chrome', 'chrome://extensions/')}
              className="px-3 py-1.5 rounded-xl bg-[#FAF6EC] hover:bg-[#F3E9D2] border border-[#C89E42]/45 text-xs font-semibold text-[#221F1C] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <code className="font-mono-tech text-[11.5px]">chrome://extensions/</code>
              {copiedTarget === 'chrome' ? (
                <span className="inline-flex items-center gap-0.5 text-[11px] text-emerald-700 font-semibold">
                  <Check className="w-3.5 h-3.5" />
                  已复制
                </span>
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#8E7347]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => handleCopy('edge', 'edge://extensions/')}
              className="px-3 py-1.5 rounded-xl bg-[#FAF6EC] hover:bg-[#F3E9D2] border border-[#C89E42]/35 text-xs font-semibold text-[#4A3E2D] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <code className="font-mono-tech text-[11.5px]">edge://extensions/</code>
              {copiedTarget === 'edge' ? (
                <span className="inline-flex items-center gap-0.5 text-[11px] text-emerald-700 font-semibold">
                  <Check className="w-3.5 h-3.5" />
                  已复制
                </span>
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#8E7347]" />
              )}
            </button>
          </div>

          {/* Mini Visual Diagram of Browser Extensions Header */}
          <div className="ml-8 rounded-xl border border-[#D4AF37]/38 bg-[#FBF8F1] overflow-hidden">
            <div className="px-3 py-2 bg-[#171512] text-[#FAF6EE] flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                <Puzzle className="w-3.5 h-3.5 text-[#E5C158]" />
                <span>扩展程序（示意）</span>
              </div>
              <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#D4AF37]/22 ring-1 ring-[#E5C158]/70 text-[10.5px] font-semibold text-[#FFF6DB]">
                <span>① 开启「开发者模式」</span>
                <ToggleRight className="w-4 h-4 text-[#E5C158]" />
              </div>
            </div>
            <div className="px-3 py-2.5 flex flex-wrap items-center gap-2 bg-[#FFFDF9]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FAF2DE] border border-[#C89E42] text-[11px] font-bold text-[#7A5B22]">
                <FolderOpen className="w-3.5 h-3.5 text-[#8C6620]" />
                <span>② 点击「加载已解压的扩展程序」</span>
              </span>
              <span className="px-2 py-1 rounded-lg border border-[#E2D6BF] text-[10.5px] text-[#9C8D76]">
                打包扩展程序
              </span>
              <span className="px-2 py-1 rounded-lg border border-[#E2D6BF] text-[10.5px] text-[#9C8D76]">
                更新
              </span>
            </div>
          </div>
        </section>

        {/* Step 3: Load unpacked directory */}
        <section className="p-4 rounded-2xl bg-[#FFFDF9] border border-[#C89E42]/28">
          <div className="flex items-start gap-2.5">
            <span className="w-6 h-6 rounded-full bg-[#171512] text-[#F5E1A4] ring-1 ring-[#D4AF37]/60 font-mono-tech text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
              3
            </span>
            <div className="space-y-1">
              <div className="text-xs font-bold text-[#1C1917]">
                加载已解压的文件夹
              </div>
              <p className="text-[11.5px] text-[#6B5B45] leading-relaxed">
                点击扩展页左上角的 <strong>「加载已解压的扩展程序」</strong>（Edge 位于左侧栏），选中第 1 步解压好的{' '}
                <code className="font-mono-tech">ktab-extension</code>{' '}
                文件夹即可（也可以直接把解压后的文件夹拖进扩展管理页面）。若首次开新标签页弹出“保留更改”确认框，点击<strong>「保留」</strong>。
              </p>
            </div>
          </div>
        </section>

        {/* Step 4: Connect current server URL */}
        <section className="p-4 rounded-2xl bg-[#FFFDF9] border border-[#C89E42]/28 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <span className="w-6 h-6 rounded-full bg-[#171512] text-[#F5E1A4] ring-1 ring-[#D4AF37]/60 font-mono-tech text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
              4
            </span>
            <div className="space-y-1 min-w-0 flex-1">
              <div className="text-xs font-bold text-[#1C1917]">
                新开标签页填入当前服务地址，一键免二次登录
              </div>
              <p className="text-[11.5px] text-[#6B5B45] leading-relaxed">
                按下 <kbd className="px-1.5 py-0.5 rounded bg-[#F3EAD8] border border-[#D5C3A1] font-mono-tech text-[10.5px]">⌘T</kbd> /{' '}
                <kbd className="px-1.5 py-0.5 rounded bg-[#F3EAD8] border border-[#D5C3A1] font-mono-tech text-[10.5px]">Ctrl+T</kbd>{' '}
                打开新标签页，粘贴下方你的当前服务地址并保存：
              </p>
            </div>
          </div>

          <div className="ml-8 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#FAF6EC] border border-[#C89E42]/40">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-3.5 h-3.5 text-[#8C6620] shrink-0" />
              <code className="font-mono-tech text-xs font-semibold text-[#1C1917] truncate">
                {currentWebUrl}
              </code>
            </div>
            <button
              type="button"
              onClick={() => handleCopy('server', currentWebUrl)}
              className="px-2.5 py-1 rounded-lg bg-[#171512] text-[#F5E1A4] ring-1 ring-[#D4AF37]/60 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              {copiedTarget === 'server' ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" />
                  <span>已复制地址</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>复制当前地址</span>
                </>
              )}
            </button>
          </div>
        </section>
      </div>
    </ModalShell>
  );
};
