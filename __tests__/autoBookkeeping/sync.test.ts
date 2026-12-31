jest.mock('expo', () => ({
  requireOptionalNativeModule: jest.fn(() => null),
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => require('node:crypto').randomUUID(),
}));

import { migrate } from '../../src/db/schema';
import { listTransactions } from '../../src/db/transactions';
import { clearTransactions } from '../../src/db/restore';
import {
  confirmPendingCapture,
  countPendingCaptures,
  dismissPendingCapture,
  getAutoCapture,
  insertAutoCapture,
} from '../../src/db/autoCaptures';
import { makeTestDb } from '../helpers/sqlite';
import {
  clearDeviceAutoCaptures,
  clearNativeAutoCaptures,
  syncCaptures,
} from '../../src/autoBookkeeping/sync';
import { createNativeBridge } from '../../src/autoBookkeeping/native';
import type { AutoBookkeepingBridge, NativeCapture } from '../../src/autoBookkeeping/types';

const T = new Date(2026, 11, 25, 14, 20).getTime();
const NOW = '2026-12-25T10:00:00Z';

function cap(id: string, overrides: Partial<NativeCapture> = {}): NativeCapture {
  return {
    id,
    source: 'accessibility',
    channels: 'accessibility',
    provider: 'wechat',
    confidence: 'high',
    policy: 'auto',
    direction: 'expense',
    amountCents: 2850,
    merchant: '美团',
    occurredAtMs: T,
    externalId: '',
    rawText: 'raw',
    createdAtMs: T,
    updatedAtMs: T,
    ...overrides,
  };
}

function makeBridge(initial: NativeCapture[]) {
  let current = [...initial];
  const clearCaptures = jest.fn(async () => {});
  const resetPreferences = jest.fn(async () => {});
  const bridge: AutoBookkeepingBridge = {
    isAvailable: () => true,
    getStatus: async () => ({
      available: true,
      accessibilityEnabled: false,
      notificationListenerEnabled: false,
      smsPermissionGranted: false,
      channelPrefs: { accessibility: true, notification: true, sms: false },
    }),
    setChannel: async () => {},
    requestSmsPermission: async () => false,
    openSystemSettings: async () => {},
    getCaptures: async () => current,
    clearCaptures,
    resetPreferences,
    onCapture: () => () => {},
  };
  return {
    bridge,
    clearCaptures,
    resetPreferences,
    setCaptures(next: NativeCapture[]) {
      current = [...next];
    },
  };
}

async function setup() {
  const db = makeTestDb();
  await migrate(db);
  return db;
}

test('high 自动入账并写镜像', async () => {
  const db = await setup();
  const { bridge } = makeBridge([cap('c1')]);
  const result = await syncCaptures(db, bridge, NOW);
  expect(result).toEqual({ insertedTransactions: 1, changed: true });
  const rows = await listTransactions(db, {});
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    type: 'expense', amount_cents: 2850, category_id: 'exp-other', note: '美团', occurred_at: '2026-12-25',
  });
  expect(await getAutoCapture(db, 'c1')).toMatchObject({
    status: 'imported', transaction_ref: rows[0].id, merchant: '美团',
  });
  db.close();
});

test('重复同步幂等，不重复入账', async () => {
  const db = await setup();
  const { bridge } = makeBridge([cap('c1')]);
  await syncCaptures(db, bridge, NOW);
  const second = await syncCaptures(db, bridge, NOW);
  expect(second).toEqual({ insertedTransactions: 0, changed: false });
  expect(await listTransactions(db, {})).toHaveLength(1);
  db.close();
});

