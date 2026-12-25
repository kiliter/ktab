import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  formatDateKey,
  getHolidayForDate,
  getLunarInfo,
} from '../data/calendarData';
import type { WallpaperTone } from '../utils/wallpaperTone';

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

interface Props {
  wallpaperTone: WallpaperTone;
  vividHover?: boolean;
  isAnyDragging?: boolean;
}

export const CalendarWidget: React.FC<Props> = React.memo(
  ({ wallpaperTone, vividHover = true, isAnyDragging = false }) => {
  const isDarkWp = wallpaperTone === 'dark';
  const hitZoneRef = useRef<HTMLElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const pointerPosRef = useRef<{ clientX: number; clientY: number }>({
    clientX: 0,
    clientY: 0,
  });
  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => formatDateKey(today), [today]);

  // Default expanded; strictly controlled by the collapse/expand toggle button (never auto-collapses on outside click)
  const [expanded, setExpanded] = useState(true);
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedKey, setSelectedKey] = useState(todayKey);

  const todayLunar = useMemo(() => getLunarInfo(today), [today]);
  const todayHoliday = useMemo(() => getHolidayForDate(today), [today]);

  const upcomingHolidays = useMemo(() => {
    const list: Array<{ name: string; daysLeft: number; badge?: '休' | '班' }> = [];
    for (let offset = 1; offset <= 60 && list.length < 3; offset++) {
      const d = new Date(today);
      d.setDate(today.getDate() + offset);
      const h = getHolidayForDate(d);
      if (h && !list.some((x) => x.name === h.name)) {
        list.push({ name: h.name, daysLeft: offset, badge: h.badge });
      }
    }
    return list;
  }, [today]);

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startOffset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const totalCells = startOffset + daysInMonth <= 35 ? 35 : 42;
    const startDate = new Date(viewYear, viewMonth, 1 - startOffset);

    return Array.from({ length: totalCells }, (_, i) => {
      const d = new Date(startDate);
      d.setDate(startDate.getDate() + i);
      const key = formatDateKey(d);
      return {
        date: d,
        key,
        inMonth: d.getMonth() === viewMonth,
        holiday: getHolidayForDate(d),
        lunar: getLunarInfo(d),
      };
    });
  }, [viewYear, viewMonth]);

  const selectedDate = useMemo(() => {
    const [y, m, d] = selectedKey.split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }, [selectedKey]);
  const selectedLunar = useMemo(() => getLunarInfo(selectedDate), [selectedDate]);
  const selectedHoliday = useMemo(() => getHolidayForDate(selectedDate), [selectedDate]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedKey(todayKey);
  };

  const cancelPendingRaf = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const resetSurfaceTilt = useCallback(() => {
    cancelPendingRaf();
    rectRef.current = null;
    if (surfaceRef.current) {
      delete surfaceRef.current.dataset.tracking;
      surfaceRef.current.style.transform = '';
    }
  }, [cancelPendingRaf]);

  useEffect(() => cancelPendingRaf, [cancelPendingRaf]);

  // 折叠/展开高度变化时失效静止命中框几何缓存，下次 mousemove 惰性重读最新高度
  useEffect(() => {
    rectRef.current = null;
  }, [expanded]);

  useEffect(() => {
    if (isAnyDragging) {
      resetSurfaceTilt();
    }
  }, [isAnyDragging, resetSurfaceTilt]);

  const handleMouseEnter = () => {
    if (isAnyDragging) return;
    rectRef.current = hitZoneRef.current?.getBoundingClientRect() ?? null;
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (isAnyDragging) return;
    if (!rectRef.current) {
      rectRef.current = hitZoneRef.current?.getBoundingClientRect() ?? null;
    }
    pointerPosRef.current.clientX = e.clientX;
    pointerPosRef.current.clientY = e.clientY;

    if (rafIdRef.current !== null) return;
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      const el = surfaceRef.current;
      const rect = rectRef.current;
      if (!el || !rect) return;

      if (el.dataset.tracking !== 'true') {
        el.dataset.tracking = 'true';
      }

      const x = Math.max(0, Math.min(rect.width, pointerPosRef.current.clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, pointerPosRef.current.clientY - rect.top));
      el.style.setProperty('--mx', `${x}px`);
      el.style.setProperty('--my', `${y}px`);

      const px = rect.width > 0 ? x / rect.width : 0.5;
      const py = rect.height > 0 ? y / rect.height : 0.5;
      const tiltMax = vividHover ? 5.5 : 3.2;
      const liftY = vividHover ? -3.5 : -2;
      const scaleVal = vividHover ? 1.018 : 1.01;
      const rotY = (px - 0.5) * tiltMax * 2;
      const rotX = (0.5 - py) * tiltMax * 2;
      el.style.transform = `perspective(780px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) translateY(${liftY}px) scale(${scaleVal})`;
    });
  };

  const handleMouseLeave = () => {
    resetSurfaceTilt();
  };

  return (
    <aside
      ref={hitZoneRef}
      onMouseEnter={handleMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="calendar-hit-zone fixed top-[60px] left-5 z-40 select-none"
    >
      <div
        ref={surfaceRef}
        className="calendar-surface glass-crystal rounded-2xl w-[224px] px-2.5 py-1.5"
      >
        <div aria-hidden="true" className="hud-corners" />
        <div aria-hidden="true" className="tile-hover-sheen" />

        {/* Always-visible header toggle bar (clicking toggles expand/collapse; clicking blank canvas does NOT collapse) */}
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="relative z-10 w-full flex items-center justify-between gap-1.5 text-left cursor-pointer group"
          title={expanded ? '折叠月历' : '展开月历'}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <CalendarIcon
              className={`w-3.5 h-3.5 shrink-0 ${isDarkWp ? 'text-[#D4BA88]' : 'text-[#9A7E4E]'}`}
            />
            <span
              className={`font-display font-bold text-[11.5px] tabular-nums shrink-0 ${
                isDarkWp ? 'text-[#FAF7F0]' : 'text-[#221F1C]'
              }`}
            >
              {today.getMonth() + 1}月{today.getDate()}日
            </span>
            <span
              className={`text-[10px] truncate ${
                isDarkWp ? 'text-[#BFB29B]' : 'text-[#8C7A5E]'
              }`}
            >
              {todayLunar.monthStr}
              {todayLunar.dayStr}
            </span>
            {todayHoliday && (
              <span
                className={`px-1.5 py-[0.5px] rounded-full border text-[8.5px] font-semibold shrink-0 ${
                  isDarkWp
                    ? 'bg-[#26231D] border-[#C8AE7C]/40 text-[#E5D3AD]'
                    : 'bg-[#FCFBF7] border-[#DDD0B6] text-[#8E7347]'
                }`}
              >
                {todayHoliday.name}
              </span>
            )}
          </div>
          <span
            className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isDarkWp
                ? 'text-[#C8AE7C] group-hover:bg-white/10'
                : 'text-[#9A7E4E] group-hover:bg-[#EFE4CE]/60'
            } ${expanded ? 'rotate-180' : 'rotate-0'}`}
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </span>
        </button>

        {/* Collapsed micro upcoming-holiday strip (smooth animated accordion) */}
        <div
          aria-hidden={expanded}
          className={`relative z-10 grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            !expanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'
          }`}
        >
          <div className="overflow-hidden">
            <div className="gold-hairline-divider my-1.5" />
            <div className="flex items-center gap-1.5 overflow-hidden">
              {upcomingHolidays.slice(0, 2).map((h) => (
                <span
                  key={h.name}
                  className={`inline-flex items-center gap-1 px-2 py-[1px] rounded-full border text-[9.5px] font-medium whitespace-nowrap ${
                    isDarkWp
                      ? 'bg-[#24211B]/80 border-[#C8AE7C]/30 text-[#E3D5B9]'
                      : 'bg-[#FCFBF7]/85 border-[#E0D4BD] text-[#5C4E3A]'
                  }`}
                >
                  <span>{h.name}</span>
                  <span
                    className={`font-mono-tech text-[9px] font-semibold ${
                      isDarkWp ? 'text-[#D8C090]' : 'text-[#8E7347]'
                    }`}
                  >
                    {h.daysLeft}天
                  </span>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Default-Expanded Sleek Monthly Calendar View (smooth animated accordion) */}
        <div
          aria-hidden={!expanded}
          className={`relative z-10 grid transition-[grid-template-rows,opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            expanded
              ? 'grid-rows-[1fr] opacity-100 translate-y-0'
              : 'grid-rows-[0fr] opacity-0 -translate-y-1.5 pointer-events-none'
          }`}
        >
          <div className="overflow-hidden">
            <div className="mt-1">
            <div className="gold-hairline-divider mb-1" />

            <div className="flex items-center justify-between gap-1 mb-0.5">
              <span
                className={`font-display font-bold text-[11px] tabular-nums ${
                  isDarkWp ? 'text-[#FAF7F0]' : 'text-[#221F1C]'
                }`}
              >
                {viewYear}年 {viewMonth + 1}月
              </span>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={goToday}
                  className={`px-1.5 py-[1px] rounded-full text-[9.5px] font-semibold border cursor-pointer ${
                    isDarkWp
                      ? 'bg-[#24211B] hover:bg-[#2F2A21] text-[#E5D3AD] border-[#C8AE7C]/35'
                      : 'bg-[#FCFBF7] hover:bg-[#F5ECDB] text-[#8E7347] border-[#DDD0B6]'
                  }`}
                >
                  今
                </button>
                <button
                  type="button"
                  onClick={goPrevMonth}
                  aria-label="上个月"
                  className={`w-5 h-5 rounded-md flex items-center justify-center cursor-pointer ${
                    isDarkWp
                      ? 'hover:bg-white/10 text-[#DFCFAF]'
                      : 'hover:bg-[#EFE4CE]/65 text-[#6B5A40]'
                  }`}
                >
                  <ChevronLeft className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={goNextMonth}
                  aria-label="下个月"
                  className={`w-5 h-5 rounded-md flex items-center justify-center cursor-pointer ${
                    isDarkWp
                      ? 'hover:bg-white/10 text-[#DFCFAF]'
                      : 'hover:bg-[#EFE4CE]/65 text-[#6B5A40]'
                  }`}
                >
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-0.5 mb-0.5 text-center">
              {WEEKDAYS.map((w, idx) => (
                <div
                  key={w}
                  className={`font-mono-tech text-[9px] font-semibold ${
                    idx >= 5
                      ? isDarkWp
                        ? 'text-[#D8C090]'
                        : 'text-[#9A7B48]'
                      : isDarkWp
                      ? 'text-[#A89C87]'
                      : 'text-[#8C7A5E]'
                  }`}
                >
                  {w}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-y-0 gap-x-0.5">
              {cells.map((cell) => {
                const isToday = cell.key === todayKey;
                const isSelected = cell.key === selectedKey;
                const subLabel = cell.holiday ? cell.holiday.name : cell.lunar.shortLabel;
                const isFest =
                  cell.holiday?.kind === 'cn-statutory' ||
                  cell.holiday?.kind === 'cn-trad' ||
                  cell.holiday?.kind === 'intl';
                const isTerm = cell.holiday?.kind === 'solar-term';

                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => setSelectedKey(cell.key)}
                    className={`relative rounded-md py-[1.5px] px-0.5 flex flex-col items-center justify-center transition-colors cursor-pointer ${
                      isSelected
                        ? isDarkWp
                          ? 'bg-[#2C271E] text-[#FFF8EA] ring-1 ring-[#D4BA88]'
                          : 'bg-[#FAF3E3] text-[#221F1C] ring-1 ring-[#B89A62]'
                        : isToday
                        ? isDarkWp
                          ? 'bg-[#C8AE7C]/22 text-[#FAF7F0] ring-1 ring-[#C8AE7C]/55'
                          : 'bg-[#F3E8D3]/85 text-[#221F1C] ring-1 ring-[#C8AE7C]/65'
                        : cell.inMonth
                        ? isDarkWp
                          ? 'hover:bg-white/10 text-[#FAF7F0]'
                          : 'hover:bg-white/70 text-[#221F1C]'
                        : isDarkWp
                        ? 'opacity-30 text-[#BFB29B]'
                        : 'opacity-35 text-[#8C7A5E]'
                    }`}
                  >
                    {cell.holiday?.badge && (
                      <span
                        className={`absolute -top-0.5 -right-0.5 text-[6.5px] font-bold leading-none px-[2px] py-[0.5px] rounded ${
                          cell.holiday.badge === '休'
                            ? isDarkWp
                              ? 'bg-emerald-500/35 text-emerald-200'
                              : 'bg-emerald-500/18 text-emerald-800'
                            : isDarkWp
                            ? 'bg-amber-500/35 text-amber-200'
                            : 'bg-amber-500/22 text-amber-900'
                        }`}
                      >
                        {cell.holiday.badge}
                      </span>
                    )}
                    <span className="font-display font-bold text-[10px] leading-tight tabular-nums">
                      {cell.date.getDate()}
                    </span>
                    <span
                      className={`text-[7px] leading-tight truncate max-w-full ${
                        isFest
                          ? isDarkWp
                            ? 'text-rose-300 font-semibold'
                            : 'text-rose-600 font-semibold'
                          : isTerm
                          ? isDarkWp
                            ? 'text-[#DFC695] font-semibold'
                            : 'text-[#8E7347] font-semibold'
                          : isDarkWp
                          ? 'text-[#ABA08C]'
                          : 'text-[#8C7A5E]'
                      }`}
                    >
                      {subLabel}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="gold-hairline-divider my-1" />
            <div className="flex items-center justify-between gap-1 text-[9.5px]">
              <span
                className={`font-medium truncate ${
                  isDarkWp ? 'text-[#DFCFAF]' : 'text-[#5C4E3A]'
                }`}
              >
                {selectedDate.getMonth() + 1}/{selectedDate.getDate()} 农历
                {selectedLunar.monthStr}
                {selectedLunar.dayStr}
              </span>
              {selectedHoliday ? (
                <span
                  className={`px-1.5 py-[0.5px] rounded-full border text-[8.5px] font-semibold shrink-0 ${
                    isDarkWp
                      ? 'bg-[#26231D] border-[#C8AE7C]/35 text-[#E5D3AD]'
                      : 'bg-[#FCFBF7] border-[#DDD0B6] text-[#8E7347]'
                  }`}
                >
                  {selectedHoliday.name}
                </span>
              ) : upcomingHolidays[0] ? (
                <span
                  className={`px-1.5 py-[0.5px] rounded-full border text-[8.5px] font-medium shrink-0 ${
                    isDarkWp
                      ? 'bg-[#26231D] border-[#C8AE7C]/30 text-[#D8C090]'
                      : 'bg-[#FCFBF7] border-[#E0D4BD] text-[#8E7347]'
                  }`}
                >
                  {upcomingHolidays[0].name} {upcomingHolidays[0].daysLeft}天
                </span>
              ) : null}
            </div>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
  }
);

CalendarWidget.displayName = 'CalendarWidget';
