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