test('low 通知进入待确认，不写 transaction', async () => {
  const db = await setup();
  const { bridge } = makeBridge([
    cap('c1', { source: 'notification', channels: 'notification', confidence: 'low', policy: 'confirm', merchant: '' }),
  ]);
  const result = await syncCaptures(db, bridge, NOW);
  expect(result).toEqual({ insertedTransactions: 0, changed: true });
  expect(await getAutoCapture(db, 'c1')).toMatchObject({ status: 'pending', policy: 'confirm' });
  expect(await countPendingCaptures(db)).toBe(1);
  expect(await listTransactions(db, {})).toHaveLength(0);
  db.close();
});

test('pending 升级 high 后自动入账并清掉待确认', async () => {
  const db = await setup();
  const low = cap('c1', { source: 'notification', channels: 'notification', confidence: 'low', policy: 'confirm', merchant: '' });
  const { bridge, setCaptures } = makeBridge([low]);
  await syncCaptures(db, bridge, NOW);
  expect(await countPendingCaptures(db)).toBe(1);

  setCaptures([{
    ...low, source: 'accessibility', channels: 'notification,accessibility', confidence: 'high',
    policy: 'auto', merchant: '美团', updatedAtMs: T + 5000,
  }]);
  const result = await syncCaptures(db, bridge, NOW);
  expect(result).toEqual({ insertedTransactions: 1, changed: true });
  expect(await getAutoCapture(db, 'c1')).toMatchObject({ status: 'imported', policy: 'auto' });
  expect(await countPendingCaptures(db)).toBe(0);
  expect(await listTransactions(db, {})).toHaveLength(1);
  db.close();
});

test('duplicate 兜底：同渠道同额同时间且无冲突信息只入账一次', async () => {
  const db = await setup();
  const { bridge } = makeBridge([
    cap('c1'),
    cap('c2', { occurredAtMs: T + 1000, createdAtMs: T + 1000 }),
  ]);
  const result = await syncCaptures(db, bridge, NOW);
  expect(result.insertedTransactions).toBe(1);
  expect(await getAutoCapture(db, 'c2')).toMatchObject({ status: 'duplicate' });
  expect(await listTransactions(db, {})).toHaveLength(1);
  db.close();
});

test('不误判重复：外部订单号不同则两条都入账', async () => {
  const db = await setup();
  const { bridge } = makeBridge([
    cap('c1', { externalId: 'A' }),
    cap('c2', { externalId: 'B', occurredAtMs: T + 1000, createdAtMs: T + 1000 }),
  ]);
  const result = await syncCaptures(db, bridge, NOW);
  expect(result.insertedTransactions).toBe(2);
  expect(await getAutoCapture(db, 'c1')).toMatchObject({ status: 'imported' });
  expect(await getAutoCapture(db, 'c2')).toMatchObject({ status: 'imported' });
  expect(await listTransactions(db, {})).toHaveLength(2);
  db.close();
});

test('不误判重复：微信与支付宝同额同时间仍是两笔独立付款', async () => {
  const db = await setup();
  const { bridge } = makeBridge([
    cap('c1', { provider: 'wechat', merchant: '' }),
    cap('c2', { provider: 'alipay', merchant: '', occurredAtMs: T + 1000, createdAtMs: T + 1000 }),
  ]);
  const result = await syncCaptures(db, bridge, NOW);
  expect(result.insertedTransactions).toBe(2);
  expect(await listTransactions(db, {})).toHaveLength(2);
  db.close();
});

test('跨渠道兜底：银行短信与已自动入账的微信付款同笔时标记 duplicate', async () => {
  const db = await setup();
  const { bridge } = makeBridge([
    cap('c-wechat', { provider: 'wechat', merchant: '美团', externalId: 'T1' }),
    cap('sms-1', {
      source: 'sms', channels: 'sms', provider: 'bank', confidence: 'low', policy: 'confirm',
      merchant: '', externalId: '', occurredAtMs: T + 8_000, createdAtMs: T + 8_000,
    }),
  ]);
  const result = await syncCaptures(db, bridge, NOW);
  expect(result.insertedTransactions).toBe(1);
  expect(await getAutoCapture(db, 'sms-1')).toMatchObject({ status: 'duplicate', transaction_ref: null });
  expect(await listTransactions(db, {})).toHaveLength(1);
  expect(await countPendingCaptures(db)).toBe(0);
  db.close();
});

