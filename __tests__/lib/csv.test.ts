import { buildCsv, csvEscape } from '../../src/lib/csv';

test('转义逗号、引号、换行', () => {
  expect(csvEscape('他说"好",然后走了')).toBe('"他说""好"",然后走了"');
  expect(csvEscape('换行\n内容')).toBe('"换行\n内容"');
  expect(csvEscape('普通备注')).toBe('普通备注');
});

test('CSV 带 BOM 与表头，金额两位小数', () => {
  const csv = buildCsv([{ date: '2026-12-03', type: 'expense', category: '餐饮', amount_cents: 2850, note: '午饭,加饮料' }]);
  expect(csv.startsWith('\uFEFF日期,类型,分类,金额,备注\n')).toBe(true);
  expect(csv).toContain('2026-12-03,支出,餐饮,28.50,"午饭,加饮料"');
});

test('收入写「收入」且空备注不留多余分隔', () => {
  const csv = buildCsv([{ date: '2026-12-01', type: 'income', category: '工资', amount_cents: 800000, note: '' }]);
  expect(csv).toContain('2026-12-01,收入,工资,8000.00,');
});
