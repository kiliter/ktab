import React, { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  LogIn,
  Pin,
  Plus,
  Settings,
} from 'lucide-react';
import type { GroupItem, SyncLogEntry, UserSession } from '../types';

interface Props {
  groups: GroupItem[];
  activeGroupId: string;
  onSelectGroup: (id: string) => void;
  onAddGroup: (name: string) => void;
  syncing: boolean;
  syncLogs: SyncLogEntry[];
  onTriggerSync: () => void;
  onOpenPopupDemo: () => void;
  onOpenSettings: () => void;
  userSession: UserSession | null;
  onOpenAuthPage: () => void;
}

export const TopDock: React.FC<Props> = ({
  groups,
  activeGroupId,
  onSelectGroup,
  onAddGroup,
  syncing,
  syncLogs,
  onTriggerSync,
  onOpenPopupDemo,
  onOpenSettings,
  userSession,
  onOpenAuthPage,
}) => {
  const [showSyncMenu, setShowSyncMenu] = useState(false);
  const [addingGroup, setAddingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const syncRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (syncRef.current && !syncRef.current.contains(e.target as Node)) {
        setShowSyncMenu(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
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

  return (
    <header className="w-full max-w-[1220px] mx-auto px-5 pt-4 flex flex-wrap items-center justify-between gap-3 relative z-30">
      {/* Left: Brand Optical Prism Mark */}
      <div className="flex items-center gap-2.5">
        <div className="glass-pill rounded-2xl px-3 py-1.5 flex items-center gap-2.5">
          <div className="w-6 h-6 rounded-lg relative flex items-center justify-center overflow-hidden shadow-sm bg-gradient-to-tr from-sky-500 via-indigo-500 to-fuchsia-400">
            <div className="w-2.5 h-2.5 bg-white/95 rotate-45 rounded-[2px]" />
          </div>
          <span className="font-display font-bold tracking-tight text-slate-900 text-[15px]">
            ktab
          </span>
          <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md bg-sky-500/10 text-sky-700 font-mono-tech text-[10px] font-medium">
            SPATIAL
          </span>
        </div>
      </div>

      {/* Center: Spatial Group Capsule Navigation */}
      <nav
        aria-label="快捷方式分组"
        className="glass-pill rounded-full p-1 flex items-center gap-1 overflow-x-auto max-w-full"
      >
        {groups.map((g) => {
          const active = g.id === activeGroupId;
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => onSelectGroup(g.id)}
              className={`relative px-3.5 py-1.5 rounded-full text-[13px] font-medium transition-all duration-200 whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                active
                  ? 'bg-white text-slate-900 shadow-[0_2px_10px_-2px_rgba(15,23,42,0.12)]'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
              }`}
            >
              <span
                className="w-1.5 h-1.5 rounded-full transition-transform duration-200"
                style={{
                  backgroundColor: g.accent,
                  transform: active ? 'scale(1.15)' : 'scale(0.85)',
                  opacity: active ? 1 : 0.6,
                }}
              />
              {g.name}
            </button>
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
            className="w-7 h-7 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-white/70 transition-colors cursor-pointer"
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
            className="glass-pill rounded-full px-3 py-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:bg-white/95 transition-all cursor-pointer"
            title="PocketBase Local-First 实时同步状态"
          >
            <Cloud
              className={`w-3.5 h-3.5 ${
                !userSession
                  ? 'text-slate-400'
                  : syncing
                  ? 'text-sky-500 animate-pulse'
                  : 'text-emerald-500'
              }`}
            />
            <span className="hidden lg:inline text-slate-700">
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

        {/* Mock Extension Popup Button */}
        <button
          type="button"
          onClick={onOpenPopupDemo}
          className="glass-pill rounded-full px-3 py-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:bg-white/95 hover:text-sky-700 transition-all cursor-pointer"
          title="体验 Chrome 扩展一键收藏当前页弹窗"
        >
          <Pin className="w-3.5 h-3.5 text-sky-600" />
          <span className="hidden sm:inline">模拟收藏</span>
        </button>

        {/* System Settings Button */}
        <button
          type="button"
          onClick={onOpenSettings}
          className="glass-pill rounded-full px-3 py-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-800 hover:bg-white/95 transition-all cursor-pointer"
          title="打开系统设置中心"
        >
          <Settings className="w-3.5 h-3.5 text-indigo-600" />
          <span className="hidden sm:inline">设置</span>
        </button>

        {/* Account / Login Page Preview Pill */}
        <button
          type="button"
          onClick={onOpenAuthPage}
          className="glass-pill rounded-full pl-1.5 pr-3 py-1 flex items-center gap-2 text-xs font-semibold text-slate-800 hover:bg-white transition-all cursor-pointer"
          title={userSession ? '切换账号或预览登录页' : '打开登录页'}
        >
          {userSession ? (
            <>
              <span className="w-6 h-6 rounded-full bg-gradient-to-tr from-sky-500 to-indigo-500 text-white text-[11px] font-bold flex items-center justify-center shadow-xs">
                {userSession.displayName.slice(0, 1).toUpperCase()}
              </span>
              <span className="hidden md:inline">{userSession.displayName}</span>
            </>
          ) : (
            <>
              <span className="w-6 h-6 rounded-full bg-slate-900 text-white flex items-center justify-center">
                <LogIn className="w-3 h-3" />
              </span>
              <span>登录</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
};
