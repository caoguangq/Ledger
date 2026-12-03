export type TxType = 'expense' | 'income';

export interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
  type: TxType;
  sort_order: number;
  is_builtin: number;
}

export interface Transaction {
  id: string;
  type: TxType;
  amount_cents: number;
  category_id: string;
  note: string;
  occurred_at: string;
  created_at: string;
  updated_at: string;
}

export interface TransactionWithCategory extends Transaction {
  category_name: string;
  category_icon: string;
  category_color: string;
}

/** 数据库最小接口：expo-sqlite 与测试适配器都实现它。 */
export interface DB {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: unknown[]): Promise<{ changes: number; lastInsertRowId: number }>;
  getAllAsync<T>(sql: string, params?: unknown[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, params?: unknown[]): Promise<T | null>;
  withTransactionAsync(fn: () => Promise<void>): Promise<void>;
}

export interface MonthTotals {
  expense_cents: number;
  income_cents: number;
}

export interface CategoryTotal {
  category_id: string;
  name: string;
  icon: string;
  color: string;
  total_cents: number;
}

export interface TrendPoint {
  month: string;
  expense_cents: number;
  income_cents: number;
}
