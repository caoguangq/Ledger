import { lastNMonths } from '../lib/dates';
import type { CategoryTotal, DB, MonthTotals, TransactionWithCategory, TrendPoint, TxType } from './types';

export interface NewTransaction {
  id: string;
  type: TxType;
  amount_cents: number;
  category_id: string;
  note: string;
  occurred_at: string;
  now: string;
}

export interface TxFilter {
  keyword?: string;
  from?: string;
  to?: string;
  categoryIds?: string[];
  minCents?: number;
  maxCents?: number;
  type?: TxType;
}

const SELECT_WITH_CATEGORY = `
  SELECT
    t.id, t.type, t.amount_cents, t.category_id, t.note, t.occurred_at, t.created_at, t.updated_at,
    c.name AS category_name, c.icon AS category_icon, c.color AS category_color
  FROM transactions t
  JOIN categories c ON c.id = t.category_id
`;

export async function insertTransaction(db: DB, input: NewTransaction): Promise<void> {
  await db.runAsync(
    `INSERT INTO transactions (id, type, amount_cents, category_id, note, occurred_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [input.id, input.type, input.amount_cents, input.category_id, input.note, input.occurred_at, input.now, input.now],
  );
}

export async function updateTransaction(
  db: DB,
  id: string,
  patch: Omit<NewTransaction, 'id'>,
): Promise<void> {
  await db.runAsync(
    `UPDATE transactions
        SET type = ?, amount_cents = ?, category_id = ?, note = ?, occurred_at = ?, updated_at = ?
      WHERE id = ?`,
    [patch.type, patch.amount_cents, patch.category_id, patch.note, patch.occurred_at, patch.now, id],
  );
}

export async function deleteTransaction(db: DB, id: string): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync(
      "UPDATE auto_captures SET status = 'dismissed', transaction_ref = NULL WHERE transaction_ref = ?",
      [id],
    );
    await txn.runAsync('DELETE FROM transactions WHERE id = ?', [id]);
  });
}

export async function getTransaction(db: DB, id: string): Promise<TransactionWithCategory | null> {
  return db.getFirstAsync<TransactionWithCategory>(`${SELECT_WITH_CATEGORY} WHERE t.id = ?`, [id]);
}

export async function listTransactions(db: DB, filter: TxFilter): Promise<TransactionWithCategory[]> {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filter.keyword) {
    const like = `%${filter.keyword}%`;
    clauses.push('(t.note LIKE ? OR c.name LIKE ?)');
    params.push(like, like);
  }
  if (filter.from) {
    clauses.push('t.occurred_at >= ?');
    params.push(filter.from);
  }
  if (filter.to) {
    clauses.push('t.occurred_at <= ?');
    params.push(filter.to);
  }
  if (filter.type) {
    clauses.push('t.type = ?');
    params.push(filter.type);
  }
  if (filter.categoryIds && filter.categoryIds.length > 0) {
    clauses.push(`t.category_id IN (${filter.categoryIds.map(() => '?').join(',')})`);
    params.push(...filter.categoryIds);
  }
  if (typeof filter.minCents === 'number') {
    clauses.push('t.amount_cents >= ?');
    params.push(filter.minCents);
  }
  if (typeof filter.maxCents === 'number') {
    clauses.push('t.amount_cents <= ?');
    params.push(filter.maxCents);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  return db.getAllAsync<TransactionWithCategory>(
    `${SELECT_WITH_CATEGORY} ${where} ORDER BY t.occurred_at DESC, t.created_at DESC`,
    params,
  );
}

export async function getMonthTotals(db: DB, month: string): Promise<MonthTotals> {
  const rows = await db.getAllAsync<{ type: TxType; total: number }>(
    'SELECT type, SUM(amount_cents) AS total FROM transactions WHERE occurred_at LIKE ? GROUP BY type',
    [`${month}%`],
  );
  const totals: MonthTotals = { expense_cents: 0, income_cents: 0 };
  for (const row of rows) {
    if (row.type === 'expense') totals.expense_cents = row.total ?? 0;
    if (row.type === 'income') totals.income_cents = row.total ?? 0;
  }
  return totals;
}

export async function getCategoryTotals(
  db: DB,
  month: string,
  type: TxType,
): Promise<CategoryTotal[]> {
  return db.getAllAsync<CategoryTotal>(
    `SELECT c.id AS category_id, c.name, c.icon, c.color, SUM(t.amount_cents) AS total_cents
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
      WHERE t.type = ? AND t.occurred_at LIKE ?
      GROUP BY c.id, c.name, c.icon, c.color
      ORDER BY total_cents DESC, c.name ASC`,
    [type, `${month}%`],
  );
}

export async function getMonthlyTrend(
  db: DB,
  endMonth: string,
  months: number,
): Promise<TrendPoint[]> {
  const monthKeys = lastNMonths(endMonth, months);
  if (monthKeys.length === 0) return [];

  const rows = await db.getAllAsync<{ month: string; type: TxType; total: number }>(
    `SELECT substr(occurred_at, 1, 7) AS month, type, SUM(amount_cents) AS total
       FROM transactions
      WHERE occurred_at >= ?
      GROUP BY month, type`,
    [`${monthKeys[0]}-01`],
  );

  const map = new Map<string, TrendPoint>(
    monthKeys.map((m) => [m, { month: m, expense_cents: 0, income_cents: 0 }]),
  );
  for (const row of rows) {
    const point = map.get(row.month);
    if (!point) continue;
    if (row.type === 'expense') point.expense_cents = row.total ?? 0;
    if (row.type === 'income') point.income_cents = row.total ?? 0;
  }
  return monthKeys.map((m) => map.get(m)!);
}
