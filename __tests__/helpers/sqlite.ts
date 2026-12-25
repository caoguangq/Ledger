import { DatabaseSync } from 'node:sqlite';

import type { DB } from '../../src/db/types';

type Params = readonly unknown[];

/** 用 Node 内置 node:sqlite 模拟 expo-sqlite 的异步接口，供 DAO 单测使用。 */
export function makeTestDb(): DB & { close(): void } {
  const raw = new DatabaseSync(':memory:');
  let dbRef: DB;
  const db: DB = {
    async execAsync(sql) {
      raw.exec(sql);
    },
    async runAsync(sql, params: Params = []) {
      const r = raw.prepare(sql).run(...(params as never[]));
      return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
    },
    async getAllAsync<T>(sql: string, params: Params = []) {
      return raw.prepare(sql).all(...(params as never[])) as T[];
    },
    async getFirstAsync<T>(sql: string, params: Params = []) {
      return ((raw.prepare(sql).get(...(params as never[])) as T) ?? null) as T | null;
    },
    async withTransactionAsync(fn) {
      raw.exec('BEGIN');
      try {
        await fn();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
    async withExclusiveTransactionAsync(fn) {
      raw.exec('BEGIN IMMEDIATE');
      try {
        await fn(dbRef);
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
  dbRef = db;
  return Object.assign(db, { close: () => raw.close() });
}
