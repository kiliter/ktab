export interface CalendarHoliday {
  name: string;
  kind: 'cn-statutory' | 'cn-trad' | 'solar-term' | 'intl';
  /** 休 = 法定节假日, 班 = 调休上班 */
  badge?: '休' | '班';
}

export interface MacCalendarEvent {
  id: string;
  dateKey: string; // YYYY-MM-DD
  time: string;
  title: string;
  calendarName: string;
  color: string;
  source: 'macOS iCloud' | 'macOS 工作日历' | 'macOS 提醒';
}

const LUNAR_DAYS = [
  '',
  '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十',
];

const LUNAR_MONTHS: Record<string, string> = {
  '1': '正月', '2': '二月', '3': '三月', '4': '四月', '5': '五月', '6': '六月',
  '7': '七月', '8': '八月', '9': '九月', '10': '十月', '11': '冬月', '12': '腊月',
};

const lunarFormatter = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
  month: 'numeric',
  day: 'numeric',
});

export function formatDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getLunarInfo(date: Date): { monthStr: string; dayStr: string; shortLabel: string; monthNum: number; dayNum: number } {
  try {
    const parts = lunarFormatter.formatToParts(date);
    const rawMonth = parts.find((p) => p.type === 'month')?.value || '1';
    const rawDay = parts.find((p) => p.type === 'day')?.value || '1';
    const dayNum = parseInt(rawDay.replace(/\D/g, ''), 10) || 1;
    const isLeap = rawMonth.includes('闰') || rawMonth.includes('bis');
    const monthDigits = rawMonth.replace(/\D/g, '');
    const monthNum = parseInt(monthDigits, 10) || 1;
    const monthName =
      LUNAR_MONTHS[String(monthNum)] ||
      (rawMonth.includes('月') ? rawMonth : `${monthNum}月`);
    const monthStr = isLeap && !monthName.startsWith('闰') ? `闰${monthName}` : monthName;
    const dayStr = LUNAR_DAYS[dayNum] || `${dayNum}日`;
    return {
      monthStr,
      dayStr,
      shortLabel: dayNum === 1 ? monthStr : dayStr,
      monthNum,
      dayNum,
    };
  } catch {
    return { monthStr: '', dayStr: '', shortLabel: '', monthNum: 1, dayNum: 1 };
  }
}

/** 公历固定国内外节日 (MM-DD) */
const SOLAR_FESTIVALS: Record<string, CalendarHoliday> = {
  '01-01': { name: '元旦', kind: 'cn-statutory', badge: '休' },
  '02-14': { name: '情人节', kind: 'intl' },
  '03-08': { name: '妇女节', kind: 'intl' },
  '04-01': { name: '愚人节', kind: 'intl' },
  '04-05': { name: '清明', kind: 'cn-statutory', badge: '休' },
  '05-01': { name: '劳动节', kind: 'cn-statutory', badge: '休' },
  '05-04': { name: '青年节', kind: 'cn-trad' },
  '06-01': { name: '儿童节', kind: 'intl' },
  '09-10': { name: '教师节', kind: 'cn-trad' },
  '10-01': { name: '国庆节', kind: 'cn-statutory', badge: '休' },
  '10-02': { name: '国庆', kind: 'cn-statutory', badge: '休' },
  '10-03': { name: '国庆', kind: 'cn-statutory', badge: '休' },
  '10-24': { name: '程序员节', kind: 'intl' },
  '10-31': { name: '万圣夜', kind: 'intl' },
  '11-11': { name: '双十一', kind: 'cn-trad' },
  '12-22': { name: '冬至', kind: 'solar-term' },
  '12-24': { name: '平安夜', kind: 'intl' },
  '12-25': { name: '圣诞节', kind: 'intl' },
  '12-31': { name: '跨年夜', kind: 'intl' },
};

