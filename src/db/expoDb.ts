import { randomUUID } from 'expo-crypto';
import { openDatabaseSync, type SQLiteBindValue } from 'expo-sqlite';
import type { Db } from './db';
import { migrate } from './migrations';
import { createRepo } from './repo';

export function openExpoDb(name = 'ghoraghuri.db'): Db {
  const sqlite = openDatabaseSync(name);
  return {
    exec: (sql) => sqlite.execSync(sql),
    run: (sql, params = []) => {
      sqlite.runSync(sql, params as SQLiteBindValue[]);
    },
    all: <T>(sql: string, params: unknown[] = []) => sqlite.getAllSync<T>(sql, params as SQLiteBindValue[]),
    transaction: <T>(fn: () => T): T => {
      let result!: T;
      sqlite.withTransactionSync(() => {
        result = fn();
      });
      return result;
    },
  };
}

/** Production wiring: opens the on-device database, migrates it and builds the repo. */
export function createProductionRepo() {
  const db = openExpoDb();
  migrate(db);
  return createRepo(db, randomUUID, () => new Date().toISOString());
}
