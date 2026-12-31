jest.mock('expo', () => ({
  requireOptionalNativeModule: jest.fn(() => null),
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => require('node:crypto').randomUUID(),
}));

import { migrate } from '../../src/db/schema';
import { confirmPendingCapture, insertAutoCapture } from '../../src/db/autoCaptures';
import { deleteTransaction } from '../../src/db/transactions';
import { clearTransactions, factoryReset, restoreBackup } from '../../src/db/restore';
import { syncCaptures } from '../../src/autoBookkeeping/sync';
import type { AutoBookkeepingBridge, NativeCapture } from '../../src/autoBookkeeping/types';
import type { AutoCapture, DB } from '../../src/db/types';
import { makeTestDb } from '../helpers/sqlite';

const T = new Date(2026, 11, 25, 14, 20).getTime();
const NOW = '2026-12-25T10:00:00Z';

function captureRow(): AutoCapture {
  return {
    id: 'cap-1', source: 'notification', channels: 'notification', provider: 'wechat', confidence: 'low',
    policy: 'confirm', status: 'pending', direction: 'expense', amount_cents: 2850, merchant: '美团', occurred_at_ms: T,
    external_id: '', raw_text: '', transaction_ref: null, created_at_ms: T, updated_at_ms: T,
  };
}

function nativeHigh(): NativeCapture {
  return {
    id: 'sync-1', source: 'accessibility', channels: 'accessibility', provider: 'wechat', confidence: 'high',
    policy: 'auto', direction: 'expense', amountCents: 2850, merchant: '美团', occurredAtMs: T, externalId: '', rawText: '',
    createdAtMs: T, updatedAtMs: T,
  };
}

function bridgeFor(captures: NativeCapture[]): AutoBookkeepingBridge {
  return {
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
    getCaptures: async () => captures,
    clearCaptures: async () => {},
    resetPreferences: async () => {},
    onCapture: () => () => {},
  };
}

test('自动记账相关的所有写事务都使用独占事务', async () => {
  const base = makeTestDb();
  let exclusiveCalls = 0;
  const guarded: DB = {
    ...base,
    withTransactionAsync: async () => {
      throw new Error('non-exclusive transaction used');
    },
    withExclusiveTransactionAsync: async (fn) => {
      exclusiveCalls += 1;
      await base.withExclusiveTransactionAsync(fn);
    },
  };

  await migrate(guarded);
  await insertAutoCapture(guarded, captureRow());
  const txId = await confirmPendingCapture(guarded, 'cap-1', 'exp-food', NOW);
  await deleteTransaction(guarded, txId);
  await syncCaptures(guarded, bridgeFor([nativeHigh()]), NOW);
  await restoreBackup(guarded, {
    schema_version: 2,
    exported_at: 'x',
    categories: [
      { id: 'exp-food', name: '餐饮', icon: '🍜', color: '#10B981', type: 'expense', sort_order: 1, is_builtin: 1 },
    ],
    transactions: [],
    settings: {},
  });
  await clearTransactions(guarded);
  await factoryReset(guarded);

  expect(exclusiveCalls).toBeGreaterThanOrEqual(7);
  base.close();
});
