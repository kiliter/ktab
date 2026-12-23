import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Copy,
  CopyPlus,
  ExternalLink,
  FolderInput,
  LogIn,
  Palette,
  Pencil,
  Pin,
  Plus,
  Settings,
  Trash2,
} from 'lucide-react';
import { ENV_TONE_STYLES } from '../data/seedData';
import type { BookmarkItem, GroupItem } from '../types';
import { BookmarkIcon } from './BookmarkIcon';

export type ContextMenuState =
  | { kind: 'canvas'; x: number; y: number }
  | { kind: 'tile'; x: number; y: number; item: BookmarkItem };

interface Props {
  menu: ContextMenuState | null;
  groups: GroupItem[];
  onClose: () => void;
  onLaunch: (title: string, url: string, badge?: string) => void;
  onCopyUrl: (url: string) => void;
  onEditItem: (item: BookmarkItem) => void;
  onDuplicateItem: (item: BookmarkItem) => void;
  onMoveItemToGroup: (itemId: string, targetGroupId: string) => void;
  onDeleteItem: (itemId: string) => void;
  onAddNewNode: () => void;
  onCycleWallpaper: () => void;
  onOpenPopupDemo: () => void;
  onOpenSettings: () => void;
  onOpenAuthPage: () => void;
}

export const ContextMenu: React.FC<Props> = ({
  menu,
  groups,
  onClose,
  onLaunch,
  onCopyUrl,
  onEditItem,
  onDuplicateItem,
  onMoveItemToGroup,
  onDeleteItem,
  onAddNewNode,
  onCycleWallpaper,
  onOpenPopupDemo,
  onOpenSettings,
  onOpenAuthPage,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [showMoveSub, setShowMoveSub] = useState(false);

  useEffect(() => {
    setShowMoveSub(false);
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  // Smart viewport clamping so menu never clips off screen
  const menuWidth = 236;
  const estHeight = menu.kind === 'tile' ? 320 : 230;
  const left = Math.min(menu.x, Math.max(12, window.innerWidth - menuWidth - 12));
  const top = Math.min(menu.y, Math.max(12, window.innerHeight - estHeight - 12));

  return (
    <div
      ref={ref}
      style={{ left, top, width: menuWidth }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[120] glass-popover rounded-2xl p-1.5 animate-card-enter select-none"
    >
      {menu.kind === 'tile' ? (
        <>
          {/* Tile Identity Header */}
          <div className="flex items-center gap-2.5 px-2.5 py-2 mb-1 border-b border-slate-200/70">
            <BookmarkIcon
              iconType={menu.item.iconType}
              iconValue={menu.item.iconValue}
              accentColor={menu.item.accentColor}
              size="sm"
            />
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 truncate">
                {menu.item.title}
              </div>
              <div className="font-mono-tech text-[10px] text-slate-400 truncate">
                {menu.item.url}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onLaunch(menu.item.title, menu.item.url);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-800 hover:bg-sky-50 hover:text-sky-700 transition-colors cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5 text-sky-600" />
            <span>新标签页打开主地址</span>
          </button>

          {/* Direct multi-environment quick links inside context menu */}
          {menu.item.environments && menu.item.environments.length > 0 && (
            <div className="my-1 py-1 border-y border-slate-200/70 space-y-0.5">
              <div className="px-2.5 py-0.5 font-mono-tech text-[9.5px] font-semibold text-slate-400 uppercase">
                直达环境 ({menu.item.environments.length})
              </div>
              {menu.item.environments.map((env) => {
                const tone = ENV_TONE_STYLES[env.tone];
                return (
                  <button
                    key={env.id}
                    type="button"
                    onClick={() => {
                      onLaunch(`${menu.item.title} · ${env.label}`, env.url, env.label);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-700 hover:bg-sky-50 hover:text-sky-700 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: tone.dot }}
                      />
                      {env.label}
                    </span>
                    <span className="font-mono-tech text-[10px] text-slate-400">
                      {env.note || '打开'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              onCopyUrl(menu.item.url);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100/90 transition-colors cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-slate-500" />
            <span>复制链接地址</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onEditItem(menu.item);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100/90 transition-colors cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5 text-slate-500" />
            <span>编辑节点与环境</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onDuplicateItem(menu.item);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100/90 transition-colors cursor-pointer"
          >
            <CopyPlus className="w-3.5 h-3.5 text-slate-500" />
            <span>创建副本</span>
          </button>

          {/* Move to group submenu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowMoveSub((v) => !v)}
              className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100/90 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <FolderInput className="w-3.5 h-3.5 text-slate-500" />
                移动到分组
              </span>
              <ChevronRight
                className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                  showMoveSub ? 'rotate-90' : ''
                }`}
              />
            </button>
            {showMoveSub && (
              <div className="pl-4 pr-1 py-1 space-y-0.5">
                {groups
                  .filter((g) => g.id !== menu.item.groupId)
                  .map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        onMoveItemToGroup(menu.item.id, g.id);
                        onClose();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium text-slate-700 hover:bg-sky-50 hover:text-sky-700 cursor-pointer"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: g.accent }}
                      />
                      {g.name}
                    </button>
                  ))}
              </div>
            )}
          </div>

          <div className="my-1 border-t border-slate-200/70" />

          <button
            type="button"
            onClick={() => {
              onDeleteItem(menu.item.id);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>删除节点</span>
          </button>
        </>
      ) : (
        <>
          <div className="px-2.5 py-1.5 mb-1 border-b border-slate-200/70 font-mono-tech text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
            KTAB // 快捷操作
          </div>

          <button
            type="button"
            onClick={() => {
              onAddNewNode();
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-800 hover:bg-sky-50 hover:text-sky-700 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-sky-600" />
            <span>新增快捷节点</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onCycleWallpaper();
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100/90 transition-colors cursor-pointer"
          >
            <Palette className="w-3.5 h-3.5 text-indigo-500" />
            <span>切换下一款亮色光影壁纸</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenPopupDemo();
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100/90 transition-colors cursor-pointer"
          >
            <Pin className="w-3.5 h-3.5 text-sky-500" />
            <span>模拟扩展一键收藏</span>
          </button>

          <div className="my-1 border-t border-slate-200/70" />

          <button
            type="button"
            onClick={() => {
              onOpenSettings();
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100/90 transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 text-slate-500" />
            <span>系统设置中心</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenAuthPage();
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100/90 transition-colors cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5 text-slate-500" />
            <span>登录页 / 切换云同步账号</span>
          </button>
        </>
      )}
    </div>
  );
};
