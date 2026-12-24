import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Copy,
  CopyPlus,
  ExternalLink,
  FolderInput,
  FolderMinus,
  ImageOff,
  ImagePlus,
  LayoutGrid,
  LogIn,
  Palette,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Settings,
  Trash2,
} from 'lucide-react';
import { GROUP_ACCENT_PALETTE } from '@ktab/shared';
import { ENV_TONE_STYLES } from '../data/seedData';
import { useDismissibleLayer } from '../hooks/useDismissibleLayer';
import type { BookmarkItem, GroupItem, WorkspaceFolder } from '../types';
import { BookmarkIcon } from './BookmarkIcon';

export type ContextMenuState =
  | { kind: 'canvas'; x: number; y: number }
  | { kind: 'tile'; x: number; y: number; item: BookmarkItem }
  | {
      kind: 'dock';
      x: number;
      y: number;
      item: BookmarkItem;
      index: number;
      total: number;
    }
  | {
      kind: 'group';
      x: number;
      y: number;
      group: GroupItem;
      index: number;
      total: number;
      bookmarkCount: number;
    };

interface Props {
  menu: ContextMenuState | null;
  groups: GroupItem[];
  activeGroupId: string;
  activeGroupFolders: WorkspaceFolder[];
  dockIdSet: ReadonlySet<string>;
  onClose: () => void;
  onLaunch: (title: string, url: string, badge?: string) => void;
  onCopyUrl: (url: string) => void;
  onEditItem: (item: BookmarkItem) => void;
  onDuplicateItem: (item: BookmarkItem) => void;
  onMoveItemToGroup: (itemId: string, targetGroupId: string) => void;
  onMoveItemToFolder: (itemId: string, targetFolderId: string) => void;
  onRemoveItemFromFolder: (itemId: string) => void;
  onCreateFolder: () => void;
  onAutoTidyGrid: () => void;
  onDeleteItem: (itemId: string) => void;
  onPinToDock: (itemId: string) => void;
  onUnpinFromDock: (itemId: string) => void;
  onMoveDockItem: (itemId: string, direction: 'left' | 'right') => void;
  onLocateItemGroup: (groupId: string) => void;
  onRenameGroup: (groupId: string) => void;
  onChangeGroupAccent: (groupId: string, accent: string) => void;
  onUploadGroupWallpaper: (groupId: string) => void;
  onResetGroupWallpaper: (groupId: string) => void;
  onMoveGroup: (groupId: string, direction: 'left' | 'right') => void;
  onDeleteGroup: (groupId: string) => void;
  onAddNewNode: () => void;
  onUploadCurrentTabWallpaper: () => void;
  onCycleWallpaper: () => void;
  onOpenPopupDemo: () => void;
  onOpenSettings: () => void;
  onOpenAuthPage: () => void;
}

