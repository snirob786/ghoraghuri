import { exportAll, importAll } from '../../src/backup/backup';
import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import { computeBalances } from '../../src/money/balances';
import { setupApp } from '../helpers/appDb';
import { createTestDb } from '../helpers/testDb';

/** A database from before advance payments: the expense table has no payments column. */
const BEFORE = `
  CREATE TABLE schema_version (version INTEGER NOT NULL);
  INSERT INTO schema_version VALUES (1);
  CREATE TABLE tours (id TEXT PRIMARY KEY, name TEXT NOT NULL, startDate TEXT NOT NULL, endDate TEXT, ownerMemberId TEXT NOT NULL, updatedAt TEXT NOT NULL);
  CREATE TABLE members (id TEXT PRIMARY KEY, tourId TEXT NOT NULL, name TEXT NOT NULL, isPotHolder INTEGER NOT NULL, isOwner INTEGER NOT NULL, removed INTEGER NOT NULL, personalFund INTEGER NOT NULL DEFAULT 0, updatedAt TEXT NOT NULL);
  CREATE TABLE expenses (id TEXT PRIMARY KEY, tourId TEXT NOT NULL, title TEXT NOT NULL, category TEXT NOT NULL, amount INTEGER NOT NULL, payerId TEXT, shares TEXT NOT NULL, personalOf TEXT, date TEXT NOT NULL, updatedAt TEXT NOT NULL);
  CREATE TABLE transfers (id TEXT PRIMARY KEY, tourId TEXT NOT NULL, fromId TEXT NOT NULL, toId TEXT NOT NULL, amount INTEGER NOT NULL, kind TEXT NOT NULL, date TEXT NOT NULL, note TEXT NOT NULL, updatedAt TEXT NOT NULL);
  CREATE TABLE activity (id TEXT PRIMARY KEY, tourId TEXT NOT NULL, action TEXT NOT NULL, entityType TEXT NOT NULL, entityId TEXT NOT NULL, oldValue TEXT, newValue TEXT, at TEXT NOT NULL);
  INSERT INTO tours VALUES ('t', 'Sajek', '2026-01-01', NULL, 'a', 'u');
  INSERT INTO members VALUES ('a', 't', 'Nirob', 1, 1, 0, 0, 'u');
  INSERT INTO members VALUES ('b', 't', 'Ayon', 0, 0, 0, 0, 'u');
  INSERT INTO expenses VALUES ('e', 't', 'Jeep', 'Transport', 100000, 'a', '{"a":50000,"b":50000}', NULL, '2026-01-02', 'u');
`;

describe('advance payments in storage', () => {
  it('upgrades an old database: the old expense stays fully paid by its payer, and migrating twice is harmless', async () => {
    const db = await createTestDb();
    db.exec(BEFORE);
    migrate(db);
    migrate(db);
    const repo = createRepo(db, () => 'id', () => 'now');
    const [e] = repo.listExpenses('t');
    expect(e.payments).toBeUndefined();
    const { balances, due, addsUp } = computeBalances(repo.listMembers('t'), [e], []);
    expect(balances).toEqual({ a: 50000, b: -50000 });
    expect(due).toBe(0);
    expect(addsUp).toBe(true);
  });

  it('keeps payments through save and read, and an empty list stays empty rather than becoming absent', async () => {
    const { repo } = await setupApp();
    const { tour, owner } = repo.createTourWithOwner({ name: 'Trip', startDate: '2026-01-01', endDate: null, ownerName: 'Me' });
    const p = repo.addMember({ tourId: tour.id, name: 'P', isPotHolder: false, isOwner: false, removed: false });
    const base = { tourId: tour.id, title: 'Hotel', category: 'Stay', amount: 400000, shares: { [owner.id]: 200000, [p.id]: 200000 }, date: '2026-01-02' };
    const payments = [{ payerId: p.id, amount: 200000, date: '2026-01-02', kind: 'advance' as const }];
    const paid = repo.saveExpense({ ...base, payerId: p.id, payments });
    const booked = repo.saveExpense({ ...base, title: 'Booked', payerId: null, payments: [] });
    const list = repo.listExpenses(tour.id);
    expect(list.find((x) => x.id === paid.id)?.payments).toEqual(payments);
    expect(list.find((x) => x.id === booked.id)?.payments).toEqual([]);
  });

  it('restores payments from a backup, and reads an older backup that has none', async () => {
    const a = await setupApp();
    const b = await setupApp();
    const { tour, owner } = a.repo.createTourWithOwner({ name: 'Trip', startDate: '2026-01-01', endDate: null, ownerName: 'Me' });
    const p = a.repo.addMember({ tourId: tour.id, name: 'P', isPotHolder: false, isOwner: false, removed: false });
    const payments = [{ payerId: p.id, amount: 100000, date: '2026-01-02', kind: 'advance' as const }];
    a.repo.saveExpense({ tourId: tour.id, title: 'Hotel', category: 'Stay', amount: 400000, payerId: p.id, payments, shares: { [owner.id]: 200000, [p.id]: 200000 }, date: '2026-01-02' });
    a.repo.saveExpense({ tourId: tour.id, title: 'Old', category: 'Food', amount: 1000, payerId: owner.id, shares: { [owner.id]: 1000 }, date: '2026-01-02' });
    const backup = exportAll(a.db);
    importAll(b.db, backup);
    expect(b.repo.listExpenses(tour.id).find((e) => e.title === 'Hotel')?.payments).toEqual(payments);
    expect(b.repo.listExpenses(tour.id)).toEqual(a.repo.listExpenses(tour.id));
    expect(b.repo.listExpenses(tour.id).find((e) => e.title === 'Old')?.payments).toBeUndefined();
  });

  it('refuses a backup that pays more than the cost, or pays from someone outside the trip', async () => {
    const a = await setupApp();
    const { tour, owner } = a.repo.createTourWithOwner({ name: 'Trip', startDate: '2026-01-01', endDate: null, ownerName: 'Me' });
    const base = { tourId: tour.id, title: 'Hotel', category: 'Stay', amount: 1000, payerId: owner.id, shares: { [owner.id]: 1000 }, date: '2026-01-02' };
    a.repo.saveExpense({ ...base, payments: [{ payerId: owner.id, amount: 1000, date: '2026-01-02', kind: 'full' }] });
    const text = exportAll(a.db);
    const tamper = (edit: (payment: { payerId: string; amount: number }) => void) => {
      const doc = JSON.parse(text);
      edit(doc.expenses[0].payments[0]);
      return JSON.stringify(doc);
    };
    const over = tamper((p) => { p.amount = 2000; });
    const outsider = tamper((p) => { p.payerId = 'nobody'; });
    for (const bad of [over, outsider]) {
      const b = await setupApp();
      expect(() => importAll(b.db, bad)).toThrow(/payments of|not on its tour/);
    }
  });
});
