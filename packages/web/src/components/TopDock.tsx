import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Cloud,
  CloudOff,
  LogIn,
  LogOut,
  MoreHorizontal,
  Pin,
  Plus,
  Puzzle,
  RefreshCw,
  RotateCcw,
  Settings,
  UserCheck,
} from 'lucide-react';
import { useDismissibleLayer } from '../hooks/useDismissibleLayer';
import type {
  GroupItem,
  SyncConnectionState,
  SyncLogEntry,
  UserSession,
} from '../types';
import type { WallpaperTone } from '../utils/wallpaperTone';
import { KtabLogo } from './KtabLogo';

interface Props {
  groups: GroupItem[];
  activeGroupId: string;
  renamingGroupId: string | null;
  wallpaperTone: WallpaperTone;
  onSelectGroup: (id: string) => void;
  onAddGroup: (name: string) => void;
  onStartRenameGroup: (id: string) => void;
  onCommitRenameGroup: (id: string, name: string) => void;
  onCancelRenameGroup: () => void;
  onOpenGroupMenu: (e: React.MouseEvent, group: GroupItem) => void;
  syncing: boolean;
  syncState: SyncConnectionState;
  syncLogs: SyncLogEntry[];
  onTriggerSync: () => void;
  showExtensionEntry?: boolean;
  onOpenExtensionGuide?: () => void;
  onPrefetchExtensionGuide?: () => void;
  onOpenPopupDemo: () => void;
  onOpenSettings: () => void;
  hasSystemUpdate?: boolean;
  onPrefetchPopup?: () => void;
  onPrefetchSettings?: () => void;
  userSession: UserSession | null;
  onOpenAuthPage: () => void;
  onLogout: () => void;
  onRefreshData: () => void;
  onResetDemo: () => void;
}

