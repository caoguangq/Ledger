/**
 * 数据库打开失败后必须能重试：失败的 promise 不能永久缓存。
 * 这里用假的 init 复现「第一次失败、第二次成功」。
 */
import { createDatabaseOpener } from '../../src/db/database';

test('首次打开失败后再次调用会重新尝试', async () => {
  let attempt = 0;
  const fakeInit = async () => {
    attempt += 1;
    if (attempt === 1) throw new Error('disk locked');
    return { ok: true } as never;
  };
  const open = createDatabaseOpener(fakeInit);

  await expect(open()).rejects.toThrow('disk locked');
  const db = await open();
  expect(db).toEqual({ ok: true });
  expect(attempt).toBe(2);
});

test('成功后复用同一个连接', async () => {
  let attempt = 0;
  const fakeInit = async () => {
    attempt += 1;
    return { id: attempt } as never;
  };
  const open = createDatabaseOpener(fakeInit);
  expect(await open()).toEqual({ id: 1 });
  expect(await open()).toEqual({ id: 1 });
  expect(attempt).toBe(1);
});