export const ContextMenu: React.FC<Props> = ({
  menu,
  groups,
  activeGroupId,
  activeGroupFolders,
  dockIdSet,
  onClose,
  onLaunch,
  onCopyUrl,
  onEditItem,
  onDuplicateItem,
  onMoveItemToGroup,
  onMoveItemToFolder,
  onRemoveItemFromFolder,
  onCreateFolder,
  onAutoTidyGrid,
  onDeleteItem,
  onPinToDock,
  onUnpinFromDock,
  onMoveDockItem,
  onLocateItemGroup,
  onRenameGroup,
  onChangeGroupAccent,
  onUploadGroupWallpaper,
  onResetGroupWallpaper,
  onMoveGroup,
  onDeleteGroup,
  onAddNewNode,
  onUploadCurrentTabWallpaper,
  onCycleWallpaper,
  onOpenPopupDemo,
  onOpenSettings,
  onOpenAuthPage,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [showMoveSub, setShowMoveSub] = useState(false);
  const [showFolderSub, setShowFolderSub] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 12, top: 12 });

  useEffect(() => {
    setShowMoveSub(false);
    setShowFolderSub(false);
  }, [menu]);

  useLayoutEffect(() => {
    if (!menu) return;
    const menuWidth = ref.current?.offsetWidth || 240;
    const actualHeight =
      ref.current?.offsetHeight ||
      (menu.kind === 'tile' || menu.kind === 'dock'
        ? 340
        : menu.kind === 'group'
        ? 310
        : 230);
    const left = Math.max(12, Math.min(menu.x, window.innerWidth - menuWidth - 12));
    const top = Math.max(12, Math.min(menu.y, window.innerHeight - actualHeight - 12));
    setPos({ left, top });
  }, [menu, showMoveSub, showFolderSub]);

  useDismissibleLayer(Boolean(menu), [ref], onClose);

  if (!menu) return null;

  const menuWidth = 240;

  return (
    <div
      ref={ref}
      style={{ left: pos.left, top: pos.top, width: menuWidth }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[120] max-h-[calc(100vh-24px)] overflow-y-auto ktab-scroll glass-popover rounded-2xl p-1.5 animate-card-enter select-none"
    >
      {menu.kind === 'tile' ? (
        <>
          {/* Tile Identity Header */}
          <div className="flex items-center gap-2.5 px-2.5 py-2 mb-1 border-b border-[#C89E42]/25">
            <BookmarkIcon
              iconType={menu.item.iconType}
              iconValue={menu.item.iconValue}
              accentColor={menu.item.accentColor}
              size="sm"
            />
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#1C1917] truncate">
                {menu.item.title}
              </div>
              <div className="font-mono-tech text-[10px] text-[#786852] truncate">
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
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#1C1917] hover:bg-[#EFE4CF]/75 hover:text-[#7A5B22] transition-colors cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#9A7226]" />
            <span>新标签页打开主地址</span>
          </button>

          {dockIdSet.has(menu.item.id) ? (
            <button
              type="button"
              onClick={() => {
                onUnpinFromDock(menu.item.id);
                onClose();
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#5C4A2C] hover:bg-[#EFE4CF]/75 hover:text-[#7A5B22] transition-colors cursor-pointer"
            >
              <PinOff className="w-3.5 h-3.5 text-[#9A7226]" />
              <span>从底部 Dock 栏移除</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onPinToDock(menu.item.id);
                onClose();
              }}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-[#6E5120] bg-[#FAF4E6]/75 hover:bg-[#EFE4CF] hover:text-[#4F3914] transition-colors cursor-pointer my-0.5"
            >
              <span className="flex items-center gap-2.5">
                <Pin className="w-3.5 h-3.5 text-[#9A7226]" />
                <span>固定到底部 Dock 栏</span>
              </span>
              <span className="font-mono-tech text-[9.5px] px-1.5 py-[0.5px] rounded-full border border-[#D9C7A3] text-[#8E7347] bg-white/80">
                DOCK
              </span>
            </button>
          )}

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
            <span>编辑 Link 与环境</span>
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

          {/* Move to / remove from Silksong folder */}
          {activeGroupFolders.some((f) => f.bookmarkIds.includes(menu.item.id)) && (
            <button
              type="button"
              onClick={() => {
                onRemoveItemFromFolder(menu.item.id);
                onClose();
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#6E5120] hover:bg-[#EFE4CF]/75 transition-colors cursor-pointer"
            >
              <FolderMinus className="w-3.5 h-3.5 text-[#9A7226]" />
              <span>移出文件夹回到桌面</span>
            </button>
          )}

          {activeGroupFolders.filter((f) => !f.bookmarkIds.includes(menu.item.id)).length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowFolderSub((v) => !v)}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100/90 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <LayoutGrid className="w-3.5 h-3.5 text-[#9A7226]" />
                  放入文件夹
                </span>
                <ChevronRight
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                    showFolderSub ? 'rotate-90' : ''
                  }`}
                />
              </button>
              {showFolderSub && (
                <div className="pl-4 pr-1 py-1 space-y-0.5">
                  {activeGroupFolders
                    .filter((f) => !f.bookmarkIds.includes(menu.item.id))
                    .map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          onMoveItemToFolder(menu.item.id, f.id);
                          onClose();
                        }}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium text-slate-700 hover:bg-[#FAF4E6] hover:text-[#7A5B22] cursor-pointer"
                      >
                        <span className="truncate">{f.title}</span>
                        <span className="font-mono-tech text-[10px] text-slate-400 shrink-0">
                          {f.rows}×{f.cols}
                        </span>
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}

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
            <span>删除 Link</span>
          </button>
        </>
      ) : menu.kind === 'dock' ? (
        <>
          {/* Dock Item Identity Header */}
          <div className="flex items-center justify-between gap-2 px-2.5 py-2 mb-1 border-b border-[#C89E42]/25">
            <div className="flex items-center gap-2.5 min-w-0">
              <BookmarkIcon
                iconType={menu.item.iconType}
                iconValue={menu.item.iconValue}
                accentColor={menu.item.accentColor}
                size="sm"
              />
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#1C1917] truncate">
                  {menu.item.title}
                </div>
                <div className="font-mono-tech text-[10px] text-[#786852] truncate">
                  {menu.item.url}
                </div>
              </div>
            </div>
            <span className="font-mono-tech text-[9px] font-semibold px-1.5 py-0.5 rounded-full border border-[#D8C59F] text-[#8E7347] bg-[#FCF9F2] shrink-0">
              DOCK
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              onLaunch(menu.item.title, menu.item.url, 'Dock');
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#1C1917] hover:bg-[#EFE4CF]/75 hover:text-[#7A5B22] transition-colors cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#9A7226]" />
            <span>新标签页打开主地址</span>
          </button>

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

          {menu.item.groupId !== activeGroupId && (
            <button
              type="button"
              onClick={() => {
                onLocateItemGroup(menu.item.groupId);
                onClose();
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100/90 transition-colors cursor-pointer"
            >
              <FolderInput className="w-3.5 h-3.5 text-slate-500" />
              <span>切换到所属分组</span>
            </button>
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
            <span>编辑 Link 与环境</span>
          </button>

          {menu.total > 1 && (
            <div className="grid grid-cols-2 gap-1 px-1 pt-1">
              <button
                type="button"
                disabled={menu.index === 0}
                onClick={() => {
                  onMoveDockItem(menu.item.id, 'left');
                  onClose();
                }}
                className="flex items-center justify-center gap-1 py-1.5 rounded-xl text-[11px] font-medium text-slate-700 hover:bg-slate-100/90 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>左移</span>
              </button>
              <button
                type="button"
                disabled={menu.index === menu.total - 1}
                onClick={() => {
                  onMoveDockItem(menu.item.id, 'right');
                  onClose();
                }}
                className="flex items-center justify-center gap-1 py-1.5 rounded-xl text-[11px] font-medium text-slate-700 hover:bg-slate-100/90 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>右移</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          )}

          <div className="my-1 border-t border-slate-200/70" />

          <button
            type="button"
            onClick={() => {
              onUnpinFromDock(menu.item.id);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold text-[#8A5A1E] hover:bg-[#FAF1E0] transition-colors cursor-pointer"
          >
            <PinOff className="w-3.5 h-3.5" />
            <span>从底部 Dock 栏移除</span>
          </button>
        </>
      ) : menu.kind === 'group' ? (
        <>
          {/* Group Header */}
          <div className="flex items-center justify-between gap-2 px-2.5 py-2 mb-1 border-b border-slate-200/70">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: menu.group.accent }}
              />
              <span className="text-xs font-bold text-slate-900 truncate">
                {menu.group.name}
              </span>
            </div>
            <span className="font-mono-tech text-[10px] text-slate-400 shrink-0">
              {menu.bookmarkCount} Link
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              onRenameGroup(menu.group.id);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-800 hover:bg-slate-100/90 transition-colors cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5 text-slate-500" />
            <span>重命名分组</span>
          </button>

          {/* Inline Accent Color Picker */}
          <div className="px-2.5 py-1.5">
            <div className="font-mono-tech text-[9.5px] font-semibold text-slate-400 uppercase mb-1.5">
              分组色标
            </div>
            <div className="flex items-center justify-between gap-1">
              {GROUP_ACCENT_PALETTE.map((color) => {
                const active = menu.group.accent.toLowerCase() === color.toLowerCase();
                return (
                  <button
                    key={color}
                    type="button"
                    onClick={() => onChangeGroupAccent(menu.group.id, color)}
                    title={`切换色标 ${color}`}
                    className={`w-5 h-5 rounded-full transition-transform hover:scale-115 cursor-pointer flex items-center justify-center ${
                      active ? 'ring-2 ring-offset-1 ring-slate-900 scale-110' : ''
                    }`}
                    style={{ backgroundColor: color }}
                  />
                );
              })}
            </div>
          </div>

          <div className="my-1 border-t border-slate-200/70" />

          <button
            type="button"
            onClick={() => {
              onUploadGroupWallpaper(menu.group.id);
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100/90 transition-colors cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5 text-slate-500" />
            <span>更换此分组背景图</span>
          </button>

          {menu.group.wallpaperUrl && (
            <button
              type="button"
              onClick={() => {
                onResetGroupWallpaper(menu.group.id);
                onClose();
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100/90 transition-colors cursor-pointer"
            >
              <ImageOff className="w-3.5 h-3.5 text-slate-400" />
              <span>恢复跟随全局背景</span>
            </button>
          )}

          {/* Reorder Left / Right */}
          {menu.total > 1 && (
            <div className="grid grid-cols-2 gap-1 px-1 pt-1">
              <button
                type="button"
                disabled={menu.index === 0}
                onClick={() => {
                  onMoveGroup(menu.group.id, 'left');
                  onClose();
                }}
                className="flex items-center justify-center gap-1 py-1.5 rounded-xl text-[11px] font-medium text-slate-700 hover:bg-slate-100/90 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>左移</span>
              </button>
              <button
                type="button"
                disabled={menu.index === menu.total - 1}
                onClick={() => {
                  onMoveGroup(menu.group.id, 'right');
                  onClose();
                }}
                className="flex items-center justify-center gap-1 py-1.5 rounded-xl text-[11px] font-medium text-slate-700 hover:bg-slate-100/90 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>右移</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          )}

          <div className="my-1 border-t border-slate-200/70" />

          {menu.total <= 1 ? (
            <div className="px-2.5 py-1.5 text-[11px] text-slate-400 text-center">
              至少需保留 1 个分组
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                onDeleteGroup(menu.group.id);
                onClose();
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>删除分组</span>
            </button>
          )}
        </>
      ) : (
        <>
          <div className="px-2.5 py-1.5 mb-1 border-b border-[#C89E42]/25 font-mono-tech text-[10px] font-semibold text-[#8C6620] uppercase tracking-wider">
            KTAB // 快捷操作
          </div>

          <button
            type="button"
            onClick={() => {
              onAddNewNode();
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#1C1917] hover:bg-[#EFE4CF]/75 hover:text-[#7A5B22] transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#9A7226]" />
            <span>新增 Link</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onCreateFolder();
              onClose();
            }}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-medium text-[#6E5120] hover:bg-[#EFE4CF]/75 hover:text-[#4F3914] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <LayoutGrid className="w-3.5 h-3.5 text-[#9A7226]" />
              <span>新建文件夹</span>
            </span>
            <span className="font-mono-tech text-[9.5px] px-1.5 py-[0.5px] rounded-full border border-[#D9C7A3] text-[#8E7347] bg-white/80">
              网格
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onAutoTidyGrid();
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#3C3326] hover:bg-[#EFE4CF]/75 hover:text-[#7A5B22] transition-colors cursor-pointer"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-[#8C6620] opacity-75" />
            <span>整理对齐当前桌面</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onUploadCurrentTabWallpaper();
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#3C3326] hover:bg-[#EFE4CF]/75 hover:text-[#7A5B22] transition-colors cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5 text-[#9A7226]" />
            <span>为当前分组上传背景图</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onCycleWallpaper();
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#3C3326] hover:bg-[#EFE4CF]/75 transition-colors cursor-pointer"
          >
            <Palette className="w-3.5 h-3.5 text-[#8C6620]" />
            <span>切换壁纸库下一张背景</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenPopupDemo();
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-[#3C3326] hover:bg-[#EFE4CF]/75 transition-colors cursor-pointer"
          >
            <Pin className="w-3.5 h-3.5 text-[#8C6620]" />
            <span>一键收藏当前页</span>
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
