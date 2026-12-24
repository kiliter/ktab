import React, { useEffect, useState } from 'react';
import {
  ArrowUpCircle,
  Database,
  Palette,
  Search,
  ShieldCheck,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AppearanceConfig,
  CustomSearchEngine,
  GroupItem,
  SecuritySettings,
  SyncLogEntry,
  UserSession,
  WallpaperGalleryItem,
} from '../types';
import type { ConfirmDialogState } from './ConfirmDialog';
import { AccountTab } from './settings/AccountTab';
import { AppearanceTab } from './settings/AppearanceTab';
import { BackupTab } from './settings/BackupTab';
import { GeneralTab } from './settings/GeneralTab';
import { SearchTab } from './settings/SearchTab';
import { UpdateTab } from './settings/UpdateTab';
import { ModalShell } from './ui/ModalShell';

export type SettingsTabId =
  | 'general'
  | 'appearance'
  | 'search'
  | 'account'
  | 'backup'
  | 'update';

interface Props {
  open: boolean;
  initialTab?: SettingsTabId;
  hasSystemUpdate?: boolean;
  onUpdateAvailabilityChange?: (hasUpdate: boolean) => void;
  config: AppearanceConfig;
  groups: GroupItem[];
  activeGroupId: string;
  wallpaperGallery: WallpaperGalleryItem[];
  engines: CustomSearchEngine[];
  userSession: UserSession | null;
  security: SecuritySettings;
  syncLogs: SyncLogEntry[];
  onChangeConfig: (next: AppearanceConfig) => void;
  onSetGroupWallpaper: (groupId: string, url: string | undefined) => void;
  onUploadWallpaper: (file: File, targetGroupId: string | 'global') => void;
  onDeleteGalleryWallpaper: (id: string) => void;
  onChangeEngines: (next: CustomSearchEngine[]) => void;
  onChangeSecurity: (next: SecuritySettings) => void;
  onTriggerSync: () => void;
  onLogout: () => void;
  onOpenAuthPage: () => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onResetDemo: () => void;
  onOpenExtensionGuide?: () => void;
  onRequestConfirm: (dialog: ConfirmDialogState) => void;
  onClose: () => void;
}

const NAV_ITEMS: Array<{
  id: SettingsTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'general', label: '常规与交互', icon: Sliders },
  { id: 'appearance', label: '壁纸与外观', icon: Palette },
  { id: 'search', label: '搜索引擎', icon: Search },
  { id: 'account', label: '账号与安全', icon: ShieldCheck },
  { id: 'backup', label: '数据与备份', icon: Database },
  { id: 'update', label: '系统更新', icon: ArrowUpCircle },
];

export const SettingsModal: React.FC<Props> = ({
  open,
  initialTab,
  hasSystemUpdate,
  onUpdateAvailabilityChange,
  config,
  groups,
  activeGroupId,
  wallpaperGallery,
  engines,
  userSession,
  security,
  syncLogs,
  onChangeConfig,
  onSetGroupWallpaper,
  onUploadWallpaper,
  onDeleteGalleryWallpaper,
  onChangeEngines,
  onChangeSecurity,
  onTriggerSync,
  onLogout,
  onOpenAuthPage,
  onExportJson,
  onImportJson,
  onResetDemo,
  onOpenExtensionGuide,
  onRequestConfirm,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab || 'general');

  useEffect(() => {
    if (open && initialTab) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  if (!open) return null;

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      panelClassName="w-full max-w-[820px] h-[min(620px,88vh)] overflow-hidden flex flex-col sm:flex-row"
    >
      {/* Left Navigation Sidebar */}
      <aside className="w-full sm:w-[210px] bg-[#F5ECDB]/70 border-b sm:border-b-0 sm:border-r border-[#C89E42]/28 p-4 flex flex-col justify-between shrink-0">
        <div>
          <div className="flex items-center justify-between sm:justify-start gap-2.5 px-2 pb-4 mb-3 border-b border-[#C89E42]/25">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#9A7226]" />
              <span className="font-display font-bold text-sm text-[#1C1917]">
                ktab 系统设置
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="sm:hidden w-7 h-7 rounded-full hover:bg-[#EFE4CF] flex items-center justify-center text-[#786852] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="flex sm:flex-col gap-1 overflow-x-auto">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#171512] text-[#F5E1A4] shadow-xs ring-1 ring-[#D4AF37]/60'
                      : 'text-[#5C4E3A] hover:bg-[#FFFDF9]/80 hover:text-[#1C1917]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.id === 'update' && hasSystemUpdate && (
                    <span
                      className={`ml-auto px-1.5 py-0.5 rounded-full font-mono-tech text-[9px] font-bold ${
                        active
                          ? 'bg-[#D4AF37] text-[#171512]'
                          : 'bg-[#171512] text-[#F5E1A4]'
                      }`}
                    >
                      NEW
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden sm:block pt-3 border-t border-[#C89E42]/25 px-2">
          <div className="font-mono-tech text-[10px] text-[#8C6620] font-semibold">
            KTAB // LOCAL-FIRST ENGINE
          </div>
          <div className="text-[11px] text-[#786852] mt-0.5">
            IndexedDB + PocketBase SSE
          </div>
        </div>
      </aside>

      {/* Right Detail Panel */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <div className="hidden sm:flex items-center justify-between px-6 py-4 border-b border-[#C89E42]/25 shrink-0">
          <h2 className="font-display font-bold text-base text-[#1C1917]">
            {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-[#EFE4CF] flex items-center justify-center text-[#786852] hover:text-[#1C1917] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {activeTab === 'account' ? (
          <AccountTab
            userSession={userSession}
            security={security}
            syncLogs={syncLogs}
            onChangeSecurity={onChangeSecurity}
            onTriggerSync={onTriggerSync}
            onLogout={onLogout}
            onOpenAuthPage={onOpenAuthPage}
            onRequestConfirm={onRequestConfirm}
            onClose={onClose}
          />
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto ktab-scroll p-6 space-y-5">
            {activeTab === 'general' && (
              <GeneralTab
                config={config}
                onChangeConfig={onChangeConfig}
                onOpenExtensionGuide={onOpenExtensionGuide}
              />
            )}

            {activeTab === 'appearance' && (
              <AppearanceTab
                config={config}
                groups={groups}
                activeGroupId={activeGroupId}
                wallpaperGallery={wallpaperGallery}
                onChangeConfig={onChangeConfig}
                onSetGroupWallpaper={onSetGroupWallpaper}
                onUploadWallpaper={onUploadWallpaper}
                onDeleteGalleryWallpaper={onDeleteGalleryWallpaper}
                onRequestConfirm={onRequestConfirm}
              />
            )}

            {activeTab === 'search' && (
              <SearchTab
                config={config}
                engines={engines}
                onChangeConfig={onChangeConfig}
                onChangeEngines={onChangeEngines}
                onRequestConfirm={onRequestConfirm}
              />
            )}

            {activeTab === 'backup' && (
              <BackupTab
                userSession={userSession}
                onExportJson={onExportJson}
                onImportJson={onImportJson}
                onResetDemo={onResetDemo}
                onRequestConfirm={onRequestConfirm}
                onClose={onClose}
              />
            )}

            {activeTab === 'update' && (
              <UpdateTab
                userSession={userSession}
                onUpdateAvailabilityChange={onUpdateAvailabilityChange}
                onRequestConfirm={onRequestConfirm}
              />
            )}
          </div>
        )}
      </div>
    </ModalShell>
  );
};
