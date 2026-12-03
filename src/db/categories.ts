import type { Category, DB, TxType } from './types';

const COLUMNS = 'id, name, icon, color, type, sort_order, is_builtin';

export async function listCategories(db: DB, type: TxType): Promise<Category[]> {
  return db.getAllAsync<Category>(
    `SELECT ${COLUMNS} FROM categories WHERE type = ? ORDER BY sort_order ASC`,
    [type],
  );
}

export async function listAllCategories(db: DB): Promise<Category[]> {
  return db.getAllAsync<Category>(
    `SELECT ${COLUMNS} FROM categories ORDER BY type ASC, sort_order ASC`,
  );
}

export async function getCategory(db: DB, id: string): Promise<Category | null> {
  return db.getFirstAsync<Category>(`SELECT ${COLUMNS} FROM categories WHERE id = ?`, [id]);
}
