import { toCsvRows } from '../../src/lib/exportData';

test('把流水转成 CSV 行', () => {
  const rows = toCsvRows([{ id: '1', type: 'expense', amount_cents: 2850, category_id: 'exp-food', note: '午饭', occurred_at: '2026-12-03', created_at: 'x', updated_at: 'x', category_name: '餐饮', category_icon: '🍜', category_color: '#10B981' }]);
  expect(rows[0]).toEqual({ date: '2026-12-03', type: 'expense', category: '餐饮', amount_cents: 2850, note: '午饭' });
});

test('保持输入顺序并逐条映射', () => {
  const base = { category_id: 'exp-food', created_at: 'x', updated_at: 'x', category_icon: '🍜', category_color: '#10B981' };
  const rows = toCsvRows([
    { ...base, id: '1', type: 'expense', amount_cents: 100, note: '', occurred_at: '2026-12-02', category_name: '餐饮' },
    { ...base, id: '2', type: 'income', amount_cents: 800000, note: '工资', occurred_at: '2026-12-01', category_name: '工资' },
  ]);
  expect(rows.map((r) => [r.date, r.type, r.category])).toEqual([
    ['2026-12-02', 'expense', '餐饮'],
    ['2026-12-01', 'income', '工资'],
  ]);
});
