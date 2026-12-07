import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import { createTourService } from '../../src/services/tourService';
import { createTestDb } from '../helpers/testDb';

/** The schema shipped before personal money (commit 95adf1c), written out so the test needs no git history. */
const V1 = `
  CREATE TABLE schema_version (version INTEGER NOT NULL);
  INSERT INTO schema_version VALUES (1);
  CREATE TABLE tours (id TEXT PRIMARY KEY, name TEXT NOT NULL, startDate TEXT NOT NULL, endDate TEXT, ownerMemberId TEXT NOT NULL, updatedAt TEXT NOT NULL);
  CREATE TABLE members (id TEXT PRIMARY KEY, tourId TEXT NOT NULL, name TEXT NOT NULL, isPotHolder INTEGER NOT NULL, isOwner INTEGER NOT NULL, removed INTEGER NOT NULL, updatedAt TEXT NOT NULL);
  CREATE TABLE expenses (id TEXT PRIMARY KEY, tourId TEXT NOT NULL, title TEXT NOT NULL, category TEXT NOT NULL, amount INTEGER NOT NULL, payerId TEXT, shares TEXT NOT NULL, date TEXT NOT NULL, updatedAt TEXT NOT NULL);
  CREATE TABLE transfers (id TEXT PRIMARY KEY, tourId TEXT NOT NULL, fromId TEXT NOT NULL, toId TEXT NOT NULL, amount INTEGER NOT NULL, kind TEXT NOT NULL, date TEXT NOT NULL, note TEXT NOT NULL, updatedAt TEXT NOT NULL);
  CREATE TABLE activity (id TEXT PRIMARY KEY, tourId TEXT NOT NULL, action TEXT NOT NULL, entityType TEXT NOT NULL, entityId TEXT NOT NULL, oldValue TEXT, newValue TEXT, at TEXT NOT NULL);
  INSERT INTO tours VALUES ('t', 'Sajek', '2026-01-01', NULL, 'a', 'u');
  INSERT INTO members VALUES ('a', 't', 'Nirob', 1, 1, 0, 'u');
  INSERT INTO members VALUES ('b', 't', 'Ayon', 0, 0, 0, 'u');
  INSERT INTO expenses VALUES ('e', 't', 'Jeep', 'Transport', 100000, 'a', '{"a":50000,"b":50000}', '2026-01-02', 'u');
  INSERT INTO transfers VALUES ('x', 't', 'b', 'a', 30000, 'contribution', '2026-01-01', '', 'u');
`;

it('upgrades a database from before personal money without changing a single balance, and can run again', async () => {
  const db = await createTestDb();
  db.exec(V1);
  migrate(db);
  migrate(db);
  let n = 0;
  const svc = createTourService(createRepo(db, () => `id-${++n}`, () => 'now'));
  const s = svc.tourSummary('t');
  expect(s.balances).toEqual({ a: 20000, b: -20000 });
  expect(s.expenses).toHaveLength(1);
  expect(s.budget).toEqual({ total: 30000, spent: 100000, left: -70000 });
  expect(s.members.map((m) => m.personalFund)).toEqual([0, 0]);
  svc.setPersonalFund('t', 'b', 5000);
  expect(svc.tourSummary('t').personal.b.fund).toBe(5000);
});

it('adds the sync columns to an old database, existing rows approved and not deleted', async () => {
  const db = await createTestDb();
  db.exec(V1);
  migrate(db);
  migrate(db);
  const cols = (table: string) => db.all<{ name: string }>(`PRAGMA table_info(${table})`).map((c) => c.name);
  expect(cols('tours')).toEqual(expect.arrayContaining(['deletedAt', 'createdBy', 'updatedBy']));
  expect(cols('members')).toEqual(expect.arrayContaining(['deletedAt', 'userId', 'createdBy', 'updatedBy']));
  expect(cols('expenses')).toEqual(expect.arrayContaining(['deletedAt', 'createdBy', 'updatedBy', 'status']));
  expect(cols('transfers')).toEqual(expect.arrayContaining(['deletedAt', 'createdBy', 'updatedBy', 'status']));
  expect(cols('activity')).toContain('actorUserId');
  expect(db.all('SELECT status, deletedAt FROM expenses')).toEqual([{ status: 'approved', deletedAt: null }]);
  expect(db.all('SELECT status, deletedAt FROM transfers')).toEqual([{ status: 'approved', deletedAt: null }]);
  const svc = createTourService(createRepo(db, () => 'x', () => 'now'));
  expect(svc.tourSummary('t').balances).toEqual({ a: 20000, b: -20000 });
});

/** The shared-trips schema shipped before sync tracking (develop at 6f90fb1), on top of V1. */
const BEFORE_TRACKING = `
  ALTER TABLE members ADD COLUMN personalFund INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE expenses ADD COLUMN personalOf TEXT;
  ${['tours', 'members', 'expenses', 'transfers']
    .map((t) => `ALTER TABLE ${t} ADD COLUMN deletedAt TEXT; ALTER TABLE ${t} ADD COLUMN createdBy TEXT; ALTER TABLE ${t} ADD COLUMN updatedBy TEXT;`)
    .join('\n')}
  ALTER TABLE members ADD COLUMN userId TEXT;
  ALTER TABLE expenses ADD COLUMN status TEXT NOT NULL DEFAULT 'approved';
  ALTER TABLE transfers ADD COLUMN status TEXT NOT NULL DEFAULT 'approved';
  ALTER TABLE activity ADD COLUMN actorUserId TEXT;
  INSERT INTO activity VALUES ('l', 't', 'create', 'tour', 't', NULL, '{}', 'u', NULL);
`;

it('upgrades the schema from before sync tracking: trips stay on the phone and nothing waits to upload', async () => {
  const db = await createTestDb();
  db.exec(V1 + BEFORE_TRACKING);
  migrate(db);
  migrate(db);
  expect(db.all('SELECT dirty, cloud, serverVersion FROM tours')).toEqual([{ dirty: 0, cloud: 0, serverVersion: null }]);
  expect(db.all('SELECT DISTINCT dirty, fundDirty, fundVersion, mergedInto FROM members')).toEqual([
    { dirty: 0, fundDirty: 0, fundVersion: null, mergedInto: null },
  ]);
  expect(db.all('SELECT dirty FROM expenses UNION ALL SELECT dirty FROM transfers UNION ALL SELECT dirty FROM activity')).toEqual([
    { dirty: 0 }, { dirty: 0 }, { dirty: 0 },
  ]);
  expect(db.all('SELECT * FROM sync_state')).toEqual([]);
  const svc = createTourService(createRepo(db, () => 'x', () => 'now'));
  expect(svc.tourSummary('t').balances).toEqual({ a: 20000, b: -20000 });
});

it('adds notes and the attachments table to an old database without touching its rows', async () => {
  const db = await createTestDb();
  db.exec(V1);
  migrate(db);
  migrate(db);
  expect(db.all<{ note: string }>('SELECT note FROM expenses').map((r) => r.note)).toEqual(['']);
  expect(db.all<{ note: string }>('SELECT note FROM members').map((r) => r.note)).toEqual(['', '']);
  expect(db.all('SELECT * FROM attachments')).toEqual([]);
});
