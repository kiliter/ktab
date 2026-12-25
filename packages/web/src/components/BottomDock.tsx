import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { Pin, Plus } from 'lucide-react';
import { useTimeoutRef } from '../hooks/useTimeoutRef';
import type { BookmarkItem, ProjectEnvItem } from '../types';
import { copyTextToClipboard, isEditableTarget } from '../utils/browserIo';
import type { WallpaperTone } from '../utils/wallpaperTone';
import { BookmarkIcon } from './BookmarkIcon';
import { EnvHudPopover, type PopoverCoords } from './EnvHudPopover';
import { emitGoldStarburst } from './GoldParticleCanvas';

export const BOTTOM_DOCK_DROPPABLE_ID = '__ktab_bottom_dock__';

export interface DockPinnedSignal {
  id: string;
  seq: number;
}

interface Props {
  items: BookmarkItem[];
  activeGroupId: string;
  vividHover: boolean;
  wallpaperTone: WallpaperTone;
  isAnyDragging: boolean;
  pinnedSignal: DockPinnedSignal | null;
  onLaunch: (title: string, url: string, badge?: string) => void;
  onDockContextMenu: (e: React.MouseEvent, item: BookmarkItem, index: number) => void;
  onAddNewNode: () => void;
  onPrefetchShortcutModal?: () => void;
}

/**
 * 120FPS Floating Crystal-Porcelain & 18K Champagne-Gold Bottom Dock:
 * - Pure GPU Gaussian fisheye magnification wave + parabolic upward arc + neighbor parting (0 Flexbox reflow, 0 setState)
 * - Cursor-tracked 24K specular foil rim (`--dock-mx` / `--dock-my`), 4-corner gold brackets & hover diamond lattice glide
 * - Newly-pinned 3D spring arrival + expanding shockwave ring + 2x Retina gold particle starburst
 * - Click elastic launch bounce + upward multi-env `EnvHudPopover` + `@dnd-kit` magnetic drop-to-pin target
 */
