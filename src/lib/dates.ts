function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseMonth(month: string): { year: number; month: number } {
  const [year, mon] = month.split('-').map(Number);
  return { year, month: mon };
}

/** 本地日期 YYYY-MM-DD。禁止用 toISOString，否则会因 UTC 偏移跨日。 */
export function toLocalDateString(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function todayString(): string {
  return toLocalDateString(new Date());
}

export function currentMonth(): string {
  return todayString().slice(0, 7);
}

export function shiftMonth(month: string, delta: number): string {
  const { year, month: mon } = parseMonth(month);
  const d = new Date(year, mon - 1 + delta, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

export function monthRange(month: string): { from: string; to: string } {
  const { year, month: mon } = parseMonth(month);
  const lastDay = new Date(year, mon, 0).getDate();
  return { from: `${month}-01`, to: `${month}-${pad2(lastDay)}` };
}

export function formatMonthLabel(month: string): string {
  const { year, month: mon } = parseMonth(month);
  return `${year}年${mon}月`;
}

/** 含 endMonth 在内的最近 n 个月，升序。 */
export function lastNMonths(endMonth: string, n: number): string[] {
  const result: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    result.push(shiftMonth(endMonth, -i));
  }
  return result;
}

function parseDate(date: string): { year: number; month: number; day: number } {
  const [year, mon, day] = date.split('-').map(Number);
  return { year, month: mon, day };
}

/** 今天 / 昨天 / 12月3日 / 2025年12月3日（跨年）。 */
export function formatDayHeader(date: string, today: string): string {
  if (date === today) return '今天';

  const d = parseDate(date);
  const t = parseDate(today);
  const current = new Date(t.year, t.month - 1, t.day);
  const target = new Date(d.year, d.month - 1, d.day);
  const diffDays = Math.round((current.getTime() - target.getTime()) / 86400000);
  if (diffDays === 1) return '昨天';

  if (d.year === t.year) return `${d.month}月${d.day}日`;
  return `${d.year}年${d.month}月${d.day}日`;
}
