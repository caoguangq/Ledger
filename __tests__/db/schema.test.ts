import { migrate, SCHEMA_VERSION } from '../../src/db/schema';
import { listCategories, getCategory } from '../../src/db/categories';
import { makeTestDb } from '../helpers/sqlite';

test('迁移建表、种子分类并写版本号', async () => {
  const db = makeTestDb();
  await migrate(db);
  const tables = await db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table'");
  const names = tables.map((t) => t.name);
  expect(names).toEqual(expect.arrayContaining(['categories', 'transactions', 'settings', 'auto_captures']));

  const cats = await db.getAllAsync<{ type: string }>('SELECT type FROM categories');
  expect(cats.filter((c) => c.type === 'expense')).toHaveLength(12);
  expect(cats.filter((c) => c.type === 'income')).toHaveLength(5);

  const v = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  expect(v?.user_version).toBe(SCHEMA_VERSION);
  db.close();
});

test('重复迁移幂等', async () => {
  const db = makeTestDb();
  await migrate(db);
  await migrate(db);
  const cats = await db.getAllAsync('SELECT id FROM categories');
  expect(cats).toHaveLength(17);
  db.close();
});

test('v1 数据库升级到 v2 创建 auto_captures 且保留旧数据', async () => {
  const db = makeTestDb();
  await db.execAsync(`
    CREATE TABLE categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      icon TEXT NOT NULL,
      color TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('expense','income')),
      sort_order INTEGER NOT NULL,
      is_builtin INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE transactions (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK(type IN ('expense','income')),
      amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
      category_id TEXT NOT NULL REFERENCES categories(id),
      note TEXT NOT NULL DEFAULT '',
      occurred_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO categories VALUES ('exp-food','餐饮','🍜','#10B981','expense',1,1);
    INSERT INTO transactions VALUES ('old','expense',100,'exp-food','旧','2026-01-01','x','x');
    INSERT INTO settings VALUES ('k','v');
    PRAGMA user_version = 1;
  `);

  await migrate(db);

  const names = (await db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table'")).map((t) => t.name);
  expect(names).toEqual(expect.arrayContaining(['categories', 'transactions', 'settings', 'auto_captures']));
  expect((await db.getAllAsync<{ id: string }>('SELECT id FROM transactions')).map((r) => r.id)).toEqual(['old']);
  expect(await db.getFirstAsync<{ value: string }>("SELECT value FROM settings WHERE key='k'")).toEqual({ value: 'v' });
  const v = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  expect(v?.user_version).toBe(2);
  db.close();
});

test('分类查询按排序返回并可按类型过滤', async () => {
  const db = makeTestDb();
  await migrate(db);
  const expenses = await listCategories(db, 'expense');
  expect(expenses).toHaveLength(12);
  expect(expenses[0]).toMatchObject({ id: 'exp-food', name: '餐饮', type: 'expense', sort_order: 1 });
  expect((await listCategories(db, 'income'))[0].id).toBe('inc-salary');
  expect(await getCategory(db, 'nope')).toBeNull();
  expect((await getCategory(db, 'exp-food'))?.name).toBe('餐饮');
  db.close();
});
