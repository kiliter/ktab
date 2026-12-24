import React, { useEffect, useRef, useState } from 'react';
import { Bot, Check, Copy, EyeOff, Key, ShieldAlert, Terminal, Trash2 } from 'lucide-react';
import {
  createAgentToken,
  fetchAgentTokens,
  revokeAgentToken,
  type AgentTokenItem,
} from '../../../auth/webauthnClient';
import { useTimeoutRef } from '../../../hooks/useTimeoutRef';
import type { UserSession } from '../../../types';
import { copyTextToClipboard } from '../../../utils/browserIo';
import type { ConfirmDialogState } from '../../ConfirmDialog';

interface Props {
  userSession: UserSession | null;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
}

function formatTokenDate(raw: string): string {
  if (!raw) return '从未调用';
  const normalized = raw.includes('T') ? raw : raw.replace(' ', 'T');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 16);
  return d.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatExpiryLabel(expiresAtMs: number, expired: boolean): string {
  if (!expiresAtMs || expiresAtMs <= 0) return '永久有效';
  const d = new Date(expiresAtMs);
  if (Number.isNaN(d.getTime())) return '限时令牌';
  const dateStr = d.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return expired ? `已于 ${dateStr} 过期` : `有效至 ${dateStr}`;
}

export const AgentTokenSection: React.FC<Props> = ({ userSession, onRequestConfirm }) => {
  const [tokens, setTokens] = useState<AgentTokenItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [tokenName, setTokenName] = useState('');
  const [expiresInDays, setExpiresInDays] = useState<number>(0);
  const [newlyCreated, setNewlyCreated] = useState<{
    token: string;
    name: string;
  } | null>(null);
  const [copiedKind, setCopiedKind] = useState<'token' | 'env' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const copyTimer = useTimeoutRef();
  const revealBoxRef = useRef<HTMLDivElement>(null);
  const isAuthenticated = Boolean(
    userSession?.token && userSession?.serverUrl && !userSession.offlineMode
  );

  useEffect(() => {
    if (!isAuthenticated || !userSession?.token || !userSession?.serverUrl) {
      setTokens([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void fetchAgentTokens(userSession.serverUrl, userSession.token)
      .then((list) => {
        if (!cancelled) setTokens(list);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, userSession?.serverUrl, userSession?.token]);

  // PIT-09: 生成一次性明文令牌后自动平滑滚入可视区域，防止被模态框折叠线遮挡
  useEffect(() => {
    if (!newlyCreated) return;
    const rafId = window.requestAnimationFrame(() => {
      revealBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [newlyCreated]);

  const handleCreate = async () => {
    if (!isAuthenticated || !userSession?.token || creating) return;
    setCreating(true);
    setFeedback(null);
    try {
      const created = await createAgentToken(userSession.serverUrl, userSession.token, {
        name: tokenName.trim() || '本地 AI Agent',
        expiresInDays,
      });
      setTokens((prev) => [created.item, ...prev]);
      setNewlyCreated({
        token: created.token,
        name: created.item.name,
      });
      setTokenName('');
      setFeedback(`已签发令牌「${created.item.name}」，请立即复制下方一次性明文`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : '生成 Agent 访问令牌失败');
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = (kind: 'token' | 'env', value: string) => {
    copyTextToClipboard(value);
    setCopiedKind(kind);
    copyTimer.schedule(() => setCopiedKind(null), 1800);
  };

  const activeCount = tokens.filter((t) => !t.expired).length;

  return (
    <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
          <Bot className="w-4 h-4 text-[#8E7347]" />
          AI Agent 访问令牌（API Token）
        </span>
        <span className="font-mono-tech text-[10.5px] text-[#8E7347] bg-[#FAF6EC] border border-[#DFD2B8] px-2 py-0.5 rounded-full">
          {activeCount} 个生效中
        </span>
      </div>

      {newlyCreated && (
        <div
          ref={revealBoxRef}
          className="p-3.5 rounded-xl bg-[#FAF6EC] border border-[#C9AE7C] space-y-2.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-[#8E7347] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-bold text-slate-900">
                  一次性明文令牌（{newlyCreated.name}）
                </div>
                <p className="text-[11px] text-[#7A5B22] leading-relaxed mt-0.5">
                  服务端仅存储 SHA-256 哈希，关闭或刷新后无法再次查看完整明文，请立即复制保存。
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setNewlyCreated(null)}
              title="隐藏一次性明文"
              className="px-2 py-1 rounded-lg bg-white/80 hover:bg-white border border-[#DFD2B8] text-[10.5px] font-semibold text-slate-600 inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <EyeOff className="w-3 h-3" />
              已保存
            </button>
          </div>

          <div className="px-3 py-2 rounded-lg bg-slate-950 text-[#FAF6EE] font-mono-tech text-[11.5px] break-all select-all border border-[#B89A62]/40">
            {newlyCreated.token}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopy('token', newlyCreated.token)}
              className="codex-fast-btn px-3 py-1.5 rounded-lg text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedKind === 'token' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#DFC695]" />
              )}
              {copiedKind === 'token' ? '已复制明文令牌' : '复制明文令牌'}
            </button>

            {userSession?.serverUrl && (
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    'env',
                    `export KTAB_SERVER_URL="${userSession.serverUrl}"\nexport KTAB_AGENT_TOKEN="${newlyCreated.token}"`
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-[#DFD2B8] text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedKind === 'env' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Terminal className="w-3.5 h-3.5 text-[#8E7347]" />
                )}
                {copiedKind === 'env' ? '已复制环境变量' : '复制 Skill 环境变量'}
              </button>
            )}
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        {!isAuthenticated ? (
          <div className="px-3 py-2.5 rounded-xl bg-white border border-dashed border-slate-200 text-[11px] text-slate-500">
            请先登录 PocketBase 云节点以生成和管理本地 AI Agent 访问令牌。
          </div>
        ) : loading ? (
          <div className="px-3 py-2.5 rounded-xl bg-white border border-slate-200/70 text-[11px] text-slate-400">
            正在加载访问令牌列表...
          </div>
        ) : tokens.length === 0 ? (
          <div className="px-3 py-2.5 rounded-xl bg-white border border-dashed border-slate-200 text-[11px] text-slate-500">
            当前账号暂未签发任何 Agent 访问令牌。生成后可配合 ktab-agent Skill 让本地 AI 自动编排分组、Link、文件夹与多环境。
          </div>
        ) : (
          tokens.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200/70"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-900 truncate">
                    {item.name}
                  </span>
                  <code className="px-1.5 py-0.5 rounded bg-slate-100 font-mono-tech text-[10px] text-slate-600">
                    {item.tokenPrefix}
                  </code>
                  <span
                    className={`px-1.5 py-[0.5px] rounded-full text-[9.5px] font-semibold border ${
                      item.expired
                        ? 'bg-rose-50 border-rose-200 text-rose-600'
                        : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700'
                    }`}
                  >
                    {formatExpiryLabel(item.expiresAtMs, item.expired)}
                  </span>
                </div>
                <div className="font-mono-tech text-[10px] text-slate-400 truncate">
                  创建：{formatTokenDate(item.created)} · 最近调用：
                  {item.lastUsedAt ? formatTokenDate(item.lastUsedAt) : '从未调用'}
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  onRequestConfirm({
                    title: `吊销访问令牌「${item.name}」？`,
                    description: `吊销后前缀为 ${item.tokenPrefix} 的令牌将立即失效，使用该令牌的本地 AI Agent 将无法继续读写你的工作台，且操作不可恢复。`,
                    confirmText: '确认吊销',
                    tone: 'danger',
                    onConfirm: () => {
                      if (!userSession?.token || !userSession?.serverUrl) return;
                      void revokeAgentToken(userSession.serverUrl, userSession.token, item.id)
                        .then(() => {
                          setTokens((prev) => prev.filter((t) => t.id !== item.id));
                          setFeedback(`已吊销访问令牌：${item.name}`);
                        })
                        .catch((err) => {
                          setFeedback(
                            err instanceof Error ? err.message : '吊销访问令牌失败'
                          );
                        });
                    },
                  })
                }
                title="吊销此访问令牌"
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))
        )}
      </div>

      {isAuthenticated && (
        <div className="flex flex-wrap gap-2 pt-1">
          <input
            value={tokenName}
            onChange={(e) => setTokenName(e.target.value)}
            placeholder="令牌备注（如 Claude Code / Antigravity，留空默认 本地 AI Agent）"
            className="flex-1 min-w-[200px] px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs outline-none focus:border-[#B89A62]"
          />
          <select
            value={expiresInDays}
            onChange={(e) => setExpiresInDays(Number(e.target.value) || 0)}
            aria-label="令牌有效期"
            className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 outline-none focus:border-[#B89A62]"
          >
            <option value={0}>永久有效</option>
            <option value={30}>30 天</option>
            <option value={90}>90 天</option>
            <option value={365}>365 天</option>
          </select>
          <button
            type="button"
            disabled={creating}
            onClick={() => void handleCreate()}
            className="codex-fast-btn px-3.5 py-1.5 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Key className="w-3.5 h-3.5 text-[#DFC695]" />
            {creating ? '签发中...' : '生成新令牌'}
          </button>
        </div>
      )}

      {feedback && (
        <div className="text-[11px] font-medium text-[#7A5B22] bg-[#FAF6EC] border border-[#DFD2B8] rounded-xl px-3 py-1.5">
          {feedback}
        </div>
      )}

      <p className="text-[10.5px] text-slate-400 leading-relaxed">
        令牌严格绑定当前账号隔离作用域（仅可读写本人名下的分组、Link、文件夹、多环境与 Dock 固定项，无权修改账号密码或系统管理设置），支持配合本地 Skill 通过纯 curl 幂等编排工作台并经 SSE 实时同步至已打开页面。
      </p>
    </div>
  );
};
