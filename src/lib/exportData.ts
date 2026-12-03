import type { TransactionWithCategory } from '../db/types';
import type { CsvRow } from './csv';

/** 流水 → CSV 行（顺序与输入一致）。 */
export function toCsvRows(txs: TransactionWithCategory[]): CsvRow[] {
  return txs.map((tx) => ({
    date: tx.occurred_at,
    type: tx.type,
    category: tx.category_name,
    amount_cents: tx.amount_cents,
    note: tx.note,
  }));
}
