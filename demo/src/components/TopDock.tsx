import React, { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  LogIn,
  LogOut,
  MoreHorizontal,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  UserCheck,
} from 'lucide-react';
import type { GroupItem, SyncLogEntry, UserSession } from '../types';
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
  syncLogs: SyncLogEntry[];
  onTriggerSync: () => void;
  onOpenPopupDemo: () => void;
  onOpenSettings: () => void;
  userSession: UserSession | null;
  onOpenAuthPage: () => void;
  onLogout: () => void;
  onRefreshData: () => void;
  onResetDemo: () => void;
}

export const TopDock: React.FC<Props> = ({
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
  syncLogs,
  onTriggerSync,
  onOpenPopupDemo,
  onOpenSettings,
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

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (syncRef.current && !syncRef.current.contains(e.target as Node)) {
        setShowSyncMenu(false);
      }
      if (userRef.current && !userRef.current.contains(e.target as Node)) {
        setShowUserMenu(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowSyncMenu(false);
        setShowUserMenu(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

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

  return (
    <header className="w-full max-w-[1220px] mx-auto px-5 pt-4 flex flex-wrap items-center justify-between gap-3 relative z-30">
      {/* Left: Redesigned Clean Geometric Brand Mark (adaptive ink for light/dark wallpaper) */}
      <div className="flex items-center gap-2.5">
        <div className="glass-pill rounded-2xl pl-2 pr-3.5 py-1.5 flex items-center gap-2">
          <KtabLogo size="sm" />
          <span
            className={`font-display font-bold tracking-[-0.02em] text-[15.5px] transition-colors ${
              isDarkWp
                ? 'text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]'
                : 'text-slate-900'
            }`}
          >
            ktab
          </span>
        </div>
      </div>

      {/* Center: Spatial Group Capsule Navigation (Double-click to rename, Right-click or ··· to manage) */}
      <nav
        aria-label="快捷方式分组"
        className="glass-pill rounded-full p-1 flex items-center gap-1 overflow-x-auto max-w-full"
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
                  className="w-24 px-2.5 py-1 text-xs font-semibold rounded-full bg-white text-slate-900 border border-amber-400 outline-none shadow-xs"
                />
              </form>
            );
          }

          return (
            <div
              key={g.id}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onOpenGroupMenu(e, g);
              }}
              className={`relative rounded-full text-[13px] font-medium transition-all duration-200 whitespace-nowrap flex items-center ${
                active
                  ? 'bg-white text-slate-900 shadow-[0_2px_10px_-2px_rgba(15,23,42,0.16)] pl-3.5 pr-1.5 py-1'
                  : isDarkWp
                  ? 'text-white/90 hover:text-white hover:bg-white/15 px-3.5 py-1.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.45)]'
                  : 'text-slate-700 hover:text-slate-950 hover:bg-white/55 px-3.5 py-1.5'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectGroup(g.id)}
                onDoubleClick={() => onStartRenameGroup(g.id)}
                title="单击切换 · 双击改名 · 右键编辑/删除分组"
                className="flex items-center gap-1.5 cursor-pointer"
              >
                <span
                  className="w-1.5 h-1.5 rounded-full transition-transform duration-200"
                  style={{
                    backgroundColor: g.accent,
                    transform: active ? 'scale(1.15)' : 'scale(0.85)',
                    opacity: active ? 1 : 0.6,
                  }}
                />
                <span>{g.name}</span>
              </button>

              {active && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenGroupMenu(e, g);
                  }}
                  title="编辑、排序或删除此分组"
                  className="ml-1 w-5 h-5 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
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
              className="w-24 px-2.5 py-1 text-xs rounded-full bg-white/95 border border-sky-300 text-slate-800 outline-none"
            />
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAddingGroup(true)}
            title="新建空间分组"
            className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              isDarkWp
                ? 'text-white/85 hover:text-white hover:bg-white/18'
                : 'text-slate-600 hover:text-slate-950 hover:bg-white/70'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        )}
      </nav>

      {/* Right: Sync + Mock Popup + Settings + Account/Login */}
      <div className="flex items-center gap-2">
        {/* Live Sync Status Pill */}
        <div ref={syncRef} className="relative">
          <button
            type="button"
            onClick={() => setShowSyncMenu((v) => !v)}
            className={`glass-pill rounded-full px-3 py-1.5 flex items-center gap-1.5 text-xs font-medium transition-all cursor-pointer ${
              isDarkWp
                ? 'text-white/95 hover:bg-slate-900/55'
                : 'text-slate-800 hover:bg-white/95'
            }`}
            title="PocketBase Local-First 实时同步状态"
          >
            <Cloud
              className={`w-3.5 h-3.5 ${
                !userSession
                  ? isDarkWp
                    ? 'text-white/55'
                    : 'text-slate-400'
                  : syncing
                  ? 'text-sky-400 animate-pulse'
                  : isDarkWp
                  ? 'text-emerald-400'
                  : 'text-emerald-500'
              }`}
            />
            <span className="hidden lg:inline">
              {!userSession ? '仅本地' : syncing ? '同步中...' : '已同步'}
            </span>
          </button>

          {showSyncMenu && (
            <div className="absolute right-0 mt-2.5 w-76 glass-popover rounded-2xl p-3 animate-card-enter">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-200/70">
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    PocketBase SSE 实时同步
                  </div>
                  <div className="font-mono-tech text-[10px] text-emerald-600">
                    {userSession ? userSession.serverUrl : '离线本地模式 · 登录后开启云同步'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onTriggerSync}
                  className="px-2 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-medium hover:bg-slate-800 cursor-pointer"
                >
                  同步
                </button>
              </div>
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                {syncLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start gap-2 text-[11px] px-2 py-1.5 rounded-lg bg-slate-50/90"
                  >
                    <span className="font-mono-tech text-[10px] text-slate-400 shrink-0 mt-0.5">
                      {log.time}
                    </span>
                    <span className="text-slate-700 leading-snug">{log.message}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Quick Bookmark Capture Button */}
        <button
          type="button"
          onClick={onOpenPopupDemo}
          className={`glass-pill rounded-full px-3 py-1.5 flex items-center gap-1.5 text-xs font-medium transition-all cursor-pointer ${
            isDarkWp
              ? 'text-white/95 hover:bg-slate-900/55'
              : 'text-slate-800 hover:bg-white/80'
          }`}
          title="一键收藏当前标签页"
        >
          <Pin className={`w-3.5 h-3.5 ${isDarkWp ? 'text-white/90' : 'text-slate-700'}`} />
          <span className="hidden sm:inline">收藏</span>
        </button>

        {/* System Settings Button */}
        <button
          type="button"
          onClick={onOpenSettings}
          className={`glass-pill rounded-full px-3 py-1.5 flex items-center gap-1.5 text-xs font-medium transition-all cursor-pointer ${
            isDarkWp
              ? 'text-white/95 hover:bg-slate-900/55'
              : 'text-slate-800 hover:bg-white/80'
          }`}
          title="打开系统设置中心"
        >
          <Settings className={`w-3.5 h-3.5 ${isDarkWp ? 'text-white/90' : 'text-slate-700'}`} />
          <span className="hidden sm:inline">设置</span>
        </button>

        {/* Account Pill + Dropdown Menu (Refresh / Switch Account / Reset / Logout) */}
        <div ref={userRef} className="relative">
          <button
            type="button"
            onClick={() => setShowUserMenu((v) => !v)}
            className={`glass-pill rounded-full pl-1.5 pr-3 py-1 flex items-center gap-2 text-xs font-semibold transition-all cursor-pointer ${
              isDarkWp
                ? 'text-white/95 hover:bg-slate-900/55'
                : 'text-slate-800 hover:bg-white/80'
            }`}
            title={userSession ? `${userSession.displayName} · 账号与刷新操作` : '登录与数据操作'}
          >
            {userSession ? (
              <>
                <span className="w-6 h-6 rounded-full bg-slate-900 text-amber-400 text-[11px] font-bold flex items-center justify-center shadow-xs ring-1 ring-amber-400/30">
                  {userSession.displayName.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden md:inline">{userSession.displayName}</span>
              </>
            ) : (
              <>
                <span className="w-6 h-6 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center">
                  <LogIn className="w-3 h-3" />
                </span>
                <span>登录</span>
              </>
            )}
          </button>

          {showUserMenu && (
            <div className="absolute right-0 mt-2.5 w-56 glass-popover rounded-2xl p-1.5 animate-card-enter z-50">
              {userSession ? (
                <div className="px-2.5 py-2 mb-1 border-b border-slate-200/70">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 truncate">
                      {userSession.displayName}
                    </span>
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-500/12 text-emerald-700 font-mono-tech text-[9px] font-semibold shrink-0">
                      <UserCheck className="w-2.5 h-2.5" />
                      在线
                    </span>
                  </div>
                  <div className="font-mono-tech text-[10px] text-slate-500 truncate mt-0.5">
                    {userSession.email}
                  </div>
                </div>
              ) : (
                <div className="px-2.5 py-2 mb-1 border-b border-slate-200/70">
                  <div className="text-xs font-bold text-slate-900">本地离线模式</div>
                  <div className="text-[10.5px] text-slate-500 mt-0.5">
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
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-800 hover:bg-slate-100/90 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-slate-600 ${syncing ? 'animate-spin' : ''}`} />
                <span>刷新同步数据</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onResetDemo();
                  setShowUserMenu(false);
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100/90 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                <span>重置演示数据</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowUserMenu(false);
                  onOpenAuthPage();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100/90 transition-colors cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-slate-500" />
                <span>{userSession ? '切换账号 / 登录页' : '立即登录'}</span>
              </button>

              {userSession && (
                <>
                  <div className="my-1 border-t border-slate-200/70" />
                  <button
                    type="button"
                    onClick={() => {
                      setShowUserMenu(false);
                      onLogout();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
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
};
