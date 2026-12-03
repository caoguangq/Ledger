import { migrate, SCHEMA_VERSION } from '../../src/db/schema';
import { listCategories, getCategory } from '../../src/db/categories';
import { makeTestDb } from '../helpers/sqlite';

test('迁移建表、种子分类并写版本号', async () => {
  const db = makeTestDb();
  await migrate(db);
  const tables = await db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table'");
  const names = tables.map((t) => t.name);
  expect(names).toEqual(expect.arrayContaining(['categories', 'transactions', 'settings']));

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
