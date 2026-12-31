jest.mock('expo-crypto', () => ({
  randomUUID: () => require('node:crypto').randomUUID(),
}));

import { migrate } from '../../src/db/schema';
import {
  clearAutoCaptures,
  confirmPendingCapture,
  countPendingCaptures,
  dismissPendingCapture,
  getAutoCapture,
  insertAutoCapture,
  listAutoCaptures,
  listPendingCaptures,
  setAutoCaptureStatus,
  updateAutoCaptureSource,
} from '../../src/db/autoCaptures';
import { insertTransaction, deleteTransaction } from '../../src/db/transactions';
import { restoreBackup, clearTransactions, factoryReset } from '../../src/db/restore';
import { setMonthlyBudgetCents, getMonthlyBudgetCents } from '../../src/db/settings';
import type { AutoCapture } from '../../src/db/types';
import { makeTestDb } from '../helpers/sqlite';

const T1 = new Date(2026, 11, 25, 14, 20).getTime();

function capture(id: string, overrides: Partial<AutoCapture> = {}): AutoCapture {
  return {
    id,
    source: 'notification',
    channels: 'notification',
    provider: 'wechat',
    confidence: 'low',
    policy: 'confirm',
    status: 'pending',
    direction: 'expense',
    amount_cents: 2850,
    merchant: '美团',
    occurred_at_ms: T1,
    external_id: '',
    raw_text: '',
    transaction_ref: null,
    created_at_ms: T1,
    updated_at_ms: T1,
    ...overrides,
  };
}

test('确认待确认记录：写 transaction、改状态、二次确认不重复', async () => {
  const db = makeTestDb();
  await migrate(db);
  await insertAutoCapture(db, capture('cap-1'));

  await confirmPendingCapture(db, 'cap-1', 'exp-food', '2026-12-25T10:00:00Z');

  const tx = await db.getAllAsync<{ id: string; type: string; amount_cents: number; category_id: string; note: string; occurred_at: string }>(
    'SELECT * FROM transactions',
  );
  expect(tx).toHaveLength(1);
  expect(tx[0]).toMatchObject({
    type: 'expense',
    amount_cents: 2850,
    category_id: 'exp-food',
    note: '美团',
    occurred_at: '2026-12-25',
  });
  expect(await getAutoCapture(db, 'cap-1')).toMatchObject({ status: 'confirmed', transaction_ref: tx[0].id });
  await expect(confirmPendingCapture(db, 'cap-1', 'exp-food', '2026-12-25T10:00:01Z')).rejects.toThrow('已处理');
  expect(await db.getAllAsync('SELECT id FROM transactions')).toHaveLength(1);
  db.close();
});

test('确认待确认记录时发现同笔已入账则标记 duplicate，不再写 transaction', async () => {
  const db = makeTestDb();
  await migrate(db);
  await insertAutoCapture(db, capture('cap-auto', {
    status: 'imported', confidence: 'high', policy: 'auto', transaction_ref: 'tx-existing',
    amount_cents: 1628, merchant: '收)', occurred_at_ms: T1,
  }));
  await insertAutoCapture(db, capture('cap-pending', {
    amount_cents: 1628, merchant: '誉道食堂（慧谷店）', occurred_at_ms: T1 + 5_000,
    external_id: '4200003264202612254890166031',
  }));

  const txId = await confirmPendingCapture(db, 'cap-pending', 'exp-other', '2026-12-28T07:22:00Z');

  expect(txId).toBe('');
  expect(await db.getAllAsync('SELECT id FROM transactions')).toHaveLength(0);
  expect(await getAutoCapture(db, 'cap-pending')).toMatchObject({ status: 'duplicate', transaction_ref: null });
  db.close();
});

test('确认待确认的银行短信时发现微信已自动入账同笔付款则标记 duplicate', async () => {
  const db = makeTestDb();
  await migrate(db);
  await insertAutoCapture(db, capture('cap-auto', {
    status: 'imported', confidence: 'high', policy: 'auto', transaction_ref: 'tx-existing',
    provider: 'wechat', amount_cents: 1628, merchant: '誉道食堂（慧谷店）', occurred_at_ms: T1,
    external_id: '4200003264202612254890166031',
  }));
  await insertAutoCapture(db, capture('cap-sms', {
    source: 'sms', channels: 'sms', provider: 'bank',
    amount_cents: 1628, merchant: '', occurred_at_ms: T1 + 8_000,
  }));

  const txId = await confirmPendingCapture(db, 'cap-sms', 'exp-other', '2026-12-28T07:22:00Z');

  expect(txId).toBe('');
  expect(await db.getAllAsync('SELECT id FROM transactions')).toHaveLength(0);
  expect(await getAutoCapture(db, 'cap-sms')).toMatchObject({ status: 'duplicate', transaction_ref: null });
  db.close();
});

