import { open } from '@op-engineering/op-sqlite';
import type { Db } from './db';
import { migrate } from './migrations';
import { createRepo } from './repo';
import { randomUUID } from './uuid';

export function openSqliteDb(name = 'ghoraghuri.db'): Db {
  const sqlite = open({ name });
  const all = <T>(sql: string, params: unknown[] = []) => sqlite.executeSync(sql, params as never[]).rows as T[];
  return {
    exec: (sql) => {
      sqlite.executeSync(sql);
    },
    run: (sql, params = []) => {
      sqlite.executeSync(sql, params as never[]);
    },
    all,
    transaction: <T>(fn: () => T): T => {
      sqlite.executeSync('BEGIN');
      try {
        const result = fn();
        sqlite.executeSync('COMMIT');
        return result;
      } catch (e) {
        try {
          sqlite.executeSync('ROLLBACK');
        } catch (rollbackError) {
          // SQLite had already rolled back; the first error is the one that matters.
          console.error(rollbackError);
        }
        throw e;
      }
    },
  };
}

/** Production wiring: opens the on-device database, migrates it and builds the repo. */
export function createProductionRepo() {
  const db = openSqliteDb();
  migrate(db);
  return createRepo(db, randomUUID, () => new Date().toISOString());
}