/** 2026~2027 精选法定节假日与调休示例表 (YYYY-MM-DD) */
const SPECIFIC_YEAR_OVERRIDES: Record<string, CalendarHoliday> = {
  '2026-01-01': { name: '元旦', kind: 'cn-statutory', badge: '休' },
  '2026-02-16': { name: '除夕', kind: 'cn-statutory', badge: '休' },
  '2026-02-17': { name: '春节', kind: 'cn-statutory', badge: '休' },
  '2026-02-18': { name: '初二', kind: 'cn-statutory', badge: '休' },
  '2026-02-19': { name: '初三', kind: 'cn-statutory', badge: '休' },
  '2026-04-05': { name: '清明', kind: 'cn-statutory', badge: '休' },
  '2026-05-01': { name: '劳动节', kind: 'cn-statutory', badge: '休' },
  '2026-06-19': { name: '端午', kind: 'cn-statutory', badge: '休' },
  '2026-09-25': { name: '中秋', kind: 'cn-statutory', badge: '休' },
  '2026-10-01': { name: '国庆节', kind: 'cn-statutory', badge: '休' },
  '2026-10-02': { name: '国庆', kind: 'cn-statutory', badge: '休' },
  '2026-10-03': { name: '国庆', kind: 'cn-statutory', badge: '休' },
  '2026-10-04': { name: '国庆', kind: 'cn-statutory', badge: '休' },
  '2026-10-05': { name: '国庆', kind: 'cn-statutory', badge: '休' },
  '2026-10-10': { name: '调休', kind: 'cn-statutory', badge: '班' },
  '2026-11-26': { name: '感恩节', kind: 'intl' },
  '2026-12-07': { name: '大雪', kind: 'solar-term' },
  '2026-12-22': { name: '冬至', kind: 'solar-term' },
  '2027-01-01': { name: '元旦', kind: 'cn-statutory', badge: '休' },
  '2027-01-02': { name: '元旦休', kind: 'cn-statutory', badge: '休' },
  '2027-01-03': { name: '元旦休', kind: 'cn-statutory', badge: '休' },
  '2027-01-05': { name: '小寒', kind: 'solar-term' },
  '2027-01-20': { name: '大寒', kind: 'solar-term' },
  '2027-02-05': { name: '除夕', kind: 'cn-statutory', badge: '休' },
  '2027-02-06': { name: '春节', kind: 'cn-statutory', badge: '休' },
};

/** 农历固定传统节日 */
const LUNAR_FESTIVALS: Record<string, CalendarHoliday> = {
  '1-1': { name: '春节', kind: 'cn-statutory', badge: '休' },
  '1-15': { name: '元宵', kind: 'cn-trad' },
  '2-2': { name: '龙抬头', kind: 'cn-trad' },
  '5-5': { name: '端午', kind: 'cn-statutory', badge: '休' },
  '7-7': { name: '七夕', kind: 'cn-trad' },
  '8-15': { name: '中秋', kind: 'cn-statutory', badge: '休' },
  '9-9': { name: '重阳', kind: 'cn-trad' },
  '12-8': { name: '腊八', kind: 'cn-trad' },
  '12-23': { name: '小年', kind: 'cn-trad' },
};

export function getHolidayForDate(date: Date): CalendarHoliday | null {
  const fullKey = formatDateKey(date);
  if (SPECIFIC_YEAR_OVERRIDES[fullKey]) return SPECIFIC_YEAR_OVERRIDES[fullKey];

  const mdKey = fullKey.slice(5);
  if (SOLAR_FESTIVALS[mdKey]) return SOLAR_FESTIVALS[mdKey];

  const lunar = getLunarInfo(date);
  const lunarKey = `${lunar.monthNum}-${lunar.dayNum}`;
  if (LUNAR_FESTIVALS[lunarKey]) return LUNAR_FESTIVALS[lunarKey];

  return null;
}

export function createInitialMacEvents(): MacCalendarEvent[] {
  const today = new Date();
  const addDays = (n: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() + n);
    return formatDateKey(d);
  };

  return [
    {
      id: 'ev-1',
      dateKey: addDays(0),
      time: '10:00',
      title: 'ktab 架构定稿与 UI 确认',
      calendarName: '工作',
      color: '#2563EB',
      source: 'macOS 工作日历',
    },
    {
      id: 'ev-2',
      dateKey: addDays(0),
      time: '15:30',
      title: '云服务器 PocketBase + Lucky 联调',
      calendarName: '研发',
      color: '#0EA5E9',
      source: 'macOS iCloud',
    },
    {
      id: 'ev-3',
      dateKey: addDays(0),
      time: '20:00',
      title: '冬至吃饺子 / 家人聚餐',
      calendarName: '生活',
      color: '#10B981',
      source: 'macOS iCloud',
    },
    {
      id: 'ev-4',
      dateKey: addDays(2),
      time: '19:00',
      title: '平安夜聚会 · 提前订位',
      calendarName: '生活',
      color: '#EC4899',
      source: 'macOS iCloud',
    },
    {
      id: 'ev-5',
      dateKey: addDays(3),
      time: '14:00',
      title: '圣诞版本上线检查清单',
      calendarName: '工作',
      color: '#6366F1',
      source: 'macOS 工作日历',
    },
    {
      id: 'ev-6',
      dateKey: '2027-01-01',
      time: '全天',
      title: '元旦假期 · 短途出行计划',
      calendarName: '旅行',
      color: '#F59E0B',
      source: 'macOS iCloud',
    },
  ];
}