export const BottomDock: React.FC<Props> = React.memo(
  ({
    items,
    activeGroupId,
    vividHover,
    wallpaperTone,
    isAnyDragging,
    pinnedSignal,
    onLaunch,
    onDockContextMenu,
    onAddNewNode,
    onPrefetchShortcutModal,
  }) => {
    const { setNodeRef, isOver } = useDroppable({
      id: BOTTOM_DOCK_DROPPABLE_ID,
    });

    const dockRef = useRef<HTMLDivElement | null>(null);
    const stageRefs = useRef<Array<HTMLDivElement | null>>([]);
    const slotCentersRef = useRef<Array<{ cx: number; cy: number; width: number }>>([]);
    const dockRectRef = useRef<DOMRect | null>(null);
    const rafIdRef = useRef<number | null>(null);
    const pointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
    const lastHandledSeqRef = useRef(0);

    const [bouncingId, setBouncingId] = useState<string | null>(null);
    const [arrivingId, setArrivingId] = useState<string | null>(null);
    const [openEnvItem, setOpenEnvItem] = useState<BookmarkItem | null>(null);
    const [envCoords, setEnvCoords] = useState<PopoverCoords | null>(null);
    const [launchedEnvId, setLaunchedEnvId] = useState<string | null>(null);
    const [copiedKey, setCopiedKey] = useState<string | null>(null);

    const bounceTimer = useTimeoutRef();
    const arriveTimer = useTimeoutRef();
    const envCloseTimer = useTimeoutRef();
    const envLaunchTimer = useTimeoutRef();
    const copyTimer = useTimeoutRef();

    const isDarkWp = wallpaperTone === 'dark';

    const setDockCombinedRef = useCallback(
      (node: HTMLDivElement | null) => {
        setNodeRef(node);
        dockRef.current = node;
      },
      [setNodeRef]
    );

    const cancelRaf = useCallback(() => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    }, []);

    useEffect(() => cancelRaf, [cancelRaf]);

    const measureDockGeometry = useCallback(() => {
      const dockEl = dockRef.current;
      if (!dockEl) return;
      dockRectRef.current = dockEl.getBoundingClientRect();
      slotCentersRef.current = items.map((_, idx) => {
        const el = stageRefs.current[idx]?.parentElement;
        if (!el) return { cx: 0, cy: 0, width: 46 };
        const r = el.getBoundingClientRect();
        return {
          cx: r.left + r.width / 2,
          cy: r.top + r.height / 2,
          width: r.width,
        };
      });
    }, [items]);

    // Trigger 3D arrival spring + shockwave ring + 2x Retina gold particle burst STRICTLY ONCE per pin event
    useEffect(() => {
      if (!pinnedSignal || pinnedSignal.seq <= lastHandledSeqRef.current) return;
      const idx = items.findIndex((b) => b.id === pinnedSignal.id);
      if (idx === -1) return;

      lastHandledSeqRef.current = pinnedSignal.seq;
      setArrivingId(pinnedSignal.id);
      const frame = window.requestAnimationFrame(() => {
        const slotEl = stageRefs.current[idx];
        if (slotEl) {
          const r = slotEl.getBoundingClientRect();
          if (r.width > 0) {
            emitGoldStarburst(r.left + r.width / 2, r.top + r.height / 2);
          }
        }
      });
      arriveTimer.schedule(() => {
        setArrivingId((curr) => (curr === pinnedSignal.id ? null : curr));
      }, 640);

      return () => window.cancelAnimationFrame(frame);
    }, [pinnedSignal, items, arriveTimer]);

    const resetMagnification = useCallback(() => {
      cancelRaf();
      dockRectRef.current = null;
      if (dockRef.current) {
        delete dockRef.current.dataset.dockTracking;
      }
      for (const stage of stageRefs.current) {
        if (stage) {
          stage.style.transform = '';
        }
      }
    }, [cancelRaf]);

    useEffect(() => {
      if (isAnyDragging) {
        resetMagnification();
        setOpenEnvItem(null);
      }
    }, [isAnyDragging, resetMagnification]);

    const handleDockMouseEnter = () => {
      if (isAnyDragging) return;
      measureDockGeometry();
    };

    const handleDockMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
      if (isAnyDragging) return;
      if (!dockRectRef.current || slotCentersRef.current.length !== items.length) {
        measureDockGeometry();
      }
      pointerRef.current.x = e.clientX;
      pointerRef.current.y = e.clientY;

      if (rafIdRef.current !== null) return;
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null;
        const dockEl = dockRef.current;
        const dockRect = dockRectRef.current;
        if (!dockEl || !dockRect) return;

        if (dockEl.dataset.dockTracking !== 'true') {
          dockEl.dataset.dockTracking = 'true';
        }

        const localX = Math.max(0, Math.min(dockRect.width, pointerRef.current.x - dockRect.left));
        const localY = Math.max(0, Math.min(dockRect.height, pointerRef.current.y - dockRect.top));
        dockEl.style.setProperty('--dock-mx', `${localX}px`);
        dockEl.style.setProperty('--dock-my', `${localY}px`);

        const maxScaleGain = vividHover ? 0.36 : 0.22;
        const maxLift = vividHover ? -14 : -8;
        const maxSpread = vividHover ? 9.5 : 5.5;
        const sigma = 58;
        const twoSigmaSq = 2 * sigma * sigma;

        const centers = slotCentersRef.current;
        for (let i = 0; i < items.length; i++) {
          const stage = stageRefs.current[i];
          const center = centers[i];
          if (!stage || !center || center.width === 0) continue;

          const dx = center.cx - pointerRef.current.x;
          const dy = center.cy - pointerRef.current.y;
          const weight = Math.exp(-(dx * dx) / twoSigmaSq);

          if (weight < 0.015) {
            stage.style.transform = '';
            continue;
          }

          const scale = 1 + maxScaleGain * weight;
          const liftY = maxLift * weight;
          const pushX =
            Math.tanh(dx / 52) * maxSpread * Math.exp(-(dx * dx) / (2 * 112 * 112));
          const rotY = Math.max(-9, Math.min(9, (-dx / 36) * weight * (vividHover ? 7 : 4)));
          const rotX = Math.max(-8, Math.min(8, (dy / 36) * weight * (vividHover ? 6 : 3.5)));

          stage.style.transform = `perspective(520px) translate3d(${pushX.toFixed(2)}px, ${liftY.toFixed(2)}px, 0) scale(${scale.toFixed(3)}) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
        }
      });
    };

    const scheduleCloseEnvPopover = useCallback(() => {
      envCloseTimer.schedule(() => setOpenEnvItem(null), 180);
    }, [envCloseTimer]);

    const handleDockMouseLeave = () => {
      resetMagnification();
      scheduleCloseEnvPopover();
    };

    const handleSlotMouseEnter = (item: BookmarkItem, idx: number) => {
      if (isAnyDragging) return;
      const envs = item.environments ?? [];
      if (envs.length === 0) {
        if (openEnvItem) scheduleCloseEnvPopover();
        return;
      }

      envCloseTimer.clear();
      const slotEl = stageRefs.current[idx]?.parentElement;
      const dockEl = dockRef.current;
      const rect = slotEl?.getBoundingClientRect();
      const dockRect = dockEl?.getBoundingClientRect();
      if (!rect || !dockRect) return;

      const popW = 266;
      const centerX = rect.left + rect.width / 2;
      const left = Math.max(12, Math.min(centerX - popW / 2, window.innerWidth - popW - 12));
      const tetherOffsetX = Math.max(24, Math.min(popW - 24, centerX - left));

      // Active Dock tile holds translate3d(0, -6px, 0) scale(1.08) (~9.7px lift above resting slot top)
      const elevatedTileTop = rect.top - 9.5;
      const gap = 30;
      const crownClearance = 18;
      const popBottomY = Math.min(dockRect.top - 26, Math.round(elevatedTileTop - gap));
      const tetherLength = Math.max(26, Math.round(elevatedTileTop - popBottomY));
      const bottom = window.innerHeight - popBottomY;
      const maxListHeight = Math.min(
        340,
        Math.max(140, Math.floor(popBottomY - (56 + crownClearance)))
      );

      setEnvCoords({
        left,
        bottom,
        width: popW,
        tetherOffsetX,
        tetherLength,
        placement: 'top',
        maxListHeight,
      });
      setOpenEnvItem(item);
    };

    const triggerEnvLaunch = useCallback(
      (env: ProjectEnvItem) => {
        if (!openEnvItem) return;
        onLaunch(`${openEnvItem.title} · ${env.label}`, env.url, env.label);
        setLaunchedEnvId(env.id);
        envLaunchTimer.schedule(() => {
          setLaunchedEnvId((curr) => (curr === env.id ? null : curr));
        }, 650);
      },
      [openEnvItem, onLaunch, envLaunchTimer]
    );

    // Support 1~9 turbo keyboard launch & Escape close while a Dock multi-env popover is open
    useEffect(() => {
      if (!openEnvItem) return;
      const envs = openEnvItem.environments ?? [];
      const onKey = (e: KeyboardEvent) => {
        if (e.defaultPrevented) return;
        if (isEditableTarget(e.target)) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setOpenEnvItem(null);
          return;
        }
        if (/^[1-9]$/.test(e.key)) {
          const targetEnv = envs[Number(e.key) - 1];
          if (targetEnv) {
            e.preventDefault();
            triggerEnvLaunch(targetEnv);
          }
        }
      };
      const onResize = () => setOpenEnvItem(null);
      window.addEventListener('keydown', onKey);
      window.addEventListener('resize', onResize);
      return () => {
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('resize', onResize);
      };
    }, [openEnvItem, triggerEnvLaunch]);

    const handleCopyEnvUrl = useCallback(
      (e: React.MouseEvent, url: string, key: string) => {
        e.stopPropagation();
        copyTextToClipboard(url);
        setCopiedKey(key);
        copyTimer.schedule(() => setCopiedKey(null), 1300);
      },
      [copyTimer]
    );

    const handleClickDockItem = (e: React.MouseEvent, item: BookmarkItem) => {
      if (isAnyDragging) return;
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      emitGoldStarburst(rect.left + rect.width / 2, rect.top + rect.height / 2);
      setBouncingId(item.id);
      bounceTimer.schedule(() => {
        setBouncingId((curr) => (curr === item.id ? null : curr));
      }, 460);
      onLaunch(item.title, item.url, 'Dock');
    };

    return (
      <>
        <aside
          aria-label="底部快捷 Dock 栏"
          className="ktab-bottom-dock-wrap fixed bottom-3.5 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-24px)] select-none"
        >
          {/* Magnetic Drop-to-Pin Floating Banner when dragging a grid tile over the Dock */}
          {isAnyDragging && (
            <div
              className={`pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap px-3 py-1 rounded-full text-[11px] font-semibold border transition-all duration-150 ${
                isOver
                  ? 'bg-[#1D1914] text-[#FFF8EA] border-[#D4AF37] scale-105 shadow-md'
                  : isDarkWp
                  ? 'bg-[#1D1A15]/90 text-[#DFC695] border-[#C6AC7A]/45'
                  : 'bg-[#FFFDF9]/95 text-[#7A5E2E] border-[#C8AE7C]/75 shadow-xs'
              }`}
            >
              {isOver ? '✦ 松手固定到底部 Dock 栏' : '拖入此处可固定到 Dock 栏'}
            </div>
          )}

          <div
            ref={setDockCombinedRef}
            data-drop-over={isOver ? 'true' : 'false'}
            data-env-open={openEnvItem ? 'true' : 'false'}
            onMouseEnter={handleDockMouseEnter}
            onMouseMove={handleDockMouseMove}
            onMouseLeave={handleDockMouseLeave}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            className={`ktab-bottom-dock flex items-center gap-2.5 px-3.5 py-2.5 ${
              isAnyDragging && !isOver ? 'ring-1 ring-dashed ring-[#C8AE7C]/70' : ''
            }`}
          >
            {/* Clipped background lattice & 4-corner straight 1px gold hairlines (allows icons to levitate outside top edge!) */}
            <div aria-hidden="true" className="ktab-bottom-dock-clip">
              <div className="hud-corners" />
            </div>

            {items.length === 0 ? (
              <div className="relative z-20 flex items-center gap-2.5 px-1.5 py-0.5">
                <span
                  className={`w-7 h-7 rounded-xl border flex items-center justify-center shrink-0 ${
                    isDarkWp
                      ? 'bg-[#25211B] border-[#C6AC7A]/35 text-[#DFC695]'
                      : 'bg-[#FCFBF7] border-[#E0D4BD] text-[#8E7347]'
                  }`}
                >
                  <Pin className="w-3.5 h-3.5" />
                </span>
                <span
                  className={`text-[11.5px] font-medium whitespace-nowrap ${
                    isDarkWp ? 'text-[#E5DAC5]' : 'text-[#5C4E3A]'
                  }`}
                >
                  右键任意 Link 选择「固定到 Dock 栏」，或直接拖入此处
                </span>
              </div>
            ) : (
              <div className="relative z-20 flex items-end gap-2.5 px-0.5">
                {items.map((item, idx) => {
                  const isArriving = arrivingId === item.id;
                  const isBouncing = bouncingId === item.id;
                  const isInActiveGroup = item.groupId === activeGroupId;
                  const hasMultiEnv = (item.environments?.length ?? 0) > 0;
                  const isEnvActive = openEnvItem?.id === item.id;

                  return (
                    <div
                      key={item.id}
                      onMouseEnter={() => handleSlotMouseEnter(item, idx)}
                      className="dock-tile-slot group/dock relative flex flex-col items-center"
                    >
                      <div
                        ref={(el) => {
                          stageRefs.current[idx] = el;
                        }}
                        data-env-active={isEnvActive ? 'true' : 'false'}
                        className="dock-icon-stage relative flex flex-col items-center"
                      >
                        {/* Floating Tooltip for single-env items (multi-env opens full EnvHudPopover above) */}
                        {!hasMultiEnv && !isAnyDragging && (
                          <div
                            className={`pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-1 rounded-lg text-[11px] font-semibold border opacity-0 translate-y-1.5 group-hover/dock:opacity-100 group-hover/dock:translate-y-0 transition-[opacity,transform] duration-150 z-30 ${
                              isDarkWp
                                ? 'bg-[#171512]/96 text-[#FAF6EE] border-[#D4BA88]/45 shadow-md'
                                : 'bg-[#FFFDF9]/98 text-[#1C1917] border-[#C8AE7C]/70 shadow-sm'
                            }`}
                          >
                            {item.title}
                          </div>
                        )}

                        {/* Expanding 24K Gold Shockwave Halo on newly-pinned arrival */}
                        {isArriving && (
                          <span
                            aria-hidden="true"
                            className="dock-arrive-ring pointer-events-none absolute inset-0 rounded-[14px] border-2 border-[#D4AF37]"
                          />
                        )}

                        <button
                          type="button"
                          onClick={(e) => handleClickDockItem(e, item)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setOpenEnvItem(null);
                            onDockContextMenu(e, item, idx);
                          }}
                          aria-label={item.title}
                          className={`dock-tile w-[46px] h-[46px] flex items-center justify-center cursor-pointer ${
                            isArriving ? 'dock-item-arrive' : ''
                          } ${isBouncing ? 'dock-item-bounce' : ''}`}
                        >
                          <span aria-hidden="true" className="tile-hover-sheen" />
                          <span className="relative z-10">
                            <BookmarkIcon
                              iconType={item.iconType}
                              iconValue={item.iconValue}
                              accentColor={item.accentColor}
                              size="sm"
                            />
                          </span>
                        </button>
                      </div>

                      {/* Champagne-Gold Reflection Indicator Dot underneath Dock slot */}
                      <span
                        aria-hidden="true"
                        className={`mt-1.5 rounded-full transition-all duration-200 ${
                          isInActiveGroup
                            ? isDarkWp
                              ? 'w-1.5 h-1 bg-[#DFC695] opacity-90 group-hover/dock:w-3'
                              : 'w-1.5 h-1 bg-[#9E7E46] opacity-85 group-hover/dock:w-3'
                            : isDarkWp
                            ? 'w-1 h-1 bg-[#C8AE7C]/40 group-hover/dock:w-2.5 group-hover/dock:bg-[#DFC695]'
                            : 'w-1 h-1 bg-[#B89A62]/45 group-hover/dock:w-2.5 group-hover/dock:bg-[#8E7347]'
                        }`}
                      />
                    </div>
                  );
                })}
              </div>
            )}

            {/* Vertical Champagne-Bronze Hairline Separator + Quick Add Node Action */}
            <div
              aria-hidden="true"
              className={`relative z-20 w-[1px] h-7 shrink-0 ${
                isDarkWp
                  ? 'bg-gradient-to-b from-transparent via-[#D4BC8A]/40 to-transparent'
                  : 'bg-gradient-to-b from-transparent via-[#B89A62]/45 to-transparent'
              }`}
            />

            <button
              type="button"
              onMouseEnter={onPrefetchShortcutModal}
              onFocus={onPrefetchShortcutModal}
              onClick={onAddNewNode}
              title="新增 Link"
              className={`relative z-20 w-[40px] h-[40px] rounded-[13px] border border-dashed flex items-center justify-center transition-all duration-200 cursor-pointer hover:-translate-y-1 hover:scale-105 shrink-0 ${
                isDarkWp
                  ? 'border-[#C6AC7A]/45 bg-[#221F1A]/75 hover:bg-[#2C2820] hover:border-[#DFC695] text-[#DFC695]'
                  : 'border-[#C8AE7C]/80 bg-[#FCFBF7]/85 hover:bg-white hover:border-[#9E7E46] text-[#8E7347]'
              }`}
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </aside>

        {openEnvItem &&
          (openEnvItem.environments?.length ?? 0) > 0 &&
          !isAnyDragging &&
          envCoords && (
            <EnvHudPopover
              title={openEnvItem.title}
              envs={openEnvItem.environments!}
              coords={envCoords}
              isDarkWp={isDarkWp}
              vividHover={vividHover}
              launchedEnvId={launchedEnvId}
              copiedKey={copiedKey}
              onKeepOpen={envCloseTimer.clear}
              onScheduleClose={scheduleCloseEnvPopover}
              onLaunchEnv={triggerEnvLaunch}
              onCopyUrl={handleCopyEnvUrl}
            />
          )}
      </>
    );
  }
);

BottomDock.displayName = 'BottomDock';
