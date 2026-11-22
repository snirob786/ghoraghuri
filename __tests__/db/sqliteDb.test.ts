import { open } from '@op-engineering/op-sqlite';
import { openSqliteDb } from '../../src/db/sqliteDb';

// SQLite rolls back by itself on some errors (full disk, I/O), and then ROLLBACK throws too.
it('reports the real failure when SQLite has already rolled back', () => {
  (open as jest.Mock).mockReturnValue({
    executeSync: (sql: string) => {
      if (sql === 'DELETE') throw new Error('database or disk is full');
      if (sql === 'ROLLBACK') throw new Error('cannot rollback - no transaction is active');
      return { rows: [] };
    },
  });
  const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
  const db = openSqliteDb();
  expect(() => db.transaction(() => db.run('DELETE'))).toThrow('database or disk is full');
  logged.mockRestore();
});
