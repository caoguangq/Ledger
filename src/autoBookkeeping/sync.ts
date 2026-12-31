import { clearAutoCaptures, getAutoCapture, insertAutoCapture, listAutoCaptures, setAutoCaptureStatus, updateAutoCaptureSource } from '../db/autoCaptures';
import { listCategories } from '../db/categories';
import { insertTransaction } from '../db/transactions';
import type { AutoCapture, CapturePolicy, DB } from '../db/types';
import { toLocalDateString } from '../lib/dates';
import { newId } from '../lib/id';
import { captureNote, isSamePayment, suggestCategoryId } from '../lib/autoCapture';
import type { PaymentIdentity } from '../lib/autoCapture';
import { autoBookkeepingNative } from './native';
import type { AutoBookkeepingBridge, NativeCapture } from './types';

export interface SyncResult {
  insertedTransactions: number;
  changed: boolean;
}

const MATCH_WINDOW_MS = 120_000;

let syncChain: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = syncChain.then(task);
  syncChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function syncCaptures(
  db: DB,
  bridge: AutoBookkeepingBridge = autoBookkeepingNative,
  now = new Date().toISOString(),
): Promise<SyncResult> {
  return enqueue(() => runSync(db, bridge, now));
}

async function runSync(
  db: DB,
  bridge: AutoBookkeepingBridge,
  now: string,
): Promise<SyncResult> {
  if (!bridge.isAvailable()) return { insertedTransactions: 0, changed: false };
  const captures = await bridge.getCaptures();
  const sorted = [...captures].sort((a, b) => a.createdAtMs - b.createdAtMs);
  let insertedTransactions = 0;
  let changed = false;

  for (const capture of sorted) {
    try {
      const outcome = await processCapture(db, capture, now);
      insertedTransactions += outcome.insertedTransactions;
      if (outcome.changed) changed = true;
    } catch (error) {
      // 单条失败不能阻塞后续 capture 的同步。
      console.warn('自动记账同步失败', capture.id, error);
    }
  }

  return { insertedTransactions, changed };
}

function toIdentity(capture: Pick<AutoCapture, 'provider' | 'amount_cents' | 'occurred_at_ms' | 'external_id' | 'merchant' | 'direction'>): PaymentIdentity {
  return {
    provider: capture.provider,
    amountCents: capture.amount_cents,
    occurredAtMs: capture.occurred_at_ms,
    externalId: capture.external_id,
    merchant: capture.merchant,
    direction: capture.direction,
  };
}

function toIncomingIdentity(capture: NativeCapture): PaymentIdentity {
  return {
    provider: capture.provider,
    amountCents: capture.amountCents,
    occurredAtMs: capture.occurredAtMs,
    externalId: capture.externalId,
    merchant: capture.merchant,
    direction: capture.direction,
  };
}

async function findDuplicate(db: DB, capture: NativeCapture): Promise<AutoCapture | null> {
  const rows = await listAutoCaptures(db, 500);
  const incoming = toIncomingIdentity(capture);
  for (const row of rows) {
    if (row.id === capture.id) continue;
    if (row.status !== 'imported' && row.status !== 'confirmed') continue;
    if (row.amount_cents !== capture.amountCents) continue;
    if (Math.abs(row.occurred_at_ms - capture.occurredAtMs) > MATCH_WINDOW_MS) continue;
    if (isSamePayment(toIdentity(row), incoming)) return row;
  }
  return null;
}

async function pickCategoryId(db: DB, capture: NativeCapture): Promise<string | null> {
  const type = capture.direction;
  const categories = await listCategories(db, type);
  if (categories.length === 0) return null;
  const suggested = suggestCategoryId(capture.merchant, capture.rawText, capture.direction);
  if (categories.some((c) => c.id === suggested)) return suggested;
  const fallback = type === 'income' ? 'inc-other' : 'exp-other';
  if (categories.some((c) => c.id === fallback)) return fallback;
  return categories[0].id;
}

function mirrorRow(capture: NativeCapture, status: AutoCapture['status'], transactionRef: string | null): AutoCapture {
  return {
    id: capture.id,
    source: capture.source,
    channels: capture.channels,
    provider: capture.provider,
    confidence: capture.confidence,
    policy: capture.policy,
    status,
    direction: capture.direction,
    amount_cents: capture.amountCents,
    merchant: capture.merchant,
    occurred_at_ms: capture.occurredAtMs,
    external_id: capture.externalId,
    raw_text: capture.rawText.slice(0, 500),
    transaction_ref: transactionRef,
    created_at_ms: capture.createdAtMs,
    updated_at_ms: capture.updatedAtMs,
  };
}

