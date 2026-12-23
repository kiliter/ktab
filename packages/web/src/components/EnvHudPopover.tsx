import React, { useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, Check, Copy } from 'lucide-react';
import { formatShortHost } from '@ktab/shared';
import { ENV_TONE_STYLES } from '../data/seedData';
import type { ProjectEnvItem } from '../types';

export interface PopoverCoords {
  left: number;
  top?: number;
  bottom?: number;
  width: number;
  tetherOffsetX: number;
  placement: 'bottom' | 'top';
  maxListHeight: number;
}

interface Props {
  title: string;
  envs: ProjectEnvItem[];
  coords: PopoverCoords;
  isDarkWp: boolean;
  launchedEnvId: string | null;
  copiedKey: string | null;
  onKeepOpen: () => void;
  onScheduleClose: () => void;
  onLaunchEnv: (env: ProjectEnvItem) => void;
  onCopyUrl: (e: React.MouseEvent, url: string, key: string) => void;
}

/**
 * 120FPS Portaled 18K Gold-Foil Multi-Env Launcher:
 * - Outer fixed container stays 100% stationary (zero border jitter, safe bottom upward-flip)
 * - Inner `.env-hud-surface` tracks pointer via rAF for subtle 3D tilt (±4.5deg) & 24K foil sheen (0 setState)
 * - Pure CSS Tailwind `group/row` obsidian-gold hover (0 React hover state, 0 SVG remounts)
 */