test('已入账的微信付款不会把支付宝同额同时间的待确认判为重复', async () => {
  const db = makeTestDb();
  await migrate(db);
  await insertAutoCapture(db, capture('cap-wechat', {
    status: 'imported', confidence: 'high', policy: 'auto', transaction_ref: 'tx-existing',
    provider: 'wechat', amount_cents: 1628, occurred_at_ms: T1,
  }));
  await insertAutoCapture(db, capture('cap-alipay-pending', {
    source: 'notification', channels: 'notification', provider: 'alipay',
    amount_cents: 1628, merchant: '', occurred_at_ms: T1 + 9_000,
  }));

  const txId = await confirmPendingCapture(db, 'cap-alipay-pending', 'exp-other', '2026-12-28T07:22:00Z');

  expect(txId).not.toBe('');
  expect(await db.getAllAsync('SELECT id FROM transactions')).toHaveLength(1);
  expect(await getAutoCapture(db, 'cap-alipay-pending')).toMatchObject({ status: 'confirmed' });
  db.close();
});

test('忽略后不能再确认，忽略不存在记录幂等', async () => {
  const db = makeTestDb();
  await migrate(db);
  await insertAutoCapture(db, capture('cap-1'));

  await dismissPendingCapture(db, 'cap-1');
  expect(await getAutoCapture(db, 'cap-1')).toMatchObject({ status: 'dismissed' });
  await expect(confirmPendingCapture(db, 'cap-1', 'exp-food', 'x')).rejects.toThrow('已处理');
  expect(await db.getAllAsync('SELECT id FROM transactions')).toHaveLength(0);

  await expect(dismissPendingCapture(db, 'missing')).resolves.toBeUndefined();
  await expect(confirmPendingCapture(db, 'missing', 'exp-food', 'x')).rejects.toThrow('记录不存在');
  db.close();
});

test('删除自动入账的 transaction 会把关联 capture 置 dismissed 并清空 ref', async () => {
  const db = makeTestDb();
  await migrate(db);
  await insertTransaction(db, {
    id: 'tx-1', type: 'expense', amount_cents: 2850, category_id: 'exp-food',
    note: '美团', occurred_at: '2026-12-25', now: '2026-12-25T10:00:00Z',
  });
  await insertAutoCapture(db, capture('cap-1', { status: 'imported', confidence: 'high', policy: 'auto', transaction_ref: 'tx-1' }));
  await insertAutoCapture(db, capture('cap-2', { id: 'cap-2', status: 'imported', confidence: 'high', policy: 'auto', transaction_ref: 'tx-other' }));
  await insertTransaction(db, {
    id: 'tx-normal', type: 'expense', amount_cents: 500, category_id: 'exp-food',
    note: '普通', occurred_at: '2026-12-25', now: '2026-12-25T10:00:00Z',
  });

  await deleteTransaction(db, 'tx-1');

  expect(await getAutoCapture(db, 'cap-1')).toMatchObject({ status: 'dismissed', transaction_ref: null });
  expect(await getAutoCapture(db, 'cap-2')).toMatchObject({ status: 'imported', transaction_ref: 'tx-other' });
  await deleteTransaction(db, 'tx-normal');
  expect(await getAutoCapture(db, 'cap-2')).toMatchObject({ status: 'imported', transaction_ref: 'tx-other' });
  db.close();
});

test('restoreBackup 清空 auto_captures 并替换原数据', async () => {
  const db = makeTestDb();
  await migrate(db);
  await insertAutoCapture(db, capture('cap-1'));
  await restoreBackup(db, {
    schema_version: 1, exported_at: 'x',
    categories: [{ id: 'custom-a', name: '新分类', icon: '🆕', color: '#123456', type: 'expense', sort_order: 1, is_builtin: 0 }],
    transactions: [{ id: 'new', type: 'expense', amount_cents: 200, category_id: 'custom-a', note: '新', occurred_at: '2026-02-02', created_at: 'x', updated_at: 'x' }],
    settings: {},
  });
  expect(await db.getAllAsync('SELECT id FROM auto_captures')).toEqual([]);
  expect((await db.getAllAsync<{ id: string }>('SELECT id FROM transactions')).map((r) => r.id)).toEqual(['new']);
  db.close();
});