test('不误判重复：具体商户不同则两条都入账', async () => {
  const db = await setup();
  const { bridge } = makeBridge([
    cap('c1', { merchant: '美团' }),
    cap('c2', { merchant: '饿了么', occurredAtMs: T + 1000, createdAtMs: T + 1000 }),
  ]);
  const result = await syncCaptures(db, bridge, NOW);
  expect(result.insertedTransactions).toBe(2);
  expect(await listTransactions(db, {})).toHaveLength(2);
  db.close();
});

test('某条 capture 同步异常不会阻塞后续 capture', async () => {
  const db = await setup();
  const { bridge } = makeBridge([
    cap('c1'),
    cap('c2', { occurredAtMs: T + 1000, createdAtMs: T + 1000 }),
  ]);
  const txSpy = jest.spyOn(db, 'withExclusiveTransactionAsync').mockRejectedValueOnce(new Error('boom'));
  const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const result = await syncCaptures(db, bridge, NOW);
  expect(result.insertedTransactions).toBe(1);
  expect(await listTransactions(db, {})).toHaveLength(1);
  expect(await getAutoCapture(db, 'c1')).toBeNull();
  expect(await getAutoCapture(db, 'c2')).toMatchObject({ status: 'imported' });
  txSpy.mockRestore();
  warnSpy.mockRestore();
  db.close();
});

test('分类缺失时回退，全部支出分类都缺失时保留 pending 不崩溃', async () => {
  const db = await setup();
  await db.runAsync("DELETE FROM categories WHERE id IN ('exp-food','exp-other')");
  const { bridge } = makeBridge([cap('c1')]);
  const result = await syncCaptures(db, bridge, NOW);
  expect(result.insertedTransactions).toBe(1);
  const rows = await listTransactions(db, {});
  expect(rows[0].category_id).toBe('exp-transport');
  db.close();

  const db2 = await setup();
  await db2.runAsync("DELETE FROM categories WHERE type = 'expense'");
  const second = makeBridge([cap('c2')]);
  const result2 = await syncCaptures(db2, second.bridge, NOW);
  expect(result2).toEqual({ insertedTransactions: 0, changed: true });
  expect(await getAutoCapture(db2, 'c2')).toMatchObject({ status: 'pending', policy: 'auto' });
  expect(await listTransactions(db2, {})).toHaveLength(0);
  db2.close();
});

test('已确认或已忽略的捕获再次同步不会重复入账', async () => {
  const db = await setup();
  const low = cap('c1', { source: 'notification', channels: 'notification', confidence: 'low', policy: 'confirm', merchant: '美团' });
  const { bridge, setCaptures } = makeBridge([low]);
  await syncCaptures(db, bridge, NOW);
  await confirmPendingCapture(db, 'c1', 'exp-food', NOW);
  expect(await listTransactions(db, {})).toHaveLength(1);

  setCaptures([cap('c1', { updatedAtMs: T + 1000 })]);
  const result = await syncCaptures(db, bridge, NOW);
  expect(result.insertedTransactions).toBe(0);
  expect(await getAutoCapture(db, 'c1')).toMatchObject({ status: 'confirmed' });
  expect(await listTransactions(db, {})).toHaveLength(1);

  const low2 = cap('c2', { amountCents: 5000, source: 'notification', channels: 'notification', confidence: 'low', policy: 'confirm', merchant: '美团' });
  setCaptures([low2]);
  await syncCaptures(db, bridge, NOW);
  await dismissPendingCapture(db, 'c2');
  setCaptures([cap('c2', { amountCents: 5000, updatedAtMs: T + 2000 })]);
  const result2 = await syncCaptures(db, bridge, NOW);
  expect(result2.insertedTransactions).toBe(0);
  expect(await getAutoCapture(db, 'c2')).toMatchObject({ status: 'dismissed' });
  db.close();
});

