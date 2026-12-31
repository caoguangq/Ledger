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

test('v1 数据库升级到最新版本创建 auto_captures 且保留旧数据', async () => {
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
  expect(v?.user_version).toBe(SCHEMA_VERSION);
  db.close();
});

test('v2 升级到 v3 只把未手动改过的自动入账流水归到其他', async () => {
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
    CREATE TABLE auto_captures (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      channels TEXT NOT NULL,
      provider TEXT NOT NULL,
      confidence TEXT NOT NULL CHECK(confidence IN ('high','low')),
      policy TEXT NOT NULL CHECK(policy IN ('auto','confirm')),
      status TEXT NOT NULL CHECK(status IN ('pending','imported','confirmed','dismissed','duplicate')),
      amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
      merchant TEXT NOT NULL DEFAULT '',
      occurred_at_ms INTEGER NOT NULL,
      external_id TEXT NOT NULL DEFAULT '',
      raw_text TEXT NOT NULL DEFAULT '',
      transaction_ref TEXT,
      created_at_ms INTEGER NOT NULL,
      updated_at_ms INTEGER NOT NULL
    );
    INSERT INTO categories VALUES ('exp-food','餐饮','🍜','#10B981','expense',1,1);
    INSERT INTO categories VALUES ('exp-other','其他','⋯','#94A3B8','expense',12,1);
    INSERT INTO transactions VALUES ('auto','expense',2390,'exp-food','美团','2026-12-26','x','x');
    INSERT INTO transactions VALUES ('edited','expense',1000,'exp-food','手动改过','2026-12-26','x','y');
    INSERT INTO transactions VALUES ('confirmed','expense',500,'exp-food','确认过','2026-12-26','x','x');
    INSERT INTO transactions VALUES ('manual','expense',500,'exp-food','手动','2026-12-26','x','x');
    INSERT INTO auto_captures VALUES ('c1','accessibility','accessibility','wechat','high','auto','imported',2390,'美团',1,'','','auto',1,1);
    INSERT INTO auto_captures VALUES ('c2','accessibility','accessibility','wechat','high','auto','imported',1000,'美团',1,'','','edited',1,1);
    INSERT INTO auto_captures VALUES ('c3','accessibility','accessibility','wechat','high','auto','confirmed',500,'美团',1,'','','confirmed',1,1);
    PRAGMA user_version = 2;
  `);

  await migrate(db);

  const rows = await db.getAllAsync<{ id: string; category_id: string }>('SELECT id, category_id FROM transactions ORDER BY id');
  expect(rows).toEqual([
    { id: 'auto', category_id: 'exp-other' },
    { id: 'confirmed', category_id: 'exp-food' },
    { id: 'edited', category_id: 'exp-food' },
    { id: 'manual', category_id: 'exp-food' },
  ]);
  db.close();
});

test('v3 升级到 v4 给旧 auto_captures 补默认 direction=expense', async () => {
  const db = makeTestDb();
  await db.execAsync(`
    CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT NOT NULL, color TEXT NOT NULL, type TEXT NOT NULL, sort_order INTEGER NOT NULL, is_builtin INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE transactions (id TEXT PRIMARY KEY, type TEXT NOT NULL, amount_cents INTEGER NOT NULL, category_id TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', occurred_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE auto_captures (
      id TEXT PRIMARY KEY, source TEXT NOT NULL, channels TEXT NOT NULL, provider TEXT NOT NULL,
      confidence TEXT NOT NULL, policy TEXT NOT NULL, status TEXT NOT NULL, amount_cents INTEGER NOT NULL,
      merchant TEXT NOT NULL DEFAULT '', occurred_at_ms INTEGER NOT NULL, external_id TEXT NOT NULL DEFAULT '',
      raw_text TEXT NOT NULL DEFAULT '', transaction_ref TEXT, created_at_ms INTEGER NOT NULL, updated_at_ms INTEGER NOT NULL
    );
    INSERT INTO auto_captures VALUES ('c1','accessibility','accessibility','wechat','high','auto','imported',2850,'美团',1,'','','tx',1,1);
    PRAGMA user_version = 3;
  `);

  await migrate(db);

  expect(await db.getFirstAsync<{ direction: string }>("SELECT direction FROM auto_captures WHERE id='c1'")).toEqual({ direction: 'expense' });
  await db.runAsync(
    "INSERT INTO auto_captures (id, source, channels, provider, confidence, policy, status, amount_cents, merchant, occurred_at_ms, external_id, raw_text, transaction_ref, created_at_ms, updated_at_ms, direction) VALUES ('c2','notification','notification','wechat','low','confirm','pending',520,'',2,'','',NULL,2,2,'income')",
  );
  expect(await db.getFirstAsync<{ direction: string }>("SELECT direction FROM auto_captures WHERE id='c2'")).toEqual({ direction: 'income' });
  const v = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  expect(v?.user_version).toBe(SCHEMA_VERSION);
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
