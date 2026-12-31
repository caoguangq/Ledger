import { captureNote, isSamePayment } from '../lib/autoCapture';
import { toLocalDateString } from '../lib/dates';
import { newId } from '../lib/id';
import { insertTransaction } from './transactions';
import type {
  AutoCapture,
  CaptureConfidence,
  CaptureDirection,
  CapturePolicy,
  CaptureProvider,
  CaptureSource,
  CaptureStatus,
  DB,
} from './types';

export interface AutoCaptureSourcePatch {
  source: CaptureSource;
  channels: string;
  provider: CaptureProvider;
  confidence: CaptureConfidence;
  policy: CapturePolicy;
  direction: CaptureDirection;
  amount_cents: number;
  merchant: string;
  occurred_at_ms: number;
  external_id: string;
  raw_text: string;
  updated_at_ms: number;
}

export async function insertAutoCapture(db: DB, input: AutoCapture): Promise<void> {
  await db.runAsync(
    `INSERT INTO auto_captures (
       id, source, channels, provider, confidence, policy, status, direction, amount_cents, merchant,
       occurred_at_ms, external_id, raw_text, transaction_ref, created_at_ms, updated_at_ms
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.id, input.source, input.channels, input.provider, input.confidence, input.policy,
      input.status, input.direction, input.amount_cents, input.merchant, input.occurred_at_ms,
      input.external_id, input.raw_text, input.transaction_ref, input.created_at_ms, input.updated_at_ms,
    ],
  );
}

export async function updateAutoCaptureSource(
  db: DB,
  id: string,
  patch: AutoCaptureSourcePatch,
): Promise<void> {
  await db.runAsync(
    `UPDATE auto_captures
        SET source = ?, channels = ?, provider = ?, confidence = ?, policy = ?, direction = ?,
            amount_cents = ?, merchant = ?, occurred_at_ms = ?, external_id = ?,
            raw_text = ?, updated_at_ms = ?
      WHERE id = ?`,
    [
      patch.source, patch.channels, patch.provider, patch.confidence, patch.policy, patch.direction,
      patch.amount_cents, patch.merchant, patch.occurred_at_ms, patch.external_id,
      patch.raw_text, patch.updated_at_ms, id,
    ],
  );
}

export async function setAutoCaptureStatus(
  db: DB,
  id: string,
  status: CaptureStatus,
  transactionRef?: string | null,
): Promise<void> {
  if (transactionRef === undefined) {
    await db.runAsync('UPDATE auto_captures SET status = ? WHERE id = ?', [status, id]);
  } else {
    await db.runAsync('UPDATE auto_captures SET status = ?, transaction_ref = ? WHERE id = ?', [
      status,
      transactionRef,
      id,
    ]);
  }
}

export async function getAutoCapture(db: DB, id: string): Promise<AutoCapture | null> {
  return db.getFirstAsync<AutoCapture>('SELECT * FROM auto_captures WHERE id = ?', [id]);
}

export async function listAutoCaptures(db: DB, limit = 10): Promise<AutoCapture[]> {
  return db.getAllAsync<AutoCapture>(
    'SELECT * FROM auto_captures ORDER BY occurred_at_ms DESC, created_at_ms DESC LIMIT ?',
    [limit],
  );
}

export async function listPendingCaptures(db: DB): Promise<AutoCapture[]> {
  return db.getAllAsync<AutoCapture>(
    "SELECT * FROM auto_captures WHERE status = 'pending' ORDER BY occurred_at_ms DESC, created_at_ms DESC",
  );
}

export async function countPendingCaptures(db: DB): Promise<number> {
  const row = await db.getFirstAsync<{ count: number }>(
    "SELECT COUNT(*) AS count FROM auto_captures WHERE status = 'pending'",
  );
  return row?.count ?? 0;
}

export async function confirmPendingCapture(
  db: DB,
  id: string,
  categoryId: string,
  now: string,
): Promise<string> {
  let transactionId = '';
  await db.withExclusiveTransactionAsync(async (txn) => {
    const row = await getAutoCapture(txn, id);
    if (!row) throw new Error('记录不存在');
    if (row.status !== 'pending') throw new Error('这笔记录已处理');

    const confirmedRows = await txn.getAllAsync<AutoCapture>(
      "SELECT * FROM auto_captures WHERE status IN ('imported','confirmed') AND amount_cents = ?",
      [row.amount_cents],
    );
    const existing = confirmedRows.find((other) =>
      isSamePayment(
        {
          provider: other.provider,
          amountCents: other.amount_cents,
          occurredAtMs: other.occurred_at_ms,
          externalId: other.external_id,
          merchant: other.merchant,
          direction: other.direction,
        },
        {
          provider: row.provider,
          amountCents: row.amount_cents,
          occurredAtMs: row.occurred_at_ms,
          externalId: row.external_id,
          merchant: row.merchant,
          direction: row.direction,
        },
      ),
    );
    if (existing) {
      // 同笔付款已自动入账：把这条待确认标记为疑似重复，避免确认后多出一条流水。
      await txn.runAsync(
        "UPDATE auto_captures SET status = 'duplicate', transaction_ref = NULL WHERE id = ? AND status = 'pending'",
        [id],
      );
      return;
    }

    transactionId = newId();
    await insertTransaction(txn, {
      id: transactionId,
      type: row.direction,
      amount_cents: row.amount_cents,
      category_id: categoryId,
      note: captureNote(row.merchant, row.provider),
      occurred_at: toLocalDateString(new Date(row.occurred_at_ms)),
      now,
    });
    await txn.runAsync(
      "UPDATE auto_captures SET status = 'confirmed', transaction_ref = ? WHERE id = ? AND status = 'pending'",
      [transactionId, id],
    );
  });
  return transactionId;
}

export async function dismissPendingCapture(db: DB, id: string): Promise<void> {
  await db.runAsync("UPDATE auto_captures SET status = 'dismissed' WHERE id = ? AND status = 'pending'", [
    id,
  ]);
}

export async function clearAutoCaptures(db: DB): Promise<void> {
  await db.runAsync('DELETE FROM auto_captures');
}