test('clearDeviceAutoCaptures 清空镜像与原生队列，可选重置偏好', async () => {
  const db = await setup();
  await insertAutoCapture(db, {
    id: 'c1', source: 'notification', channels: 'notification', provider: 'wechat', confidence: 'low',
    policy: 'confirm', status: 'pending', direction: 'expense', amount_cents: 2850, merchant: '美团', occurred_at_ms: T,
    external_id: '', raw_text: '', transaction_ref: null, created_at_ms: T, updated_at_ms: T,
  });
  const { bridge, clearCaptures, resetPreferences } = makeBridge([]);
  await clearDeviceAutoCaptures(db, bridge, { resetPreferences: true });
  expect(await db.getAllAsync('SELECT id FROM auto_captures')).toEqual([]);
  expect(clearCaptures).toHaveBeenCalledTimes(1);
  expect(resetPreferences).toHaveBeenCalledTimes(1);

  await insertAutoCapture(db, {
    id: 'c2', source: 'notification', channels: 'notification', provider: 'wechat', confidence: 'low',
    policy: 'confirm', status: 'pending', direction: 'expense', amount_cents: 100, merchant: '', occurred_at_ms: T,
    external_id: '', raw_text: '', transaction_ref: null, created_at_ms: T, updated_at_ms: T,
  });
  await clearDeviceAutoCaptures(db, bridge);
  expect(clearCaptures).toHaveBeenCalledTimes(2);
  expect(resetPreferences).toHaveBeenCalledTimes(1);
  db.close();
});

test('原生不可用时同步安全返回且不抛错', async () => {
  const db = await setup();
  const result = await syncCaptures(db, createNativeBridge(null), NOW);
  expect(result).toEqual({ insertedTransactions: 0, changed: false });
  expect(await listTransactions(db, {})).toHaveLength(0);
  db.close();
});

test('清原生队列失败时不清镜像，避免误以为已清空', async () => {
  const db = await setup();
  await insertAutoCapture(db, {
    id: 'c1', source: 'notification', channels: 'notification', provider: 'wechat', confidence: 'low',
    policy: 'confirm', status: 'pending', direction: 'expense', amount_cents: 2850, merchant: '美团', occurred_at_ms: T,
    external_id: '', raw_text: '', transaction_ref: null, created_at_ms: T, updated_at_ms: T,
  });
  const { bridge, clearCaptures } = makeBridge([]);
  clearCaptures.mockRejectedValueOnce(new Error('native db locked'));
  await expect(clearDeviceAutoCaptures(db, bridge)).rejects.toThrow('native db locked');
  expect(await db.getAllAsync('SELECT id FROM auto_captures')).toHaveLength(1);
  db.close();
});

test('在途同步与清空/清空流水串行，旧捕获不会复活', async () => {
  const db = await setup();
  let release!: (captures: NativeCapture[]) => void;
  let markCalled!: () => void;
  const called = new Promise<void>((resolve) => {
    markCalled = resolve;
  });
  const gate = new Promise<NativeCapture[]>((resolve) => {
    release = resolve;
  });
  const clearCaptures = jest.fn(async () => {});
  const bridge: AutoBookkeepingBridge = {
    isAvailable: () => true,
    getStatus: async () => ({
      available: true,
      accessibilityEnabled: false,
      notificationListenerEnabled: false,
      smsPermissionGranted: false,
      channelPrefs: { accessibility: true, notification: true, sms: false },
    }),
    setChannel: async () => {},
    requestSmsPermission: async () => false,
    openSystemSettings: async () => {},
    getCaptures: () => {
      markCalled();
      return gate;
    },
    clearCaptures,
    resetPreferences: async () => {},
    onCapture: () => () => {},
  };

  const syncPromise = syncCaptures(db, bridge, NOW);
  await called;
  const cleanupPromise = clearDeviceAutoCaptures(db, bridge).then(() => clearTransactions(db));
  release([cap('c1')]);
  await syncPromise;
  await cleanupPromise;

  expect(await listTransactions(db, {})).toHaveLength(0);
  expect(await db.getAllAsync('SELECT id FROM auto_captures')).toEqual([]);
  expect(clearCaptures).toHaveBeenCalled();
  db.close();
});

