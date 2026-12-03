import * as SQLite from 'expo-sqlite';

import { migrate } from './schema';
import type { DB } from './types';

const DATABASE_NAME = 'jizhang.db';

/**
 * 把「只初始化一次」的语义抽出来，便于测试失败重试：
 * 成功时缓存连接；失败时必须清掉缓存，否则用户点「重试」会永远拿回同一个失败的 promise。
 */
export function createDatabaseOpener(init: () => Promise<DB>): () => Promise<DB> {
  let cached: Promise<DB> | null = null;
  return () => {
    if (cached) return cached;
    const pending = init();
    cached = pending;
    pending.catch(() => {
      if (cached === pending) cached = null;
    });
    return pending;
  };
}

async function init(): Promise<DB> {
  const raw = await SQLite.openDatabaseAsync(DATABASE_NAME);
  const db = raw as unknown as DB;
  await db.execAsync('PRAGMA journal_mode = WAL');
  await db.execAsync('PRAGMA foreign_keys = ON');
  await migrate(db);
  return db;
}

/** 打开（并缓存）应用数据库，首次调用会完成迁移与种子分类。 */
export const openDatabase = createDatabaseOpener(init);
