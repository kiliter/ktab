import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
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
}

export const CalendarWidget: React.FC<Props> = ({ wallpaperTone }) => {
  const isDarkWp = wallpaperTone === 'dark';
  const widgetRef = useRef<HTMLElement>(null);
  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => formatDateKey(today), [today]);

  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!expanded) return;
    const onOutside = (e: MouseEvent) => {
      if (widgetRef.current && !widgetRef.current.contains(e.target as Node)) {
        setExpanded(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [expanded]);
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedKey, setSelectedKey] = useState(todayKey);

  const todayLunar = useMemo(() => getLunarInfo(today), [today]);
  const todayHoliday = useMemo(() => getHolidayForDate(today), [today]);

  // Compute next 3 upcoming domestic/international holidays within 60 days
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

  return (
    <aside ref={widgetRef} className="fixed top-[68px] left-5 z-40 select-none">
      {/* Compact Top-Left Corner Holiday Mini Widget (zero grid collision on all viewports) */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className={`glass-crystal rounded-2xl px-2.5 py-2 text-left transition-all cursor-pointer w-[212px] group ${
          isDarkWp ? 'hover:bg-slate-900/60' : 'hover:bg-white/45'
        }`}
        title="点击展开 / 收起完整节假日月历"
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <CalendarIcon
              className={`w-3.5 h-3.5 shrink-0 ${isDarkWp ? 'text-white/90' : 'text-slate-800'}`}
            />
            <span
              className={`font-display font-bold text-[11.5px] tabular-nums shrink-0 ${
                isDarkWp ? 'text-white' : 'text-slate-900'
              }`}
            >
              {today.getMonth() + 1}月{today.getDate()}日
            </span>
            <span
              className={`text-[10px] truncate ${
                isDarkWp ? 'text-white/75' : 'text-slate-700'
              }`}
            >
              {todayLunar.monthStr}
              {todayLunar.dayStr}
            </span>
            {todayHoliday && (
              <span
                className={`px-1 py-[0.5px] rounded text-[9px] font-bold shrink-0 ${
                  isDarkWp
                    ? 'bg-amber-400/25 text-amber-200'
                    : 'bg-amber-500/18 text-amber-900'
                }`}
              >
                {todayHoliday.name}
              </span>
            )}
          </div>
          {expanded ? (
            <ChevronUp
              className={`w-3.5 h-3.5 shrink-0 ${isDarkWp ? 'text-white/70' : 'text-slate-600'}`}
            />
          ) : (
            <ChevronDown
              className={`w-3.5 h-3.5 shrink-0 ${isDarkWp ? 'text-white/70' : 'text-slate-600'}`}
            />
          )}
        </div>

        {/* Upcoming holidays glanceable micro strip */}
        <div
          className={`mt-1.5 pt-1.5 border-t flex items-center gap-1 overflow-hidden ${
            isDarkWp ? 'border-white/15' : 'border-slate-900/[0.07]'
          }`}
        >
          {upcomingHolidays.slice(0, 2).map((h) => (
            <span
              key={h.name}
              className={`inline-flex items-center gap-1 px-1.5 py-[1px] rounded-md text-[9.5px] font-medium whitespace-nowrap ${
                isDarkWp
                  ? 'bg-white/14 text-white/90'
                  : 'bg-white/35 text-slate-800'
              }`}
            >
              <span>{h.name}</span>
              <span
                className={`font-mono-tech text-[9px] font-semibold ${
                  isDarkWp ? 'text-amber-300' : 'text-amber-800'
                }`}
              >
                {h.daysLeft}天
              </span>
            </span>
          ))}
        </div>
      </button>

      {/* Expanded Compact Monthly Holiday Popover (opens downward cleanly) */}
      {expanded && (
        <div className="mt-2 w-[256px] glass-crystal rounded-2xl p-3 animate-card-enter">
          <div
            className={`flex items-center justify-between gap-1.5 pb-2 border-b ${
              isDarkWp ? 'border-white/15' : 'border-slate-900/[0.07]'
            }`}
          >
            <span
              className={`font-display font-bold text-xs tabular-nums ${
                isDarkWp ? 'text-white' : 'text-slate-900'
              }`}
            >
              {viewYear}年 {viewMonth + 1}月
            </span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={goToday}
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer ${
                  isDarkWp
                    ? 'bg-white/14 hover:bg-white/24 text-white border-white/15'
                    : 'bg-white/45 hover:bg-white/80 text-slate-800 border-slate-900/[0.08]'
                }`}
              >
                今
              </button>
              <button
                type="button"
                onClick={goPrevMonth}
                className={`w-5.5 h-5.5 rounded-md flex items-center justify-center cursor-pointer ${
                  isDarkWp
                    ? 'hover:bg-white/15 text-white/85'
                    : 'hover:bg-white/60 text-slate-700'
                }`}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={goNextMonth}
                className={`w-5.5 h-5.5 rounded-md flex items-center justify-center cursor-pointer ${
                  isDarkWp
                    ? 'hover:bg-white/15 text-white/85'
                    : 'hover:bg-white/60 text-slate-700'
                }`}
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-0.5 mt-1.5 mb-1 text-center">
            {WEEKDAYS.map((w, idx) => (
              <div
                key={w}
                className={`font-mono-tech text-[9.5px] font-semibold ${
                  idx >= 5
                    ? isDarkWp
                      ? 'text-amber-300'
                      : 'text-amber-700'
                    : isDarkWp
                    ? 'text-white/70'
                    : 'text-slate-600'
                }`}
              >
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5">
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
                  className={`relative rounded-lg py-1 px-0.5 flex flex-col items-center justify-center transition-all cursor-pointer ${
                    isSelected
                      ? isDarkWp
                        ? 'bg-white text-slate-950 shadow-sm ring-1 ring-amber-400/60'
                        : 'bg-slate-900 text-white shadow-sm ring-1 ring-amber-400/50'
                      : isToday
                      ? isDarkWp
                        ? 'bg-amber-400/28 text-white ring-1 ring-amber-300/60'
                        : 'bg-amber-500/18 text-slate-950 ring-1 ring-amber-500/45'
                      : cell.inMonth
                      ? isDarkWp
                        ? 'hover:bg-white/14 text-white'
                        : 'hover:bg-white/55 text-slate-900'
                      : isDarkWp
                      ? 'opacity-35 text-white/60'
                      : 'opacity-35 text-slate-600'
                  }`}
                >
                  {cell.holiday?.badge && (
                    <span
                      className={`absolute top-0 right-0 text-[7px] font-bold leading-none px-[2px] py-[0.5px] rounded ${
                        isSelected
                          ? 'bg-amber-400 text-slate-950'
                          : cell.holiday.badge === '休'
                          ? isDarkWp
                            ? 'bg-emerald-400/28 text-emerald-200'
                            : 'bg-emerald-500/20 text-emerald-800'
                          : isDarkWp
                          ? 'bg-amber-400/28 text-amber-200'
                          : 'bg-amber-500/25 text-amber-900'
                      }`}
                    >
                      {cell.holiday.badge}
                    </span>
                  )}
                  <span className="font-display font-bold text-[11px] leading-tight tabular-nums">
                    {cell.date.getDate()}
                  </span>
                  <span
                    className={`text-[7.5px] leading-tight truncate max-w-full ${
                      isSelected
                        ? isDarkWp
                          ? 'text-slate-700'
                          : 'text-white/90'
                        : isFest
                        ? isDarkWp
                          ? 'text-rose-300 font-semibold'
                          : 'text-rose-600 font-semibold'
                        : isTerm
                        ? isDarkWp
                          ? 'text-amber-300 font-semibold'
                          : 'text-amber-700 font-semibold'
                        : isDarkWp
                        ? 'text-white/65'
                        : 'text-slate-600/85'
                    }`}
                  >
                    {subLabel}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            className={`mt-2 pt-2 border-t flex items-center justify-between text-[10.5px] ${
              isDarkWp ? 'border-white/15' : 'border-slate-900/[0.07]'
            }`}
          >
            <span className={`font-semibold ${isDarkWp ? 'text-white/90' : 'text-slate-800'}`}>
              {selectedDate.getMonth() + 1}月{selectedDate.getDate()}日 · 农历
              {selectedLunar.monthStr}
              {selectedLunar.dayStr}
            </span>
            {selectedHoliday && (
              <span
                className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold ${
                  isDarkWp
                    ? 'bg-rose-400/25 text-rose-200'
                    : 'bg-rose-500/12 text-rose-700'
                }`}
              >
                {selectedHoliday.name}
              </span>
            )}
          </div>
        </div>
      )}
    </aside>
  );
};