test('clearNativeAutoCaptures 只清原生队列并可选重置偏好，不删镜像', async () => {
  const db = await setup();
  await insertAutoCapture(db, {
    id: 'c1', source: 'notification', channels: 'notification', provider: 'wechat', confidence: 'low',
    policy: 'confirm', status: 'pending', direction: 'expense', amount_cents: 2850, merchant: '美团', occurred_at_ms: T,
    external_id: '', raw_text: '', transaction_ref: null, created_at_ms: T, updated_at_ms: T,
  });
  const { bridge, clearCaptures, resetPreferences } = makeBridge([]);
  await clearNativeAutoCaptures(bridge, { resetPreferences: true });
  expect(await db.getAllAsync('SELECT id FROM auto_captures')).toHaveLength(1);
  expect(clearCaptures).toHaveBeenCalledTimes(1);
  expect(resetPreferences).toHaveBeenCalledTimes(1);
  db.close();
});

test('高置信收入自动入账并按红包/其他收入分类', async () => {
  const db = await setup();
  const { bridge } = makeBridge([
    cap('r1', { source: 'accessibility', direction: 'income', amountCents: 520, merchant: '红包', rawText: '红包 已领取 已存入零钱', confidence: 'high', policy: 'auto' }),
    cap('r2', { source: 'accessibility', direction: 'income', amountCents: 20000, merchant: '李四', rawText: '已收钱 来自 李四', confidence: 'high', policy: 'auto', occurredAtMs: T + 1000, createdAtMs: T + 1000 }),
  ]);
  const result = await syncCaptures(db, bridge, NOW);
  expect(result.insertedTransactions).toBe(2);
  const rows = await listTransactions(db, {});
  expect(rows.find((r) => r.note === '红包')).toMatchObject({ type: 'income', category_id: 'inc-redpacket', amount_cents: 520 });
  expect(rows.find((r) => r.note === '李四')).toMatchObject({ type: 'income', category_id: 'inc-other', amount_cents: 20000 });
  expect(await getAutoCapture(db, 'r1')).toMatchObject({ direction: 'income', status: 'imported' });
  db.close();
});

test('低置信收入进入待确认', async () => {
  const db = await setup();
  const { bridge } = makeBridge([
    cap('r1', { source: 'notification', channels: 'notification', direction: 'income', confidence: 'low', policy: 'confirm', merchant: '', rawText: '收款到账 ¥5.20' }),
  ]);
  const result = await syncCaptures(db, bridge, NOW);
  expect(result).toEqual({ insertedTransactions: 0, changed: true });
  expect(await getAutoCapture(db, 'r1')).toMatchObject({ status: 'pending', direction: 'income' });
  expect(await listTransactions(db, {})).toHaveLength(0);
  db.close();
});

test('同额同时间的收入与支出各自入账，不互判重复', async () => {
  const db = await setup();
  const { bridge } = makeBridge([
    cap('e1', { provider: 'wechat', direction: 'expense', amountCents: 520, merchant: '美团' }),
    cap('r1', { provider: 'wechat', direction: 'income', amountCents: 520, merchant: '红包', source: 'accessibility', occurredAtMs: T + 1000, createdAtMs: T + 1000 }),
  ]);
  const result = await syncCaptures(db, bridge, NOW);
  expect(result.insertedTransactions).toBe(2);
  const rows = await listTransactions(db, {});
  expect(rows.map((r) => r.type).sort()).toEqual(['expense', 'income']);
  db.close();
});