export const TopDock: React.FC<Props> = React.memo(
  ({
    groups,
    activeGroupId,
    renamingGroupId,
    wallpaperTone,
    onSelectGroup,
    onAddGroup,
    onStartRenameGroup,
    onCommitRenameGroup,
    onCancelRenameGroup,
    onOpenGroupMenu,
    syncing,
    syncState,
    syncLogs,
    onTriggerSync,
    showExtensionEntry = false,
    onOpenExtensionGuide,
    onPrefetchExtensionGuide,
    onOpenPopupDemo,
    onOpenSettings,
    hasSystemUpdate,
    onPrefetchPopup,
    onPrefetchSettings,
    userSession,
    onOpenAuthPage,
    onLogout,
    onRefreshData,
    onResetDemo,
  }) => {
    const [showSyncMenu, setShowSyncMenu] = useState(false);
    const [showUserMenu, setShowUserMenu] = useState(false);
    const [addingGroup, setAddingGroup] = useState(false);
    const [newGroupName, setNewGroupName] = useState('');
    const [renameDraft, setRenameDraft] = useState('');
    const syncRef = useRef<HTMLDivElement>(null);
    const userRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      if (renamingGroupId) {
        const target = groups.find((g) => g.id === renamingGroupId);
        setRenameDraft(target?.name ?? '');
      }
    }, [renamingGroupId, groups]);

    const closeDropdowns = useCallback(() => {
      setShowSyncMenu(false);
      setShowUserMenu(false);
    }, []);

    useDismissibleLayer(showSyncMenu || showUserMenu, [syncRef, userRef], closeDropdowns);

    const handleCreateGroup = (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = newGroupName.trim();
      if (!trimmed) {
        setAddingGroup(false);
        return;
      }
      onAddGroup(trimmed);
      setNewGroupName('');
      setAddingGroup(false);
    };

    const isDarkWp = wallpaperTone === 'dark';
    const isOffline = syncState === 'offline' || Boolean(userSession?.offlineMode);
    const isLocalOnly = !userSession || syncState === 'local-only';

    const syncLabel = isLocalOnly
      ? '仅本地'
      : syncing || syncState === 'syncing'
      ? '同步中...'
      : isOffline
      ? '离线缓存'
      : '已同步';

    return (
      <header className="w-full px-5 pt-4 flex flex-wrap items-center justify-between gap-3 md:grid md:grid-cols-[1fr_auto_1fr] relative z-30 select-none">
        {/* Left: Redesigned Clean Geometric Brand Mark (pinned left, aligned with top-left calendar) */}
        <div className="flex items-center gap-2.5 md:justify-self-start">
          <div className="glass-pill rounded-2xl pl-2 pr-3.5 py-1.5 flex items-center gap-2">
            <KtabLogo size="sm" />
            <span
              className={`font-display font-bold tracking-[-0.02em] text-[15.5px] transition-colors ${
                isDarkWp ? 'text-[#FAF6EE]' : 'text-[#1C1917]'
              }`}
            >
              ktab
            </span>
          </div>
        </div>

        {/* Center: Spatial Group Capsule Navigation (strictly centered horizontally) */}
        <nav
          aria-label="快捷方式分组"
          className="glass-pill rounded-full p-1 flex items-center gap-1 overflow-x-auto max-w-full md:justify-self-center"
        >
          {groups.map((g) => {
            const active = g.id === activeGroupId;
            const isRenaming = g.id === renamingGroupId;

            if (isRenaming) {
              return (
                <form
                  key={g.id}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = renameDraft.trim();
                    if (trimmed) onCommitRenameGroup(g.id, trimmed);
                    else onCancelRenameGroup();
                  }}
                  className="flex items-center px-1"
                >
                  <input
                    autoFocus
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onBlur={() => {
                      const trimmed = renameDraft.trim();
                      if (trimmed) onCommitRenameGroup(g.id, trimmed);
                      else onCancelRenameGroup();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.stopPropagation();
                        onCancelRenameGroup();
                      }
                    }}
                    maxLength={12}
                    className="w-24 px-2.5 py-1 text-xs font-semibold rounded-full bg-[#FFFDF9] text-[#1C1917] border border-[#D4AF37] outline-none shadow-xs select-text"
                  />
                </form>
              );
            }

            return (
              <div
                key={g.id}
                role="tab"
                tabIndex={0}
                aria-selected={active}
                title="单击切换 · 双击改名 · 右键编辑/删除分组"
                onClick={() => onSelectGroup(g.id)}
                onDoubleClick={() => onStartRenameGroup(g.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectGroup(g.id);
                  }
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onOpenGroupMenu(e, g);
                }}
                className={`relative rounded-full text-[13px] font-medium transition-all duration-200 whitespace-nowrap flex items-center cursor-pointer select-none outline-none ${
                  active
                    ? isDarkWp
                      ? 'bg-[#26231D]/88 text-[#EBDCB9] ring-1 ring-[#C9AF7E]/75 shadow-[0_2px_10px_-3px_rgba(0,0,0,0.45)] pl-3.5 pr-1.5 py-1'
                      : 'bg-white/84 text-[#221F1C] ring-1 ring-[#C4A56D] shadow-[0_2px_8px_-3px_rgba(142,115,71,0.22)] pl-3.5 pr-1.5 py-1'
                    : isDarkWp
                    ? 'text-[#E3D9C7] hover:text-[#FAF7F0] hover:bg-white/10 px-3.5 py-1.5'
                    : 'text-[#4F4332] hover:text-[#221F1C] hover:bg-white/55 px-3.5 py-1.5'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-1.5 h-1.5 rounded-full transition-transform duration-200"
                    style={{
                      backgroundColor: g.accent,
                      transform: active ? 'scale(1.15)' : 'scale(0.85)',
                      opacity: active ? 1 : 0.6,
                    }}
                  />
                  <span>{g.name}</span>
                </span>

                {active && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenGroupMenu(e, g);
                    }}
                    onDoubleClick={(e) => e.stopPropagation()}
                    title="编辑、排序或删除此分组"
                    className={`ml-1 w-5 h-5 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      isDarkWp
                        ? 'text-[#C8AE7C] hover:text-[#FAF7F0] hover:bg-[#C8AE7C]/20'
                        : 'text-[#9A7F50] hover:text-[#221F1C] hover:bg-[#EFE6D4]'
                    }`}
                  >
                    <MoreHorizontal className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}

          {addingGroup ? (
            <form onSubmit={handleCreateGroup} className="flex items-center pl-1 pr-1">
              <input
                autoFocus
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                onBlur={handleCreateGroup}
                placeholder="分组名..."
                maxLength={10}
                className="w-24 px-2.5 py-1 text-xs rounded-full bg-[#FFFDF9] border border-[#D4AF37] text-[#1C1917] outline-none select-text"
              />
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setAddingGroup(true)}
              title="新建空间分组"
              className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                isDarkWp
                  ? 'text-[#E5C158] hover:text-[#FFF8DC] hover:bg-[#D4AF37]/18'
                  : 'text-[#8C6620] hover:text-[#1C1917] hover:bg-[#EFE4CF]'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}
        </nav>

        {/* Right: Sync + Quick Capture + Settings + Account/Login (pinned right) */}
        <div className="flex items-center gap-2 md:justify-self-end">
          {/* Live Sync Status Pill */}
          <div ref={syncRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setShowUserMenu(false);
                setShowSyncMenu((v) => !v);
              }}
              className={`glass-pill rounded-full px-3 py-1.5 flex items-center gap-1.5 text-xs font-medium transition-all cursor-pointer ${
                isDarkWp
                  ? 'text-[#FAF6EE] hover:border-[#E5C158]/75'
                  : 'text-[#2B241A] hover:border-[#D4AF37]/80'
              }`}
              title="PocketBase Local-First 实时同步状态"
            >
              {isOffline && !isLocalOnly ? (
                <CloudOff className="w-3.5 h-3.5 text-[#C89E42]" />
              ) : (
                <Cloud
                  className={`w-3.5 h-3.5 ${
                    isLocalOnly
                      ? isDarkWp
                        ? 'text-[#B5A992]'
                        : 'text-[#8C7A5B]'
                      : syncing || syncState === 'syncing'
                      ? 'text-[#D4AF37] animate-pulse'
                      : isDarkWp
                      ? 'text-emerald-400'
                      : 'text-emerald-600'
                  }`}
                />
              )}
              <span className="hidden lg:inline">{syncLabel}</span>
            </button>

            {showSyncMenu && (
              <div className="absolute right-0 mt-2.5 w-76 glass-popover rounded-2xl p-3 animate-card-enter z-50">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#C89E42]/25">
                  <div>
                    <div className="text-xs font-semibold text-[#1C1917]">
                      PocketBase SSE 实时同步
                    </div>
                    <div
                      className={`font-mono-tech text-[10px] ${
                        isOffline ? 'text-[#9A7226]' : 'text-emerald-700'
                      }`}
                    >
                      {userSession
                        ? isOffline
                          ? `${userSession.serverUrl} · 离线队列中`
                          : userSession.serverUrl
                        : '离线本地模式 · 登录后开启云同步'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onTriggerSync}
                    className="px-2.5 py-1 rounded-lg codex-fast-btn text-[11px] font-semibold cursor-pointer"
                  >
                    同步
                  </button>
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                  {syncLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-start gap-2 text-[11px] px-2 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#C89E42]/20"
                    >
                      <span className="font-mono-tech text-[10px] text-[#8C7A5B] shrink-0 mt-0.5">
                        {log.time}
                      </span>
                      <span className="text-[#3C3326] leading-snug">{log.message}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Browser Extension Download & Setup Guide Button (shown on normal web pages) */}
          {showExtensionEntry && onOpenExtensionGuide && (
            <button
              type="button"
              onMouseEnter={onPrefetchExtensionGuide}
              onFocus={onPrefetchExtensionGuide}
              onClick={onOpenExtensionGuide}
              className={`glass-pill rounded-full px-3 py-1.5 flex items-center gap-1.5 text-xs font-medium transition-all cursor-pointer ${
                isDarkWp
                  ? 'text-[#FAF7F0] hover:border-[#D4BA88]/70'
                  : 'text-[#221F1C] hover:border-[#C2A46D]'
              }`}
              title="从当前服务器下载 ktab 浏览器扩展并查看安装引导"
            >
              <Puzzle className={`w-3.5 h-3.5 ${isDarkWp ? 'text-[#D4BA88]' : 'text-[#8E7347]'}`} />
              <span className="hidden sm:inline">扩展</span>
            </button>
          )}

          {/* Quick Bookmark Capture Button */}
          <button
            type="button"
            onMouseEnter={onPrefetchPopup}
            onFocus={onPrefetchPopup}
            onClick={onOpenPopupDemo}
            className={`glass-pill rounded-full px-3 py-1.5 flex items-center gap-1.5 text-xs font-medium transition-all cursor-pointer ${
              isDarkWp
                ? 'text-[#FAF7F0] hover:border-[#D4BA88]/70'
                : 'text-[#221F1C] hover:border-[#C2A46D]'
            }`}
            title="一键收藏当前标签页"
          >
            <Pin className={`w-3.5 h-3.5 ${isDarkWp ? 'text-[#D4BA88]' : 'text-[#8E7347]'}`} />
            <span className="hidden sm:inline">收藏</span>
          </button>

          {/* System Settings Button */}
          <button
            type="button"
            onMouseEnter={onPrefetchSettings}
            onFocus={onPrefetchSettings}
            onClick={onOpenSettings}
            className={`relative glass-pill rounded-full px-3 py-1.5 flex items-center gap-1.5 text-xs font-medium transition-all cursor-pointer ${
              isDarkWp
                ? 'text-[#FAF7F0] hover:border-[#D4BA88]/70'
                : 'text-[#221F1C] hover:border-[#C2A46D]'
            }`}
            title={
              hasSystemUpdate
                ? '打开系统设置中心（发现可用新版本）'
                : '打开系统设置中心'
            }
          >
            <Settings className={`w-3.5 h-3.5 ${isDarkWp ? 'text-[#D4BA88]' : 'text-[#8E7347]'}`} />
            <span className="hidden sm:inline">设置</span>
            {hasSystemUpdate && (
              <span
                aria-label="发现新版本"
                className="w-2 h-2 rounded-full bg-[#D4AF37] ring-2 ring-[#FFFDF9] shrink-0"
              />
            )}
          </button>

          {/* Account Pill + Dropdown Menu */}
          <div ref={userRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setShowSyncMenu(false);
                setShowUserMenu((v) => !v);
              }}
              className={`glass-pill rounded-full pl-1.5 pr-3 py-1 flex items-center gap-2 text-xs font-semibold transition-all cursor-pointer ${
                isDarkWp
                  ? 'text-[#FAF7F0] hover:border-[#D4BA88]/70'
                  : 'text-[#221F1C] hover:border-[#C2A46D]'
              }`}
              title={userSession ? `${userSession.displayName} · 账号与刷新操作` : '登录与数据操作'}
            >
              {userSession ? (
                <>
                  <span
                    className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center ring-1 ${
                      isDarkWp
                        ? 'bg-[#26231D] text-[#E6D1A5] ring-[#C8AE7C]/60'
                        : 'bg-[#FAF6EC] text-[#8E7347] ring-[#CBB282]'
                    }`}
                  >
                    {userSession.displayName.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="hidden md:inline">{userSession.displayName}</span>
                </>
              ) : (
                <>
                  <span
                    className={`w-6 h-6 rounded-full ring-1 flex items-center justify-center ${
                      isDarkWp
                        ? 'bg-[#26231D] text-[#E6D1A5] ring-[#C8AE7C]/60'
                        : 'bg-[#FAF6EC] text-[#8E7347] ring-[#CBB282]'
                    }`}
                  >
                    <LogIn className="w-3 h-3" />
                  </span>
                  <span>登录</span>
                </>
              )}
            </button>

            {showUserMenu && (
              <div className="absolute right-0 mt-2.5 w-56 glass-popover rounded-2xl p-1.5 animate-card-enter z-50">
                {userSession ? (
                  <div className="px-2.5 py-2 mb-1 border-b border-[#C89E42]/25">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#1C1917] truncate">
                        {userSession.displayName}
                      </span>
                      <span
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md font-mono-tech text-[9px] font-semibold shrink-0 ${
                          isOffline
                            ? 'bg-[#D4AF37]/16 text-[#8C6620]'
                            : 'bg-emerald-500/12 text-emerald-700'
                        }`}
                      >
                        <UserCheck className="w-2.5 h-2.5" />
                        {isOffline ? '离线' : '在线'}
                      </span>
                    </div>
                    <div className="font-mono-tech text-[10px] text-[#786852] truncate mt-0.5">
                      {userSession.email}
                    </div>
                  </div>
                ) : (
                  <div className="px-2.5 py-2 mb-1 border-b border-[#C89E42]/25">
                    <div className="text-xs font-bold text-[#1C1917]">本地离线模式</div>
                    <div className="text-[10.5px] text-[#786852] mt-0.5">
                      登录后开启 PocketBase 云同步
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onRefreshData();
                    setShowUserMenu(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#2B241A] hover:bg-[#EFE4CF]/75 transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-[#8C6620] ${syncing ? 'animate-spin' : ''}`} />
                  <span>刷新同步数据</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onResetDemo();
                    setShowUserMenu(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#4A3E2D] hover:bg-[#EFE4CF]/75 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#8C7A5B]" />
                  <span>重置本地数据</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowUserMenu(false);
                    onOpenAuthPage();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#4A3E2D] hover:bg-[#EFE4CF]/75 transition-colors cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5 text-[#8C7A5B]" />
                  <span>{userSession ? '切换账号 / 登录页' : '立即登录'}</span>
                </button>

                {userSession && (
                  <>
                    <div className="my-1 border-t border-[#C89E42]/25" />
                    <button
                      type="button"
                      onClick={() => {
                        setShowUserMenu(false);
                        onLogout();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>退出登录</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </header>
    );
  }
);

TopDock.displayName = 'TopDock';
