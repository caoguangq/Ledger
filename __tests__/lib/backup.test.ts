import { buildBackup, parseBackup } from '../../src/lib/backup';
import { SCHEMA_VERSION } from '../../src/db/schema';

const category = { id: 'exp-food', name: '餐饮', icon: '🍜', color: '#10B981', type: 'expense' as const, sort_order: 1, is_builtin: 1 };
const tx = { id: 't1', type: 'expense' as const, amount_cents: 2800, category_id: 'exp-food', note: '', occurred_at: '2026-12-03', created_at: '2026-12-03T12:00:00Z', updated_at: '2026-12-03T12:00:00Z' };

test('构建与解析往返一致', () => {
  const data = buildBackup({ categories: [category], transactions: [tx], settings: { monthly_budget_cents: '400000' }, exportedAt: '2026-12-03T00:00:00Z' });
  const parsed = parseBackup(JSON.stringify(data), SCHEMA_VERSION);
  expect(parsed.ok).toBe(true);
  if (parsed.ok) expect(parsed.data.transactions).toHaveLength(1);
});

test.each<[string, string, string]>([
  ['不是 JSON', 'not json', '无法解析'],
  ['版本过高', JSON.stringify({ schema_version: 99, categories: [], transactions: [], settings: {} }), '版本'],
  ['缺少流水数组', JSON.stringify({ schema_version: 1, categories: [], settings: {} }), 'transactions'],
  ['金额非法', JSON.stringify({ schema_version: 1, categories: [category], transactions: [{ ...tx, amount_cents: 12.5 }], settings: {} }), '金额'],
  ['分类不存在', JSON.stringify({ schema_version: 1, categories: [category], transactions: [{ ...tx, category_id: 'nope' }], settings: {} }), '分类'],
])('拒绝 %s', (_name, text, hint) => {
  const result = parseBackup(text, 1);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error).toContain(hint);
});

test.each<[string, string, string]>([
  ['版本为 0', JSON.stringify({ schema_version: 0, categories: [], transactions: [], settings: {} }), '版本'],
  ['流水日期格式错', JSON.stringify({ schema_version: 1, categories: [category], transactions: [{ ...tx, occurred_at: '2026/12/03' }], settings: {} }), '日期'],
  ['流水类型非法', JSON.stringify({ schema_version: 1, categories: [category], transactions: [{ ...tx, type: 'transfer' }], settings: {} }), '类型'],
  ['分类重复', JSON.stringify({ schema_version: 1, categories: [category, category], transactions: [], settings: {} }), '重复'],
  ['设置值不是字符串', JSON.stringify({ schema_version: 1, categories: [category], transactions: [], settings: { a: 1 } }), 'settings'],
])('进一步拒绝 %s', (_name, text, hint) => {
  const result = parseBackup(text, 1);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error).toContain(hint);
});
