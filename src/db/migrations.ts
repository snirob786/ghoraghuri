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
      isOwner INTEGER NOT NULL, removed INTEGER NOT NULL, personalFund INTEGER NOT NULL DEFAULT 0, updatedAt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY, tourId TEXT NOT NULL, title TEXT NOT NULL, category TEXT NOT NULL,
      amount INTEGER NOT NULL, payerId TEXT, shares TEXT NOT NULL, personalOf TEXT, date TEXT NOT NULL, updatedAt TEXT NOT NULL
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
  // Databases created before personal money lack these columns; add them in place so existing trips survive.
  const has = (table: string, col: string) => db.all<{ name: string }>(`PRAGMA table_info(${table})`).some((c) => c.name === col);
  if (!has('members', 'personalFund')) db.exec('ALTER TABLE members ADD COLUMN personalFund INTEGER NOT NULL DEFAULT 0');
  if (!has('expenses', 'personalOf')) db.exec('ALTER TABLE expenses ADD COLUMN personalOf TEXT');
  // Sync columns (shared trips): deletes become marks, and rows record who wrote them and whether a treasurer approved them.
  const syncColumns: [string, string, string][] = [
    ...['tours', 'members', 'expenses', 'transfers'].flatMap((t): [string, string, string][] => [
      [t, 'deletedAt', 'TEXT'], [t, 'createdBy', 'TEXT'], [t, 'updatedBy', 'TEXT'],
    ]),
    ['members', 'userId', 'TEXT'],
    ['expenses', 'status', "TEXT NOT NULL DEFAULT 'approved'"],
    // Advance payments (JSON). NULL on older rows: they count as paid in full by their payer.
    ['expenses', 'payments', 'TEXT'],
    // Free-text note on an expense or a person (money entries already had one).
    ['expenses', 'note', "TEXT NOT NULL DEFAULT ''"],
    ['members', 'note', "TEXT NOT NULL DEFAULT ''"],
    ['transfers', 'status', "TEXT NOT NULL DEFAULT 'approved'"],
    ['activity', 'actorUserId', 'TEXT'],
    // Sync tracking: dirty rows wait to upload; serverVersion is the server time of the copy the row is based on.
    ...['tours', 'members', 'expenses', 'transfers', 'activity'].map((t): [string, string, string] => [t, 'dirty', 'INTEGER NOT NULL DEFAULT 0']),
    ...['tours', 'members', 'expenses', 'transfers'].map((t): [string, string, string] => [t, 'serverVersion', 'TEXT']),
    // Personal money uploads apart from the person (a member may change their own, not the person row).
    ['members', 'fundDirty', 'INTEGER NOT NULL DEFAULT 0'],
    ['members', 'fundVersion', 'TEXT'],
    ['members', 'mergedInto', 'TEXT'],
    // 1 when the trip is in the cloud; 0 keeps it on this phone only.
    ['tours', 'cloud', 'INTEGER NOT NULL DEFAULT 0'],
    // Planned start time and the real start and stop. NULL on older rows.
    ['expenses', 'departsAt', 'TEXT'],
    ['tours', 'startTime', 'TEXT'], ['tours', 'startedAt', 'TEXT'], ['tours', 'stoppedAt', 'TEXT'],
  ];
  for (const [table, col, type] of syncColumns) if (!has(table, col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
  // Photos kept with an entry. Only the file name is stored; the file is in the app's private folder.
  db.exec(`CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY, tourId TEXT NOT NULL, ownerType TEXT NOT NULL, ownerId TEXT NOT NULL,
    file TEXT NOT NULL, position INTEGER NOT NULL, createdAt TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS attachments_owner ON attachments (ownerType, ownerId)`);
  // The phone holder's own packing list. Private, so it has no sync columns and is never logged.
  db.exec(`CREATE TABLE IF NOT EXISTS packing_items (
    id TEXT PRIMARY KEY, tourId TEXT NOT NULL, name TEXT NOT NULL, packed INTEGER NOT NULL DEFAULT 0, updatedAt TEXT NOT NULL, deletedAt TEXT
  )`);
  // Pull cursors per tour ("cursor:<tourId>", server time) and when the phone last pulled ("lastPullAt").
  db.exec('CREATE TABLE IF NOT EXISTS sync_state (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  if (db.all('SELECT version FROM schema_version').length === 0) {
    db.run('INSERT INTO schema_version (version) VALUES (?)', [SCHEMA_VERSION]);
  }
}
