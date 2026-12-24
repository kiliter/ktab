import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Chrome,
  CloudUpload,
  Globe,
  RefreshCw,
  X,
} from 'lucide-react';
import { formatShortHost, generatePbId, normalizeHttpUrl } from '@ktab/shared';
import {
  isRunningInExtensionHost,
  requestOpenTabsFromExtension,
  type ExtensionOpenTab,
} from '../bridge/extensionBridge';
import { matchBrandIcon } from '../data/brandIcons';
import { useTimeoutRef } from '../hooks/useTimeoutRef';
import { resolveSiteMetaAndIcon } from '../icons/iconResolver';
import type { BookmarkItem, GroupItem, UserSession } from '../types';
import { ModalShell } from './ui/ModalShell';

interface Props {
  open: boolean;
  groups: GroupItem[];
  activeGroupId: string;
  userSession: UserSession | null;
  onClose: () => void;
  onCaptureBookmarks: (items: BookmarkItem[]) => void;
}

const CAPTURE_CONCURRENCY = 4;

const OpenTabFavicon: React.FC<{
  url: string;
  title: string;
  favIconUrl?: string;
}> = React.memo(({ url, title, favIconUrl }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const brand = matchBrandIcon(`${url} ${title}`);
  const resolvedSrc = !imgFailed ? brand?.src || favIconUrl : undefined;

  useEffect(() => {
    setImgFailed(false);
  }, [url, favIconUrl]);

  if (resolvedSrc) {
    return (
      <img
        src={resolvedSrc}
        alt=""
        onError={() => setImgFailed(true)}
        className="w-4 h-4 rounded shrink-0 object-contain"
        draggable={false}
      />
    );
  }
  return <Globe className="w-4 h-4 text-[#9A835C] shrink-0" />;
});
OpenTabFavicon.displayName = 'OpenTabFavicon';

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  const runWorker = async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]!);
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => runWorker())
  );
  return results;
}