export const EnvHudPopover: React.FC<Props> = React.memo(
  ({
    title,
    envs,
    coords,
    isDarkWp,
    launchedEnvId,
    copiedKey,
    onKeepOpen,
    onScheduleClose,
    onLaunchEnv,
    onCopyUrl,
  }) => {
    const surfaceRef = useRef<HTMLDivElement>(null);
    const rectRef = useRef<DOMRect | null>(null);
    const rafIdRef = useRef<number | null>(null);
    const pointerPosRef = useRef<{ clientX: number; clientY: number }>({
      clientX: 0,
      clientY: 0,
    });

    const cancelPendingRaf = useCallback(() => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    }, []);

    useEffect(() => {
      return () => {
        cancelPendingRaf();
      };
    }, [cancelPendingRaf]);

    const handleSurfaceEnter = () => {
      rectRef.current = surfaceRef.current?.getBoundingClientRect() ?? null;
    };

    const handleSurfaceMove = (e: React.MouseEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (!rectRef.current) {
        rectRef.current = surfaceRef.current?.getBoundingClientRect() ?? null;
      }
      pointerPosRef.current.clientX = e.clientX;
      pointerPosRef.current.clientY = e.clientY;

      if (rafIdRef.current !== null) return;
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null;
        const el = surfaceRef.current;
        const rect = rectRef.current;
        if (!el || !rect) return;

        const x = Math.max(0, Math.min(rect.width, pointerPosRef.current.clientX - rect.left));
        const y = Math.max(0, Math.min(rect.height, pointerPosRef.current.clientY - rect.top));
        el.style.setProperty('--mx', `${x}px`);
        el.style.setProperty('--my', `${y}px`);
      });
    };

    const handleSurfaceLeave = () => {
      cancelPendingRaf();
      rectRef.current = null;
    };

    return createPortal(
      <div
        onMouseEnter={onKeepOpen}
        onMouseMove={(e) => e.stopPropagation()}
        onMouseLeave={() => {
          handleSurfaceLeave();
          onScheduleClose();
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        style={
          {
            left: coords.left,
            top: coords.top,
            bottom: coords.bottom,
            width: coords.width,
            '--dock-origin-y': coords.placement === 'top' ? '8px' : '-8px',
          } as React.CSSProperties
        }
        data-dark-wp={isDarkWp ? 'true' : 'false'}
        className="env-hud-dock fixed z-[105] select-none"
      >
        {/* Invisible hover bridge between card & HUD dock */}
        <div
          className={`absolute left-0 right-0 h-5 ${
            coords.placement === 'top' ? '-bottom-5' : '-top-5'
          }`}
        />

        {/* Champagne-Bronze Precision Needle Tether connecting Card <-> Launch Dock */}
        <div
          aria-hidden="true"
          style={{
            left: coords.tetherOffsetX,
            transformOrigin: coords.placement === 'top' ? 'top' : 'bottom',
          }}
          className={`env-tether-beam pointer-events-none absolute -translate-x-1/2 flex items-center ${
            coords.placement === 'top'
              ? 'flex-col-reverse -bottom-[14px]'
              : 'flex-col -top-[14px]'
          }`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[#BFA576] shadow-[0_0_6px_rgba(184,154,98,0.65)]" />
          <span
            className={`w-[1px] h-[11px] ${
              coords.placement === 'top'
                ? 'bg-gradient-to-t from-[#BFA576] to-[#BFA576]/20'
                : 'bg-gradient-to-b from-[#BFA576] to-[#BFA576]/20'
            }`}
          />
        </div>

        {/* Inner Tiltable Snow-Ivory Stationery & Champagne-Gold Surface */}
        <div
          ref={surfaceRef}
          onMouseEnter={handleSurfaceEnter}
          onMouseMove={handleSurfaceMove}
          onMouseLeave={handleSurfaceLeave}
          className="env-hud-surface rounded-2xl p-2.5 overflow-hidden"
        >
          {/* Four-Corner Architectural Straight 1px Gold L-Brackets (┌ ┐ └ ┘) */}
          <div aria-hidden="true" className="hud-corners" />

          {/* Compact Antique Champagne-Bronze Telemetry Header */}
          <div className="relative z-10 px-2 pb-1.5 mb-2">
            <div className="flex items-center justify-between gap-2 pb-1.5">
              <span
                className={`font-mono-tech text-[10px] font-semibold tracking-wider uppercase truncate ${
                  isDarkWp ? 'text-[#DFCFAF]' : 'text-[#8C7247]'
                }`}
              >
                {title} · {envs.length} ENV
              </span>
              <span
                className={`font-mono-tech text-[9.5px] font-medium shrink-0 ${
                  isDarkWp ? 'text-[#CBB07E]' : 'text-[#9E8250]'
                }`}
              >
                按 1-{envs.length} 直达
              </span>
            </div>
            <div className="gold-hairline-divider" />
          </div>

          {/* 120FPS Pure-CSS Tailwind group/row Stationery Gold List */}
          <div
            style={{ maxHeight: coords.maxListHeight }}
            className="relative z-10 space-y-1.5 overflow-y-auto ktab-scroll pr-0.5"
          >
            {envs.map((env, idx) => {
              const tone = ENV_TONE_STYLES[env.tone];
              const justLaunched = launchedEnvId === env.id;

              return (
                <div
                  key={env.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    onLaunchEnv(env);
                  }}
                  className={`group/row relative flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border cursor-pointer transition-[transform,background-color,color,border-color] duration-100 ${
                    justLaunched
                      ? '!bg-emerald-600 !border-emerald-500 !text-white'
                      : isDarkWp
                      ? 'bg-[#1F1D1A]/75 border-[#C6AC7A]/26 text-[#FAF7F0] hover:bg-[#2A2620]/95 hover:border-[#D4BA88]/75 hover:text-white hover:translate-x-[2px]'
                      : 'bg-white/74 border-[#E0D4BD]/85 text-[#221F1C] hover:bg-[#FAF5E8]/95 hover:border-[#BD9E63] hover:text-[#1A1714] hover:translate-x-[2px]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute left-0 top-2 bottom-2 w-[2px] rounded-r-full transition-opacity duration-100 ${
                      justLaunched ? 'opacity-0' : 'opacity-0 group-hover/row:opacity-100'
                    }`}
                    style={{
                      backgroundColor: '#B89A62',
                    }}
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          backgroundColor: justLaunched ? '#FFFFFF' : tone.dot,
                        }}
                      />
                      <span className="font-display font-bold text-[12px] leading-tight truncate">
                        {env.label}
                      </span>
                      {env.note && (
                        <span
                          className={`text-[9px] font-medium px-2 py-[0.5px] rounded-full border shrink-0 transition-colors duration-100 ${
                            justLaunched
                              ? 'bg-white/20 border-white/30 text-white'
                              : isDarkWp
                              ? 'bg-[#26231D] border-[#C8AE7C]/35 text-[#D8C194] group-hover/row:border-[#DFC695]/65'
                              : 'bg-[#FCFBF7] border-[#DDD0B6] text-[#8E7347] group-hover/row:bg-white group-hover/row:border-[#C2A46D]'
                          }`}
                        >
                          {env.note}
                        </span>
                      )}
                    </div>
                    <div
                      className={`font-mono-tech text-[9.5px] truncate mt-0.5 pl-3.5 transition-colors duration-100 ${
                        justLaunched
                          ? 'text-emerald-100'
                          : isDarkWp
                          ? 'text-[#ABA08C] group-hover/row:text-[#D5C7AC]'
                          : 'text-[#8C7B63] group-hover/row:text-[#6B5A40]'
                      }`}
                    >
                      {formatShortHost(env.url)}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => onCopyUrl(e, env.url, env.id)}
                      title="复制地址"
                      className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors duration-100 cursor-pointer ${
                        justLaunched
                          ? 'text-white hover:bg-white/15'
                          : isDarkWp
                          ? 'text-[#ABA08C] hover:bg-[#C8AE7C]/15 group-hover/row:text-[#DFC695] group-hover/row:hover:bg-white/10'
                          : 'text-[#A08E70] hover:bg-[#F3EBD9] group-hover/row:text-[#8E7347] group-hover/row:hover:bg-[#EFE4CE]'
                      }`}
                    >
                      {copiedKey === env.id ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>

                    <span className="relative w-5 h-5 flex items-center justify-center">
                      {justLaunched ? (
                        <Check className="w-3.5 h-3.5 text-white" />
                      ) : (
                        <>
                          <kbd
                            className={`font-mono-tech text-[9px] font-semibold px-1.5 py-[0.5px] rounded-full border opacity-100 group-hover/row:opacity-0 transition-opacity duration-100 ${
                              isDarkWp
                                ? 'bg-[#26231D] border-[#C8AE7C]/30 text-[#D8C194]'
                                : 'bg-[#FCFBF7] border-[#E2D6BF] text-[#967A4C]'
                            }`}
                          >
                            {idx + 1}
                          </kbd>
                          <ArrowUpRight
                            className={`w-3.5 h-3.5 absolute inset-0 m-auto pointer-events-none opacity-0 -translate-x-0.5 translate-y-0.5 group-hover/row:opacity-100 group-hover/row:translate-x-0 group-hover/row:translate-y-0 transition-[opacity,transform] duration-100 ${
                              isDarkWp ? 'text-[#DFC695]' : 'text-[#8E7347]'
                            }`}
                          />
                        </>
                      )}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>,
      document.body
    );
  }
);

EnvHudPopover.displayName = 'EnvHudPopover';
