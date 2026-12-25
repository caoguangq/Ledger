import type { BackupData } from '../lib/backup';
import { seedCategories } from './schema';
import type { DB } from './types';

async function insertCategories(db: DB, data: BackupData): Promise<void> {
  for (const c of data.categories) {
    await db.runAsync(
      'INSERT INTO categories (id, name, icon, color, type, sort_order, is_builtin) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [c.id, c.name, c.icon, c.color, c.type, c.sort_order, c.is_builtin],
    );
  }
}

async function insertTransactions(db: DB, data: BackupData): Promise<void> {
  for (const t of data.transactions) {
    await db.runAsync(
      `INSERT INTO transactions (id, type, amount_cents, category_id, note, occurred_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [t.id, t.type, t.amount_cents, t.category_id, t.note, t.occurred_at, t.created_at, t.updated_at],
    );
  }
}

async function insertSettings(db: DB, settings: Record<string, string>): Promise<void> {
  for (const [key, value] of Object.entries(settings)) {
    await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, value]);
  }
}

/** 用备份整体覆盖本地数据；任一步失败则整体回滚，原数据不变。 */
export async function restoreBackup(db: DB, data: BackupData): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync('DELETE FROM auto_captures');
    await txn.runAsync('DELETE FROM transactions');
    await txn.runAsync('DELETE FROM categories');
    await txn.runAsync('DELETE FROM settings');
    await insertCategories(txn, data);
    await insertTransactions(txn, data);
    await insertSettings(txn, data.settings);
  });
}

/** 只清空流水，保留分类与设置。 */
export async function clearTransactions(db: DB): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync('DELETE FROM auto_captures');
    await txn.runAsync('DELETE FROM transactions');
  });
}

/** 清空全部数据并重新写入种子分类。 */
export async function factoryReset(db: DB): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync('DELETE FROM auto_captures');
    await txn.runAsync('DELETE FROM transactions');
    await txn.runAsync('DELETE FROM categories');
    await txn.runAsync('DELETE FROM settings');
    await seedCategories(txn);
  });
}
