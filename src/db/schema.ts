import type { Category, DB, TxType } from './types';

export const SCHEMA_VERSION = 4;

const EXPENSE_SEED: [string, string, string, string][] = [
  ['exp-food', '餐饮', '🍜', '#10B981'],
  ['exp-transport', '交通', '🚇', '#3B82F6'],
  ['exp-shopping', '购物', '🛍', '#F59E0B'],
  ['exp-daily', '日用', '🧴', '#8B5CF6'],
  ['exp-housing', '居住', '🏠', '#0EA5E9'],
  ['exp-fun', '娱乐', '🎮', '#EC4899'],
  ['exp-medical', '医疗', '💊', '#EF4444'],
  ['exp-education', '教育', '📚', '#6366F1'],
  ['exp-gift', '人情', '🎁', '#F97316'],
  ['exp-travel', '旅行', '✈️', '#14B8A6'],
  ['exp-phone', '通讯', '📱', '#64748B'],
  ['exp-other', '其他', '⋯', '#94A3B8'],
];

const INCOME_SEED: [string, string, string, string][] = [
  ['inc-salary', '工资', '💰', '#059669'],
  ['inc-bonus', '奖金', '🏆', '#D97706'],
  ['inc-invest', '理财', '📈', '#0D9488'],
  ['inc-redpacket', '红包', '🧧', '#DC2626'],
  ['inc-other', '其他收入', '➕', '#64748B'],
];

function toCategories(seed: [string, string, string, string][], type: TxType): Category[] {
  return seed.map(([id, name, icon, color], i) => ({
    id,
    name,
    icon,
    color,
    type,
    sort_order: i + 1,
    is_builtin: 1,
  }));
}

export const EXPENSE_CATEGORIES: Category[] = toCategories(EXPENSE_SEED, 'expense');
export const INCOME_CATEGORIES: Category[] = toCategories(INCOME_SEED, 'income');
export const ALL_CATEGORIES: Category[] = [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES];

/** 写入种子分类（不清空已有数据），供首次迁移与恢复出厂复用。 */
export async function seedCategories(db: DB): Promise<void> {
  for (const c of ALL_CATEGORIES) {
    await db.runAsync(
      'INSERT OR IGNORE INTO categories (id, name, icon, color, type, sort_order, is_builtin) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [c.id, c.name, c.icon, c.color, c.type, c.sort_order, c.is_builtin],
    );
  }
}

const CREATE_TABLES = `
CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT NOT NULL,
  color TEXT NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('expense','income')),
  sort_order INTEGER NOT NULL,
  is_builtin INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK(type IN ('expense','income')),
  amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
  category_id TEXT NOT NULL REFERENCES categories(id),
  note TEXT NOT NULL DEFAULT '',
  occurred_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(occurred_at);
CREATE INDEX IF NOT EXISTS idx_tx_cat ON transactions(category_id);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

const CREATE_AUTO_CAPTURES = `
CREATE TABLE IF NOT EXISTS auto_captures (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  channels TEXT NOT NULL,
  provider TEXT NOT NULL,
  confidence TEXT NOT NULL CHECK(confidence IN ('high','low')),
  policy TEXT NOT NULL CHECK(policy IN ('auto','confirm')),
  status TEXT NOT NULL CHECK(status IN ('pending','imported','confirmed','dismissed','duplicate')),
  direction TEXT NOT NULL DEFAULT 'expense' CHECK(direction IN ('expense','income')),
  amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
  merchant TEXT NOT NULL DEFAULT '',
  occurred_at_ms INTEGER NOT NULL,
  external_id TEXT NOT NULL DEFAULT '',
  raw_text TEXT NOT NULL DEFAULT '',
  transaction_ref TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_auto_captures_status ON auto_captures(status);
CREATE INDEX IF NOT EXISTS idx_auto_captures_time ON auto_captures(occurred_at_ms);
`;

async function getUserVersion(db: DB): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  return row?.user_version ?? 0;
}

export async function migrate(db: DB): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON');
  const version = await getUserVersion(db);
  if (version >= SCHEMA_VERSION) return;

  await db.withExclusiveTransactionAsync(async (txn) => {
    if (version < 1) {
      await txn.execAsync(CREATE_TABLES);
      await seedCategories(txn);
    }
    if (version < 2) {
      await txn.execAsync(CREATE_AUTO_CAPTURES);
    }
    if (version < 3) {
      await txn.runAsync(
        `UPDATE transactions
            SET category_id = 'exp-other', updated_at = ?
          WHERE updated_at = created_at
            AND id IN (
              SELECT transaction_ref FROM auto_captures
               WHERE status = 'imported' AND transaction_ref IS NOT NULL
            )
            AND EXISTS (SELECT 1 FROM categories WHERE id = 'exp-other')`,
        [new Date().toISOString()],
      );
    }
    if (version >= 2 && version < 4) {
      // v2 之前建的 auto_captures 没有 direction 列；新库（version < 2）建表时已包含该列。
      await txn.execAsync(
        "ALTER TABLE auto_captures ADD COLUMN direction TEXT NOT NULL DEFAULT 'expense' CHECK(direction IN ('expense','income'))",
      );
    }
    await txn.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  });
}
