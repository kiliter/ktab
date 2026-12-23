import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Info,
  Laptop,
  Plus,
  RefreshCw,
} from 'lucide-react';
import {
  formatDateKey,
  getHolidayForDate,
  getLunarInfo,
  type MacCalendarEvent,
} from '../data/calendarData';

interface Props {
  events: MacCalendarEvent[];
  onAddEvent: (ev: MacCalendarEvent) => void;
  onSyncMacCalendar: () => void;
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

export const CalendarWidget: React.FC<Props> = ({
  events,
  onAddEvent,
  onSyncMacCalendar,
}) => {
  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => formatDateKey(today), [today]);

  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth()); // 0..11
  const [selectedKey, setSelectedKey] = useState(todayKey);
  const [syncingCal, setSyncingCal] = useState(false);
  const [showMacGuide, setShowMacGuide] = useState(false);
  const [addingEvent, setAddingEvent] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newTime, setNewTime] = useState('14:00');

  const eventsByDate = useMemo(() => {
    const map = new Map<string, MacCalendarEvent[]>();
    for (const ev of events) {
      const list = map.get(ev.dateKey) ?? [];
      list.push(ev);
      map.set(ev.dateKey, list);
    }
    return map;
  }, [events]);

  // Build 35 or 42 day calendar grid starting Monday
  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startOffset = (first.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const totalCells = startOffset + daysInMonth <= 35 ? 35 : 42;
    const startDate = new Date(viewYear, viewMonth, 1 - startOffset);

    return Array.from({ length: totalCells }, (_, i) => {
      const d = new Date(startDate);
      d.setDate(startDate.getDate() + i);
      const key = formatDateKey(d);
      const inMonth = d.getMonth() === viewMonth;
      const holiday = getHolidayForDate(d);
      const lunar = getLunarInfo(d);
      const dayEvents = eventsByDate.get(key) ?? [];
      return { date: d, key, inMonth, holiday, lunar, dayEvents };
    });
  }, [viewYear, viewMonth, eventsByDate]);

  const selectedDate = useMemo(() => {
    const [y, m, d] = selectedKey.split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }, [selectedKey]);

  const selectedLunar = useMemo(() => getLunarInfo(selectedDate), [selectedDate]);
  const selectedHoliday = useMemo(() => getHolidayForDate(selectedDate), [selectedDate]);
  const selectedEvents = eventsByDate.get(selectedKey) ?? [];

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

  const handleTriggerMacSync = () => {
    setSyncingCal(true);
    onSyncMacCalendar();
    setTimeout(() => setSyncingCal(false), 680);
  };

  const handleCreateEvent = (e: React.FormEvent) => {
    e.preventDefault();
    const t = newTitle.trim();
    if (!t) return;
    onAddEvent({
      id: `ev-${Date.now()}`,
      dateKey: selectedKey,
      time: newTime || '全天',
      title: t,
      calendarName: '个人',
      color: '#0EA5E9',
      source: 'macOS iCloud',
    });
    setNewTitle('');
    setAddingEvent(false);
  };

  return (
    <aside className="glass-crystal rounded-[22px] p-3.5 w-full flex flex-col justify-between select-none relative">
      <div>
        {/* Top Bar: Month Nav + macOS Sync Status */}
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-900/[0.06]">
          <div className="flex items-center gap-1.5">
            <CalendarIcon className="w-3.5 h-3.5 text-sky-600" />
            <span className="font-display font-bold text-[13.5px] text-slate-900 tabular-nums">
              {viewYear}年 {viewMonth + 1}月
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={goToday}
              className="px-2 py-0.5 rounded-lg bg-white/80 hover:bg-white text-[10.5px] font-semibold text-sky-700 border border-white/90 cursor-pointer"
            >
              今
            </button>
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="上个月"
              className="w-6 h-6 rounded-lg hover:bg-white/80 flex items-center justify-center text-slate-600 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label="下个月"
              className="w-6 h-6 rounded-lg hover:bg-white/80 flex items-center justify-center text-slate-600 cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 gap-0.5 mt-2 mb-1 text-center">
          {WEEKDAYS.map((w, idx) => (
            <div
              key={w}
              className={`font-mono-tech text-[10px] font-semibold ${
                idx >= 5 ? 'text-sky-600/80' : 'text-slate-400'
              }`}
            >
              {w}
            </div>
          ))}
        </div>

        {/* Monthly Grid */}
        <div className="grid grid-cols-7 gap-0.5">
          {cells.map((cell) => {
            const isToday = cell.key === todayKey;
            const isSelected = cell.key === selectedKey;
            const subLabel = cell.holiday ? cell.holiday.name : cell.lunar.shortLabel;
            const isHolidayAccent =
              cell.holiday?.kind === 'cn-statutory' ||
              cell.holiday?.kind === 'cn-trad' ||
              cell.holiday?.kind === 'intl';
            const isSolarTerm = cell.holiday?.kind === 'solar-term';

            return (
              <button
                key={cell.key}
                type="button"
                onClick={() => setSelectedKey(cell.key)}
                className={`relative rounded-xl py-1 px-0.5 flex flex-col items-center justify-center transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-gradient-to-b from-sky-500 to-indigo-600 text-white shadow-md shadow-sky-500/25 scale-[1.03]'
                    : isToday
                    ? 'bg-sky-500/14 text-sky-900 ring-1 ring-sky-400/50'
                    : cell.inMonth
                    ? 'hover:bg-white/80 text-slate-800'
                    : 'opacity-35 hover:opacity-65 text-slate-500'
                }`}
              >
                {/* Statutory 休 / 班 micro-badge */}
                {cell.holiday?.badge && (
                  <span
                    className={`absolute top-0.5 right-0.5 text-[7.5px] font-bold leading-none px-[2.5px] py-[1px] rounded ${
                      isSelected
                        ? 'bg-white/25 text-white'
                        : cell.holiday.badge === '休'
                        ? 'bg-emerald-500/18 text-emerald-700'
                        : 'bg-amber-500/20 text-amber-800'
                    }`}
                  >
                    {cell.holiday.badge}
                  </span>
                )}

                <span className="font-display font-bold text-[12px] leading-tight tabular-nums">
                  {cell.date.getDate()}
                </span>
                <span
                  className={`text-[8.5px] leading-tight truncate max-w-full px-0.5 ${
                    isSelected
                      ? 'text-white/90'
                      : isHolidayAccent
                      ? 'text-rose-500 font-semibold'
                      : isSolarTerm
                      ? 'text-sky-600 font-semibold'
                      : 'text-slate-400'
                  }`}
                >
                  {subLabel}
                </span>

                {/* macOS Event Dots */}
                <div className="h-[4px] flex items-center justify-center gap-0.5 mt-0.5">
                  {cell.dayEvents.slice(0, 3).map((ev) => (
                    <span
                      key={ev.id}
                      className="w-1 h-1 rounded-full"
                      style={{
                        backgroundColor: isSelected ? '#FFFFFF' : ev.color,
                      }}
                    />
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Day Holiday & macOS Calendar Agenda */}
      <div className="mt-3 pt-2.5 border-t border-slate-900/[0.06] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[11.5px] font-bold text-slate-900">
              {selectedDate.getMonth() + 1}月{selectedDate.getDate()}日
            </span>
            <span className="text-[10.5px] text-slate-500">
              农历{selectedLunar.monthStr}{selectedLunar.dayStr}
            </span>
            {selectedHoliday && (
              <span
                className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-semibold ${
                  selectedHoliday.kind === 'intl'
                    ? 'bg-fuchsia-500/12 text-fuchsia-700'
                    : selectedHoliday.kind === 'solar-term'
                    ? 'bg-sky-500/12 text-sky-700'
                    : 'bg-rose-500/12 text-rose-600'
                }`}
              >
                {selectedHoliday.name}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setAddingEvent((v) => !v)}
            title="添加演示日程"
            className="w-5 h-5 rounded-md bg-white/80 hover:bg-white text-slate-500 hover:text-sky-600 flex items-center justify-center cursor-pointer"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>

        {addingEvent && (
          <form onSubmit={handleCreateEvent} className="flex gap-1.5">
            <input
              value={newTime}
              onChange={(e) => setNewTime(e.target.value)}
              className="w-14 px-1.5 py-1 rounded-lg bg-white border border-slate-200 font-mono-tech text-[10.5px] outline-none"
            />
            <input
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="新增日程标题..."
              className="flex-1 px-2 py-1 rounded-lg bg-white border border-slate-200 text-[11px] outline-none focus:border-sky-400"
            />
            <button
              type="submit"
              className="px-2 py-1 rounded-lg bg-slate-900 text-white text-[10.5px] font-semibold cursor-pointer"
            >
              加
            </button>
          </form>
        )}

        {/* Agenda list */}
        <div className="space-y-1 max-h-[104px] overflow-y-auto pr-0.5">
          {selectedEvents.length > 0 ? (
            selectedEvents.map((ev) => (
              <div
                key={ev.id}
                className="flex items-center gap-2 px-2 py-1.5 rounded-xl bg-white/75 border border-white/90"
              >
                <span
                  className="w-1.5 h-5 rounded-full shrink-0"
                  style={{ backgroundColor: ev.color }}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-semibold text-slate-800 truncate">
                    {ev.title}
                  </div>
                  <div className="flex items-center gap-1.5 font-mono-tech text-[9.5px] text-slate-400">
                    <span>{ev.time}</span>
                    <span>·</span>
                    <span>{ev.source}</span>
                  </div>
                </div>
              </div>
            ))
          ) : (
            <div className="text-[11px] text-slate-400 py-2 text-center bg-white/45 rounded-xl">
              当日暂无 macOS 日历日程
            </div>
          )}
        </div>

        {/* iCloud CalDAV / .ics Calendar Sync Footer Strip (Plan A) */}
        <div className="pt-1 flex items-center justify-between text-[10px]">
          <button
            type="button"
            onClick={() => setShowMacGuide((v) => !v)}
            className="inline-flex items-center gap-1 text-slate-500 hover:text-sky-700 font-medium cursor-pointer"
          >
            <Laptop className="w-3 h-3 text-sky-600" />
            <span>iCloud 日历 · CalDAV/ICS</span>
            <Info className="w-2.5 h-2.5 opacity-70" />
          </button>
          <button
            type="button"
            onClick={handleTriggerMacSync}
            className="inline-flex items-center gap-1 font-mono-tech text-sky-600 hover:text-sky-700 font-semibold cursor-pointer"
          >
            <RefreshCw className={`w-2.5 h-2.5 ${syncingCal ? 'animate-spin' : ''}`} />
            {syncingCal ? '同步中' : '刷新'}
          </button>
        </div>

        {showMacGuide && (
          <div className="p-2.5 rounded-xl bg-sky-50/95 border border-sky-200/80 text-[10.5px] text-sky-900/90 leading-relaxed animate-card-enter">
            <strong>已定方案 A（云端定时拉取）：</strong>
            PocketBase 后台每 10 分钟定时同步你的 Mac iCloud CalDAV / 只读 .ics 订阅链接并缓存，所有电脑与手机都能实时看到 Mac 日历日程。可在「设置 → 常规与交互」配置订阅地址。
          </div>
        )}
      </div>
    </aside>
  );
};
