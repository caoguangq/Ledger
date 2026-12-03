import { aggregateByCategory, topCategories, groupByDay, budgetState, percent } from '../../src/lib/stats';
import type { TransactionWithCategory, TxType } from '../../src/db/types';

const row = (id: string, amount_cents: number, category_id: string, occurred_at: string, type: TxType = 'expense'): TransactionWithCategory => ({
  id, type, amount_cents, category_id, note: '', occurred_at,
  created_at: occurred_at, updated_at: occurred_at,
  category_name: category_id, category_icon: 'x', category_color: '#000',
});

test('无预算时 hasBudget=false 且 ratio=0', () => {
  expect(budgetState(1000, null)).toMatchObject({ hasBudget: false, ratio: 0, isOver: false });
});

test('超支计算', () => {
  expect(budgetState(5000, 4000)).toMatchObject({ isOver: true, overCents: 1000, remainingCents: -1000 });
  expect(budgetState(2000, 4000)).toMatchObject({ isOver: false, overCents: 0, remainingCents: 2000 });
});

test('合计为 0 时不除零', () => {
  expect(percent(5, 0)).toBe(0);
  expect(percent(1, 3)).toBe(33.3);
});

test('分类聚合只取指定类型并倒序', () => {
  const rows = [row('1', 100, 'a', '2026-12-01'), row('2', 300, 'a', '2026-12-02'), row('3', 500, 'b', '2026-12-02'), row('4', 999, 'c', '2026-12-02', 'income')];
  expect(aggregateByCategory(rows, 'expense').map((t) => [t.category_id, t.total_cents])).toEqual([['b', 500], ['a', 400]]);
});

test('Top N 之外的合并为其他', () => {
  const totals = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => ({ category_id: id, name: id, icon: '', color: '', total_cents: 100 - i }));
  const top = topCategories(totals, 5);
  expect(top).toHaveLength(6);
  expect(top[5]).toMatchObject({ category_id: '__other__', total_cents: 95 });
});

test('按天分组倒序并计算每日合计', () => {
  const groups = groupByDay([row('1', 100, 'a', '2026-12-03'), row('2', 200, 'a', '2026-12-03'), row('3', 300, 'a', '2026-12-02')], '2026-12-03');
  expect(groups.map((g) => g.date)).toEqual(['2026-12-03', '2026-12-02']);
  expect(groups[0]).toMatchObject({ label: '今天', expense_cents: 300, income_cents: 0 });
});

test('分类聚合保留分类展示信息', () => {
  const rows = [row('1', 100, 'a', '2026-12-01')];
  rows[0].category_name = '餐饮';
  rows[0].category_icon = '🍜';
  rows[0].category_color = '#10B981';
  expect(aggregateByCategory(rows, 'expense')[0]).toEqual({
    category_id: 'a', name: '餐饮', icon: '🍜', color: '#10B981', total_cents: 100,
  });
});

test('同额分类按名称稳定排序', () => {
  const rows = [row('1', 100, 'zz', '2026-12-01'), row('2', 100, 'aa', '2026-12-01')];
  rows[0].category_name = '乙';
  rows[1].category_name = '甲';
  expect(aggregateByCategory(rows, 'expense').map((t) => t.name)).toEqual(['甲', '乙']);
});
