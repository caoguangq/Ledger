import { migrate } from '../../src/db/schema';
import {
  insertTransaction, listTransactions, getMonthTotals, getCategoryTotals,
  getMonthlyTrend, updateTransaction, deleteTransaction, getTransaction,
} from '../../src/db/transactions';
import { makeTestDb } from '../helpers/sqlite';
import type { DB } from '../../src/db/types';

async function seed(db: DB) {
  await migrate(db);
  await insertTransaction(db, { id: 't1', type: 'expense', amount_cents: 2800, category_id: 'exp-food', note: '午饭', occurred_at: '2026-12-03', now: '2026-12-03T12:30:00Z' });
  await insertTransaction(db, { id: 't2', type: 'expense', amount_cents: 400, category_id: 'exp-transport', note: '地铁', occurred_at: '2026-12-03', now: '2026-12-03T08:15:00Z' });
  await insertTransaction(db, { id: 't3', type: 'income', amount_cents: 800000, category_id: 'inc-salary', note: '12月工资', occurred_at: '2026-12-01', now: '2026-12-01T09:00:00Z' });
  await insertTransaction(db, { id: 't4', type: 'expense', amount_cents: 128000, category_id: 'exp-food', note: '聚餐', occurred_at: '2026-11-20', now: '2026-11-20T19:00:00Z' });
}

test('按月合计只统计当月', async () => {
  const db = makeTestDb(); await seed(db);
  expect(await getMonthTotals(db, '2026-12')).toEqual({ expense_cents: 3200, income_cents: 800000 });
  expect(await getMonthTotals(db, '2026-10')).toEqual({ expense_cents: 0, income_cents: 0 });
  db.close();
});

test('分类合计倒序并带分类信息', async () => {
  const db = makeTestDb(); await seed(db);
  const rows = await getCategoryTotals(db, '2026-12', 'expense');
  expect(rows.map((r) => r.category_id)).toEqual(['exp-food', 'exp-transport']);
  expect(rows[0]).toMatchObject({ name: '餐饮', total_cents: 2800 });
  db.close();
});

test('趋势补齐没有流水的月份', async () => {
  const db = makeTestDb(); await seed(db);
  const points = await getMonthlyTrend(db, '2026-12', 3);
  expect(points.map((p) => p.month)).toEqual(['2026-10', '2026-11', '2026-12']);
  expect(points[0]).toEqual({ month: '2026-10', expense_cents: 0, income_cents: 0 });
  db.close();
});

test('筛选：关键词、分类、金额区间、日期区间', async () => {
  const db = makeTestDb(); await seed(db);
  expect((await listTransactions(db, { keyword: '聚餐' })).map((t) => t.id)).toEqual(['t4']);
  expect((await listTransactions(db, { categoryIds: ['exp-food'] })).map((t) => t.id)).toEqual(['t1', 't4']);
  expect((await listTransactions(db, { minCents: 1000, maxCents: 5000 })).map((t) => t.id)).toEqual(['t1']);
  expect((await listTransactions(db, { from: '2026-12-01', to: '2026-12-31' })).map((t) => t.id)).toEqual(['t1', 't2', 't3']);
  db.close();
});

test('更新、删除与详情', async () => {
  const db = makeTestDb(); await seed(db);
  await updateTransaction(db, 't1', { type: 'expense', amount_cents: 3000, category_id: 'exp-food', note: '午饭+饮料', occurred_at: '2026-12-03', now: '2026-12-03T13:00:00Z' });
  expect((await getTransaction(db, 't1'))?.amount_cents).toBe(3000);
  await deleteTransaction(db, 't1');
  expect(await getTransaction(db, 't1')).toBeNull();
  db.close();
});
