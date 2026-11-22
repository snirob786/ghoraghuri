import type { Db } from './db';

const SCHEMA_VERSION = 1;

export function migrate(db: Db): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS tours (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, startDate TEXT NOT NULL, endDate TEXT,
      ownerMemberId TEXT NOT NULL, updatedAt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS members (
      id TEXT PRIMARY KEY, tourId TEXT NOT NULL, name TEXT NOT NULL, isPotHolder INTEGER NOT NULL,
      isOwner INTEGER NOT NULL, removed INTEGER NOT NULL, updatedAt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY, tourId TEXT NOT NULL, title TEXT NOT NULL, category TEXT NOT NULL,
      amount INTEGER NOT NULL, payerId TEXT, shares TEXT NOT NULL, date TEXT NOT NULL, updatedAt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS transfers (
      id TEXT PRIMARY KEY, tourId TEXT NOT NULL, fromId TEXT NOT NULL, toId TEXT NOT NULL,
      amount INTEGER NOT NULL, kind TEXT NOT NULL, date TEXT NOT NULL, note TEXT NOT NULL, updatedAt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS activity (
      id TEXT PRIMARY KEY, tourId TEXT NOT NULL, action TEXT NOT NULL, entityType TEXT NOT NULL,
      entityId TEXT NOT NULL, oldValue TEXT, newValue TEXT, at TEXT NOT NULL
    );
  `);
  if (db.all('SELECT version FROM schema_version').length === 0) {
    db.run('INSERT INTO schema_version (version) VALUES (?)', [SCHEMA_VERSION]);
  }
}