export const QuickCaptureModal: React.FC<Props> = ({
  open,
  groups,
  activeGroupId,
  userSession,
  onClose,
  onCaptureBookmarks,
}) => {
  const [targetGroup, setTargetGroup] = useState(activeGroupId || groups[0]?.id || '');
  const [customUrl, setCustomUrl] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [openTabs, setOpenTabs] = useState<ExtensionOpenTab[]>([]);
  const [selectedTabIds, setSelectedTabIds] = useState<Set<number>>(new Set());
  const [loadingTabs, setLoadingTabs] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'capturing' | 'done'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const closeTimer = useTimeoutRef();
  const inExtension = isRunningInExtensionHost();

  const loadBrowserTabs = useCallback(async () => {
    if (!inExtension) return;
    setLoadingTabs(true);
    setErrorMsg(null);
    try {
      const tabs = await requestOpenTabsFromExtension(2500);
      if (tabs && tabs.length > 0) {
        setOpenTabs(tabs);
        setSelectedTabIds(new Set([tabs[0].id]));
      } else {
        setOpenTabs([]);
        setSelectedTabIds(new Set());
      }
    } catch {
      setOpenTabs([]);
      setErrorMsg('读取浏览器标签页超时，请确认扩展权限已更新并重新加载扩展');
    } finally {
      setLoadingTabs(false);
    }
  }, [inExtension]);

  useEffect(() => {
    if (!open) {
      closeTimer.clear();
      return;
    }
    setTargetGroup(activeGroupId || groups[0]?.id || '');
    setPhase('idle');
    setErrorMsg(null);
    setCustomUrl('');
    setCustomTitle('');

    if (inExtension) {
      void loadBrowserTabs();
    }
  }, [open, activeGroupId, groups, inExtension, loadBrowserTabs, closeTimer]);

  if (!open) return null;

  const hasCustomUrl = Boolean(customUrl.trim());
  const selectedTabs = openTabs.filter((t) => selectedTabIds.has(t.id));
  const canSubmit =
    phase === 'idle' && Boolean(targetGroup) && (hasCustomUrl || selectedTabs.length > 0);

  const toggleTab = (tabId: number) => {
    setSelectedTabIds((prev) => {
      const next = new Set(prev);
      if (next.has(tabId)) next.delete(tabId);
      else next.add(tabId);
      return next;
    });
  };

  const toggleAllTabs = () => {
    if (selectedTabIds.size === openTabs.length) {
      setSelectedTabIds(new Set());
    } else {
      setSelectedTabIds(new Set(openTabs.map((t) => t.id)));
    }
  };

  const resolveSingleBookmark = async (
    rawUrl: string,
    rawTitle: string,
    preCapturedFaviconUrl?: string
  ): Promise<BookmarkItem | null> => {
    const normalizedUrl = normalizeHttpUrl(rawUrl);
    if (!normalizedUrl) return null;
    // 单一走 4 级图标瀑布流：优先 0ms 命中 L1 官方矢量原版图标，未命中再自动复用当前标签页已抓到的图标或走 L2 / L3 / L4
    const resolved = await resolveSiteMetaAndIcon(normalizedUrl, {
      currentTitle: rawTitle.trim(),
      serverUrl: userSession?.serverUrl,
      authToken: userSession?.token,
      preCapturedFaviconUrl,
    });
    return {
      id: generatePbId(),
      groupId: targetGroup,
      title: rawTitle.trim() || resolved.title || formatShortHost(normalizedUrl),
      url: normalizedUrl,
      iconType: resolved.iconType,
      iconValue: resolved.iconValue,
      accentColor: resolved.accentColor,
      sourceTag: resolved.sourceTag,
      subtitle: formatShortHost(normalizedUrl),
      updatedAtMs: Date.now(),
    };
  };

  const handleCapture = async () => {
    if (!canSubmit) return;
    setPhase('capturing');
    setErrorMsg(null);

    try {
      let created: BookmarkItem[];

      if (hasCustomUrl) {
        const single = await resolveSingleBookmark(customUrl, customTitle);
        if (!single) {
          setErrorMsg('请输入有效的 http:// 或 https:// 网址');
          setPhase('idle');
          return;
        }
        created = [single];
      } else {
        const batchResults = await mapWithConcurrency(
          selectedTabs,
          CAPTURE_CONCURRENCY,
          (tab) => resolveSingleBookmark(tab.url, tab.title, tab.favIconUrl)
        );
        created = batchResults.filter((item): item is BookmarkItem => item !== null);
      }

      if (created.length === 0) {
        setPhase('idle');
        return;
      }

      onCaptureBookmarks(created);
      setPhase('done');
      closeTimer.schedule(() => {
        setPhase('idle');
        setCustomUrl('');
        setCustomTitle('');
        onClose();
      }, 700);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '抓取图标或保存失败，请重试');
      setPhase('idle');
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      backdropClassName="bg-[#14110E]/28 items-start justify-end p-5 pt-16"
      panelClassName="w-[390px] max-w-[calc(100vw-2rem)] max-h-[calc(100vh-5.5rem)]"
      bodyClassName="flex-1 min-h-0 overflow-y-auto ktab-scroll px-4 py-3"
      header={
        <div className="px-4 pt-4 pb-3 border-b border-[#C89E42]/24 bg-white/45">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-xl bg-[#FAF6EC] border border-[#D8C7A6] flex items-center justify-center text-[#8E7347] shrink-0">
                <Chrome className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#221F1C]">ktab 快捷收藏</div>
                <div className="text-[10px] text-[#8C7B63] truncate">
                  {inExtension
                    ? '已连接扩展 · 直接读取当前窗口打开的真实标签页'
                    : '支持手动网址采集（安装扩展可直读浏览器所有标签页）'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭弹窗"
              className="w-7 h-7 rounded-full hover:bg-[#EFE6D4]/70 flex items-center justify-center text-[#8C7A5E] shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      }
      footer={
        <div className="px-4 py-3 border-t border-[#C89E42]/24 bg-white/55 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#5C4E3A]">保存到分组</span>
            <select
              value={targetGroup}
              onChange={(e) => setTargetGroup(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-white border border-[#E2D6BF] text-xs font-medium text-[#221F1C] outline-none focus:border-[#B89A62]"
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => void handleCapture()}
            className={`w-full py-2.5 rounded-2xl text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
              phase === 'done' ? 'bg-emerald-600 text-white' : 'codex-fast-btn'
            }`}
          >
            {phase === 'idle' && (
              <>
                <CloudUpload className="w-4 h-4" />
                {hasCustomUrl
                  ? '抓取真实标题与图标并保存到分组'
                  : selectedTabs.length > 0
                  ? `一键收藏已选 ${selectedTabs.length} 个浏览器标签页`
                  : '请输入网址或勾选要收藏的标签页'}
              </>
            )}
            {phase === 'capturing' && (
              <>
                <span className="w-3.5 h-3.5 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                正在抓取图标并同步至 PocketBase...
              </>
            )}
            {phase === 'done' && (
              <>
                <CheckCircle2 className="w-4 h-4" />
                已保存并写入云端同步队列！
              </>
            )}
          </button>
        </div>
      }
    >
      {/* Direct URL quick-capture input */}
      <div className="space-y-2">
        <input
          value={customUrl}
          onChange={(e) => setCustomUrl(e.target.value)}
          placeholder="输入或粘贴网址（如 https://github.com）..."
          className="w-full px-3 py-1.5 rounded-xl bg-white border border-[#E2D6BF] text-xs font-mono-tech text-[#221F1C] outline-none focus:border-[#B89A62]"
        />
        {hasCustomUrl && (
          <input
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder="可选名称（留空自动通过后端抓取真实标题）"
            className="w-full px-3 py-1.5 rounded-xl bg-white border border-[#E2D6BF] text-xs text-[#221F1C] outline-none focus:border-[#B89A62]"
          />
        )}
      </div>

      {/* Real Browser Open Tabs Section (Extension Bridge) */}
      {!hasCustomUrl && (
        <div className="mt-3">
          {inExtension ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#5C4E3A]">
                  当前浏览器打开的标签页（{openTabs.length}）
                </span>
                <div className="flex items-center gap-2">
                  {openTabs.length > 0 && (
                    <button
                      type="button"
                      onClick={toggleAllTabs}
                      className="text-[10.5px] font-semibold text-[#8E7347] hover:text-[#221F1C] cursor-pointer"
                    >
                      {selectedTabIds.size === openTabs.length ? '取消全选' : '全选'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void loadBrowserTabs()}
                    disabled={loadingTabs}
                    className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#8E7347] hover:text-[#221F1C] cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingTabs ? 'animate-spin' : ''}`} />
                    刷新
                  </button>
                </div>
              </div>

              {loadingTabs ? (
                <div className="py-6 text-center text-xs text-[#8C7B63]">
                  正在通过 Chrome 扩展读取已打开标签页...
                </div>
              ) : openTabs.length === 0 ? (
                <div className="p-3.5 rounded-2xl bg-[#FCFBF7] border border-[#E5DBC8] text-xs text-[#786852] leading-relaxed">
                  当前窗口暂无其他可收藏的 HTTP(S) 网页标签页。你可以直接在上方粘贴网址保存，或在其他网页点击右上角 ktab 扩展图标一键收藏。
                </div>
              ) : (
                <div className="max-h-52 overflow-y-auto ktab-scroll space-y-1.5 pr-0.5">
                  {openTabs.map((tab) => {
                    const checked = selectedTabIds.has(tab.id);
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => toggleTab(tab.id)}
                        className={`w-full flex items-center gap-2.5 p-2 rounded-xl border text-left transition-all cursor-pointer ${
                          checked
                            ? 'bg-[#FAF6EC] border-[#C2A46D] text-[#221F1C]'
                            : 'bg-white/80 border-[#E8DEC9] text-[#5C4E3A] hover:border-[#D4C3A3]'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-[#28231D] border-[#28231D] text-[#F3E6CC]'
                              : 'bg-white border-[#D6C6A7]'
                          }`}
                        >
                          {checked && <Check className="w-2.5 h-2.5" />}
                        </span>
                        <OpenTabFavicon
                          url={tab.url}
                          title={tab.title}
                          favIconUrl={tab.favIconUrl}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-[11.5px] font-semibold truncate">{tab.title}</div>
                          <div className="font-mono-tech text-[9.5px] text-[#8C7B63] truncate">
                            {formatShortHost(tab.url)}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="p-3 rounded-2xl bg-[#FCFBF7] border border-[#E5DBC8] space-y-1.5">
              <div className="text-[11.5px] font-bold text-[#5C4E3A] flex items-center gap-1.5">
                <Chrome className="w-3.5 h-3.5 text-[#8E7347]" />
                直接抓取浏览器标签页需要 Chrome 扩展权限
              </div>
              <p className="text-[11px] text-[#786852] leading-relaxed">
                受浏览器安全沙箱限制，纯网页无法读取其他已打开的标签页。加载{' '}
                <code className="px-1 py-0.5 rounded bg-[#F3EBD9] font-mono-tech text-[10px] text-[#6B5428]">
                  packages/extension/dist
                </code>{' '}
                作为 Chrome 扩展后，点此即可直接拉取当前窗口全部已打开标签页一键保存到指定分组；当前你也可以在上方直接粘贴网址立即收藏。
              </p>
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="mt-2.5 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-[11px] text-rose-700 font-medium">
          {errorMsg}
        </div>
      )}
    </ModalShell>
  );
};
