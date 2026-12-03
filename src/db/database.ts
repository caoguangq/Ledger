import * as SQLite from 'expo-sqlite';

import { migrate } from './schema';
import type { DB } from './types';

const DATABASE_NAME = 'jizhang.db';

let cached: Promise<DB> | null = null;

async function init(): Promise<DB> {
  const raw = await SQLite.openDatabaseAsync(DATABASE_NAME);
  // 适配 DB 接口：expo-sqlite 的方法签名是兼容超集，这里只做类型转换。
  const db = raw as unknown as DB;
  await db.execAsync('PRAGMA journal_mode = WAL');
  await db.execAsync('PRAGMA foreign_keys = ON');
  await migrate(db);
  return db;
}

/** 打开（并缓存）应用数据库，首次调用会完成迁移与种子分类。 */
export function openDatabase(): Promise<DB> {
  if (!cached) cached = init();
  return cached;
}