test('clearTransactions 清空 auto_captures，保留分类与设置', async () => {
  const db = makeTestDb();
  await migrate(db);
  await setMonthlyBudgetCents(db, 400000);
  await insertAutoCapture(db, capture('cap-1'));
  await insertTransaction(db, {
    id: 'tx-1', type: 'expense', amount_cents: 2850, category_id: 'exp-food',
    note: '美团', occurred_at: '2026-12-25', now: 'x',
  });
  await clearTransactions(db);
  expect(await db.getAllAsync('SELECT id FROM auto_captures')).toEqual([]);
  expect(await db.getAllAsync('SELECT id FROM transactions')).toEqual([]);
  expect(await getMonthlyBudgetCents(db)).toBe(400000);
  expect(await db.getAllAsync('SELECT id FROM categories')).toHaveLength(17);
  db.close();
});

test('factoryReset 清空 auto_captures 并重新种子分类', async () => {
  const db = makeTestDb();
  await migrate(db);
  await insertAutoCapture(db, capture('cap-1'));
  await factoryReset(db);
  expect(await db.getAllAsync('SELECT id FROM auto_captures')).toEqual([]);
  expect(await db.getAllAsync('SELECT id FROM categories')).toHaveLength(17);
  db.close();
});

test('pending 列表按发生时间倒序并可计数', async () => {
  const db = makeTestDb();
  await migrate(db);
  await insertAutoCapture(db, capture('old', { occurred_at_ms: T1 }));
  await insertAutoCapture(db, capture('new', { occurred_at_ms: T1 + 60_000 }));
  await insertAutoCapture(db, capture('done', { status: 'imported', occurred_at_ms: T1 + 120_000 }));
  await insertAutoCapture(db, capture('old2', { occurred_at_ms: T1 - 60_000 }));

  expect(await countPendingCaptures(db)).toBe(3);
  expect((await listPendingCaptures(db)).map((c) => c.id)).toEqual(['new', 'old', 'old2']);
  expect((await listAutoCaptures(db, 2)).map((c) => c.id)).toEqual(['done', 'new']);
  db.close();
});

test('updateAutoCaptureSource 只更新来源字段，保留 status 与 transaction_ref', async () => {
  const db = makeTestDb();
  await migrate(db);
  await insertAutoCapture(db, capture('cap-1', { status: 'imported', confidence: 'high', policy: 'auto', transaction_ref: 'tx-1' }));

  await updateAutoCaptureSource(db, 'cap-1', {
    source: 'accessibility', channels: 'notification,accessibility', provider: 'wechat',
    confidence: 'high', policy: 'auto', direction: 'income', amount_cents: 2850, merchant: '新商户',
    occurred_at_ms: T1, external_id: 'T1', raw_text: 'raw', updated_at_ms: T1 + 1000,
  });

  expect(await getAutoCapture(db, 'cap-1')).toMatchObject({
    status: 'imported', transaction_ref: 'tx-1', merchant: '新商户', external_id: 'T1',
    direction: 'income', channels: 'notification,accessibility', updated_at_ms: T1 + 1000,
  });
  await setAutoCaptureStatus(db, 'cap-1', 'duplicate', null);
  expect(await getAutoCapture(db, 'cap-1')).toMatchObject({ status: 'duplicate', transaction_ref: null });
  await clearAutoCaptures(db);
  expect(await db.getAllAsync('SELECT id FROM auto_captures')).toEqual([]);
  db.close();
});

test('确认收入待确认记录写入 income 流水，且不与同额已入账支出判重', async () => {
  const db = makeTestDb();
  await migrate(db);
  await insertAutoCapture(db, capture('cap-exp', {
    status: 'imported', confidence: 'high', policy: 'auto', transaction_ref: 'tx-expense',
    provider: 'wechat', direction: 'expense', amount_cents: 520, occurred_at_ms: T1,
  }));
  await insertAutoCapture(db, capture('cap-income', {
    source: 'notification', channels: 'notification', provider: 'wechat', direction: 'income',
    amount_cents: 520, merchant: '', occurred_at_ms: T1 + 3_000,
  }));

  const txId = await confirmPendingCapture(db, 'cap-income', 'inc-redpacket', '2026-12-31T10:00:00Z');

  expect(txId).not.toBe('');
  const tx = await db.getFirstAsync<{ type: string; category_id: string; amount_cents: number }>(
    'SELECT type, category_id, amount_cents FROM transactions WHERE id = ?', [txId]);
  expect(tx).toEqual({ type: 'income', category_id: 'inc-redpacket', amount_cents: 520 });
  expect(await getAutoCapture(db, 'cap-income')).toMatchObject({ status: 'confirmed', transaction_ref: txId });
  db.close();
});
