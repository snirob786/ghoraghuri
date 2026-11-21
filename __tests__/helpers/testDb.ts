import fs from 'fs';
import path from 'path';
import initSqlJs from 'sql.js';
import type { Db } from '../../src/db/db';

/** In-memory sql.js (pure WASM) behind the same synchronous Db interface as expo-sqlite. */
export async function createTestDb(): Promise<Db> {
  const wasmPath = path.join(path.dirname(require.resolve('sql.js')), 'sql-wasm.wasm');
  const bytes = fs.readFileSync(wasmPath);
  const wasmBinary = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const SQL = await initSqlJs({ wasmBinary, useOldExtensionFunctions: false });
  const sqlite = new SQL.Database();
  return {
    exec: (sql) => {
      sqlite.exec(sql);
    },
    run: (sql, params = []) => {
      sqlite.run(sql, params as never[]);
    },
    all: <T>(sql: string, params: unknown[] = []) => {
      const stmt = sqlite.prepare(sql);
      try {
        stmt.bind(params as never[]);
        const rows: T[] = [];
        while (stmt.step()) rows.push(stmt.getAsObject() as T);
        return rows;
      } finally {
        stmt.free();
      }
    },
    transaction: <T>(fn: () => T): T => {
      sqlite.run('BEGIN');
      try {
        const result = fn();
        sqlite.run('COMMIT');
        return result;
      } catch (err) {
        sqlite.run('ROLLBACK');
        throw err;
      }
    },
  };
}