function sourceChanged(existing: AutoCapture, capture: NativeCapture): boolean {
  return (
    existing.source !== capture.source ||
    existing.channels !== capture.channels ||
    existing.provider !== capture.provider ||
    existing.confidence !== capture.confidence ||
    existing.policy !== capture.policy ||
    existing.direction !== capture.direction ||
    existing.amount_cents !== capture.amountCents ||
    existing.merchant !== capture.merchant ||
    existing.occurred_at_ms !== capture.occurredAtMs ||
    existing.external_id !== capture.externalId ||
    existing.raw_text !== capture.rawText.slice(0, 500) ||
    existing.updated_at_ms !== capture.updatedAtMs
  );
}

async function insertAutoTransaction(
  db: DB,
  capture: NativeCapture,
  categoryId: string,
  now: string,
): Promise<string> {
  const transactionId = newId();
  await insertTransaction(db, {
    id: transactionId,
    type: capture.direction,
    amount_cents: capture.amountCents,
    category_id: categoryId,
    note: captureNote(capture.merchant, capture.provider),
    occurred_at: toLocalDateString(new Date(capture.occurredAtMs)),
    now,
  });
  return transactionId;
}

async function applyCapture(db: DB, capture: NativeCapture, now: string): Promise<SyncResult> {
  const existing = await getAutoCapture(db, capture.id);

  if (!existing) {
    const duplicate = await findDuplicate(db, capture);
    if (duplicate) {
      await insertAutoCapture(db, mirrorRow(capture, 'duplicate', null));
      return { insertedTransactions: 0, changed: true };
    }

    if (capture.policy === 'auto') {
      const categoryId = await pickCategoryId(db, capture);
      if (!categoryId) {
        await insertAutoCapture(db, mirrorRow(capture, 'pending', null));
        return { insertedTransactions: 0, changed: true };
      }
      const transactionId = await insertAutoTransaction(db, capture, categoryId, now);
      await insertAutoCapture(db, mirrorRow(capture, 'imported', transactionId));
      return { insertedTransactions: 1, changed: true };
    }

    await insertAutoCapture(db, mirrorRow(capture, 'pending', null));
    return { insertedTransactions: 0, changed: true };
  }

  let changed = false;
  if (sourceChanged(existing, capture)) {
    await updateAutoCaptureSource(db, capture.id, {
      source: capture.source,
      channels: capture.channels,
      provider: capture.provider,
      confidence: capture.confidence,
      policy: capture.policy as CapturePolicy,
      direction: capture.direction,
      amount_cents: capture.amountCents,
      merchant: capture.merchant,
      occurred_at_ms: capture.occurredAtMs,
      external_id: capture.externalId,
      raw_text: capture.rawText.slice(0, 500),
      updated_at_ms: capture.updatedAtMs,
    });
    changed = true;
  }

  if (existing.status === 'pending' && capture.policy === 'auto') {
    const duplicate = await findDuplicate(db, capture);
    if (duplicate) {
      await setAutoCaptureStatus(db, capture.id, 'duplicate', null);
      return { insertedTransactions: 0, changed: true };
    }
    const categoryId = await pickCategoryId(db, capture);
    if (!categoryId) {
      return { insertedTransactions: 0, changed };
    }
    const transactionId = await insertAutoTransaction(db, capture, categoryId, now);
    await setAutoCaptureStatus(db, capture.id, 'imported', transactionId);
    return { insertedTransactions: 1, changed: true };
  }

  return { insertedTransactions: 0, changed };
}

async function processCapture(db: DB, capture: NativeCapture, now: string): Promise<SyncResult> {
  let result: SyncResult = { insertedTransactions: 0, changed: false };
  await db.withExclusiveTransactionAsync(async (txn) => {
    result = await applyCapture(txn, capture, now);
  });
  return result;
}

/** 只清理原生队列（可同时重置偏好），排队在所有同步之后执行。 */
export function clearNativeAutoCaptures(
  bridge: AutoBookkeepingBridge = autoBookkeepingNative,
  options: { resetPreferences?: boolean } = {},
): Promise<void> {
  return enqueue(async () => {
    await bridge.clearCaptures();
    if (options.resetPreferences) await bridge.resetPreferences();
  });
}

/** 清理原生队列与镜像表；先清原生，原生失败时镜像保持不变。 */
export function clearDeviceAutoCaptures(
  db: DB,
  bridge: AutoBookkeepingBridge = autoBookkeepingNative,
  options: { resetPreferences?: boolean } = {},
): Promise<void> {
  return enqueue(async () => {
    await bridge.clearCaptures();
    if (options.resetPreferences) await bridge.resetPreferences();
    await clearAutoCaptures(db);
  });
}
