import { toLocalDateString, monthRange, shiftMonth, formatMonthLabel, lastNMonths, formatDayHeader } from '../../src/lib/dates';

test('本地日期不受 UTC 跨日影响', () => {
  expect(toLocalDateString(new Date(2024, 1, 29, 23, 59))).toBe('2024-02-29');
});

test('闰月区间末日', () => {
  expect(monthRange('2024-02')).toEqual({ from: '2024-02-01', to: '2024-02-29' });
  expect(monthRange('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
});

test('跨年切换月份', () => {
  expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  expect(shiftMonth('2026-12', 1)).toBe('2027-01');
});

test('月份标签与近 N 月', () => {
  expect(formatMonthLabel('2026-12')).toBe('2026年12月');
  expect(lastNMonths('2026-02', 6)).toEqual(['2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02']);
});

test('日期分组标题', () => {
  expect(formatDayHeader('2026-12-03', '2026-12-03')).toBe('今天');
  expect(formatDayHeader('2026-12-02', '2026-12-03')).toBe('昨天');
  expect(formatDayHeader('2026-11-30', '2026-12-03')).toBe('11月30日');
});
