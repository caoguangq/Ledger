import { migrate } from '../../src/db/schema';
import { insertTransaction, listTransactions } from '../../src/db/transactions';
import { restoreBackup, clearTransactions, factoryReset } from '../../src/db/restore';
import { getMonthlyBudgetCents, setMonthlyBudgetCents } from '../../src/db/settings';
import { makeTestDb } from '../helpers/sqlite';

test('恢复后旧数据被整体替换', async () => {
  const db = makeTestDb(); await migrate(db);
  await insertTransaction(db, { id: 'old', type: 'expense', amount_cents: 100, category_id: 'exp-food', note: '旧', occurred_at: '2026-01-01', now: '2026-01-01T00:00:00Z' });
  await restoreBackup(db, {
    schema_version: 1, exported_at: '2026-12-03T00:00:00Z',
    categories: [{ id: 'custom-a', name: '新分类', icon: '🆕', color: '#123456', type: 'expense', sort_order: 1, is_builtin: 0 }],
    transactions: [{ id: 'new', type: 'expense', amount_cents: 200, category_id: 'custom-a', note: '新', occurred_at: '2026-02-02', created_at: 'x', updated_at: 'x' }],
    settings: { monthly_budget_cents: '100000' },
  });
  expect((await listTransactions(db, {})).map((t) => t.id)).toEqual(['new']);
  const cats = await db.getAllAsync<{ id: string }>('SELECT id FROM categories');
  expect(cats.map((c) => c.id)).toEqual(['custom-a']);
  db.close();
});

test('写入中途失败时原数据保持不变', async () => {
  const db = makeTestDb(); await migrate(db);
  await insertTransaction(db, { id: 'old', type: 'expense', amount_cents: 100, category_id: 'exp-food', note: '旧', occurred_at: '2026-01-01', now: '2026-01-01T00:00:00Z' });
  await expect(restoreBackup(db, {
    schema_version: 1, exported_at: 'x',
    categories: [{ id: 'c1', name: 'c', icon: 'i', color: '#000', type: 'expense', sort_order: 1, is_builtin: 0 }],
    transactions: [
      { id: 'new', type: 'expense', amount_cents: 200, category_id: 'missing', note: '', occurred_at: '2026-02-02', created_at: 'x', updated_at: 'x' },
    ],
    settings: {},
  })).rejects.toThrow();
  expect((await listTransactions(db, {})).map((t) => t.id)).toEqual(['old']);
  db.close();
});

test('清空流水保留分类；恢复出厂重新种子分类并清空设置', async () => {
  const db = makeTestDb(); await migrate(db);
  await insertTransaction(db, { id: 'old', type: 'expense', amount_cents: 100, category_id: 'exp-food', note: '旧', occurred_at: '2026-01-01', now: '2026-01-01T00:00:00Z' });
  await clearTransactions(db);
  expect(await listTransactions(db, {})).toEqual([]);
  expect(await db.getAllAsync('SELECT id FROM categories')).toHaveLength(17);

  await setMonthlyBudgetCents(db, 400000);
  await factoryReset(db);
  expect(await listTransactions(db, {})).toEqual([]);
  expect(await db.getAllAsync('SELECT id FROM categories')).toHaveLength(17);
  expect(await getMonthlyBudgetCents(db)).toBeNull();
  db.close();
});
