import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import type { Db } from '../../src/db/db';
import { createTestDb } from '../helpers/testDb';

function makeRepo(db: Db) {
  let n = 0;
  let t = 0;
  return createRepo(
    db,
    () => `id-${++n}`,
    () => `2026-02-01T00:00:${String(t++).padStart(2, '0')}.000Z`,
  );
}

async function seeded() {
  const db = await createTestDb();
  migrate(db);
  const repo = makeRepo(db);
  const tour = repo.createTour({ name: 'Bandarban', startDate: '2026-01-10', endDate: null, ownerMemberId: 'owner' });
  const a = repo.addMember({ tourId: tour.id, name: 'Nirob', isPotHolder: false, isOwner: true, removed: false });
  const b = repo.addMember({ tourId: tour.id, name: 'Ayon', isPotHolder: true, isOwner: false, removed: false });
  return { db, repo, tour, a, b };
}

describe('repo', () => {
  let db: Db;
  beforeEach(async () => {
    db = await createTestDb();
    migrate(db);
  });

  it('logs create and edit activity in order with old/new values', async () => {
    const { repo, tour, a, b } = await seeded();
    const e = repo.saveExpense({
      tourId: tour.id, title: 'Lunch', category: 'Food', amount: 10000, payerId: a.id,
      shares: { [a.id]: 5000, [b.id]: 5000 }, date: '2026-01-10',
    });
    repo.saveExpense({ ...e, amount: 12000, shares: { [a.id]: 6000, [b.id]: 6000 } });

    const log = repo.listActivity(tour.id);
    expect(log.length).toBeGreaterThanOrEqual(5);
    expect(log.map((x) => x.action)).toEqual(['create', 'create', 'create', 'create', 'edit']);
    expect(log.map((x) => x.entityType)).toEqual(['tour', 'member', 'member', 'expense', 'expense']);
    const edit = log[log.length - 1];
    expect(JSON.parse(edit.oldValue as string).amount).toBe(10000);
    expect(JSON.parse(edit.newValue as string).amount).toBe(12000);
    const created = log[3];
    expect(created.oldValue).toBeNull();
    expect(JSON.parse(created.newValue as string).amount).toBe(10000);
  });

  it('lists activity in insertion order even when the clock steps backwards', async () => {
    const db = await createTestDb();
    migrate(db);
    let n = 0;
    let t = 10;
    const repo = createRepo(db, () => `id-${++n}`, () => `2026-02-01T00:00:${String(t--).padStart(2, '0')}.000Z`);
    const tour = repo.createTour({ name: 'Trip', startDate: '2026-01-10', endDate: null, ownerMemberId: 'owner' });
    repo.addMember({ tourId: tour.id, name: 'Nirob', isPotHolder: false, isOwner: true, removed: false });
    repo.addMember({ tourId: tour.id, name: 'Ayon', isPotHolder: false, isOwner: false, removed: false });
    const log = repo.listActivity(tour.id);
    expect(log.map((x) => x.entityType)).toEqual(['tour', 'member', 'member']);
    expect(log[0].at > log[2].at).toBe(true);
  });

  it('deletes an expense and logs the deleted record', async () => {
    const { repo, tour, a } = await seeded();
    const e = repo.saveExpense({
      tourId: tour.id, title: 'Tea', category: 'Food', amount: 500, payerId: a.id, shares: { [a.id]: 500 }, date: '2026-01-10',
    });
    repo.deleteExpense(e.id);
    expect(repo.listExpenses(tour.id)).toEqual([]);
    const last = repo.listActivity(tour.id).pop()!;
    expect(last.action).toBe('delete');
    expect(last.entityId).toBe(e.id);
    expect(last.newValue).toBeNull();
    expect(JSON.parse(last.oldValue as string)).toEqual(e);
  });

  it('logs transfer create, edit and delete', async () => {
    const { repo, tour, a, b } = await seeded();
    const t = repo.saveTransfer({ tourId: tour.id, fromId: a.id, toId: b.id, amount: 3000, kind: 'contribution', date: '2026-01-10', note: '' });
    repo.saveTransfer({ ...t, amount: 4000 });
    expect(repo.listTransfers(tour.id)[0].amount).toBe(4000);
    repo.deleteTransfer(t.id);
    expect(repo.listTransfers(tour.id)).toEqual([]);
    expect(repo.listActivity(tour.id).slice(-3).map((x) => x.action)).toEqual(['create', 'edit', 'delete']);
  });

  it('rolls back the expense when the activity insert fails', async () => {
    const { db: base, repo: baseRepo, tour, a } = await seeded();
    const failing: Db = {
      exec: (s) => base.exec(s),
      all: (s, p) => base.all(s, p),
      transaction: (fn) => base.transaction(fn),
      run: (s, p) => {
        if (/INSERT INTO activity/i.test(s)) throw new Error('boom');
        base.run(s, p);
      },
    };
    const repo = makeRepo(failing);
    expect(() =>
      repo.saveExpense({ tourId: tour.id, title: 'X', category: 'Food', amount: 100, payerId: a.id, shares: { [a.id]: 100 }, date: '2026-01-10' }),
    ).toThrow('boom');
    expect(baseRepo.listExpenses(tour.id)).toEqual([]);
  });

  it('createTourWithOwner writes tour, owner and exactly two activity rows', () => {
    const repo = makeRepo(db);
    const { tour, owner } = repo.createTourWithOwner({ name: 'Trip', startDate: '2026-01-10', endDate: null, ownerName: 'Nirob' });
    expect(tour.ownerMemberId).toBe(owner.id);
    expect(owner).toMatchObject({ tourId: tour.id, name: 'Nirob', isOwner: true, removed: false });
    expect(repo.getTour(tour.id)).toEqual(tour);
    expect(repo.listMembers(tour.id)).toEqual([owner]);
    const log = repo.listActivity(tour.id);
    expect(log.map((x) => [x.action, x.entityType])).toEqual([['create', 'tour'], ['create', 'member']]);
    expect(JSON.parse(log[0].newValue!).ownerMemberId).toBe(owner.id);
  });

  it('createTourWithOwner leaves no tour or member when the owner activity row fails', () => {
    const baseRepo = makeRepo(db);
    let inserts = 0;
    const failing: Db = {
      exec: (s) => db.exec(s),
      all: (s, p) => db.all(s, p),
      transaction: (fn) => db.transaction(fn),
      run: (s, p) => {
        if (/INSERT INTO activity/i.test(s) && ++inserts === 2) throw new Error('boom');
        db.run(s, p);
      },
    };
    expect(() =>
      makeRepo(failing).createTourWithOwner({ name: 'Trip', startDate: '2026-01-10', endDate: null, ownerName: 'Nirob' }),
    ).toThrow('boom');
    expect(baseRepo.listTours()).toEqual([]);
    expect(db.all('SELECT * FROM members')).toEqual([]);
    expect(db.all('SELECT * FROM activity')).toEqual([]);
  });

  it('round-trips records with ids and updatedAt', async () => {
    const { repo, tour, a, b } = await seeded();
    expect(repo.getTour(tour.id)).toEqual(tour);
    expect(repo.listTours()).toEqual([tour]);
    expect(repo.listMembers(tour.id)).toEqual([a, b]);
    const e = repo.saveExpense({
      tourId: tour.id, title: 'Bus', category: 'Transport', amount: 7001, payerId: null, shares: { [a.id]: 3501, [b.id]: 3500 }, date: '2026-01-11',
    });
    expect(e.id).toMatch(/^id-/);
    expect(e.updatedAt).toMatch(/^2026-02-01T/);
    expect(repo.listExpenses(tour.id)).toEqual([e]);
    const updated = repo.updateMember({ ...b, name: 'Ayon K', removed: true });
    expect(repo.listMembers(tour.id)[1]).toEqual(updated);
    expect(updated.removed).toBe(true);
  });

  it('migrate twice does not error or duplicate', () => {
    migrate(db);
    migrate(db);
    expect(db.all('SELECT * FROM schema_version')).toHaveLength(1);
  });

  it('exposes no way to change activity rows', () => {
    const repo = makeRepo(db);
    const names = Object.keys(repo).filter((k) => /activity/i.test(k));
    expect(names).toEqual(['listActivity']);
  });
});

describe('repo soft deletes (sync)', () => {
  const lunch = (tourId: string, a: string, b: string) => ({
    tourId, title: 'Lunch', category: 'Food', amount: 10000, payerId: a, shares: { [a]: 5000, [b]: 5000 }, date: '2026-01-10',
  });
  const deletedAt = (db: Db, table: string, id: string) =>
    db.all<{ deletedAt: string | null }>(`SELECT deletedAt FROM ${table} WHERE id = ?`, [id])[0]?.deletedAt;

  it('deleteExpense keeps the row marked deleted and hides it', async () => {
    const { db, repo, tour, a, b } = await seeded();
    const e = repo.saveExpense(lunch(tour.id, a.id, b.id));
    repo.deleteExpense(e.id);
    expect(repo.getExpense(e.id)).toBeNull();
    expect(repo.listExpenses(tour.id)).toEqual([]);
    expect(deletedAt(db, 'expenses', e.id)).toEqual(expect.any(String));
    expect(repo.listActivity(tour.id).at(-1)).toMatchObject({ action: 'delete', entityId: e.id });
    expect(() => repo.deleteExpense(e.id)).toThrow('Expense not found');
  });

  it('deleteTransfer keeps the row marked deleted and hides it', async () => {
    const { db, repo, tour, a, b } = await seeded();
    const t = repo.saveTransfer({ tourId: tour.id, fromId: a.id, toId: b.id, amount: 3000, kind: 'contribution', date: '2026-01-10', note: '' });
    repo.deleteTransfer(t.id);
    expect(repo.getTransfer(t.id)).toBeNull();
    expect(repo.listTransfers(tour.id)).toEqual([]);
    expect(deletedAt(db, 'transfers', t.id)).toEqual(expect.any(String));
    expect(() => repo.deleteTransfer(t.id)).toThrow('Transfer not found');
  });

  it('deleteTour marks the tour and its members, expenses and transfers deleted', async () => {
    const { db, repo, tour, a, b } = await seeded();
    const e = repo.saveExpense(lunch(tour.id, a.id, b.id));
    const t = repo.saveTransfer({ tourId: tour.id, fromId: a.id, toId: b.id, amount: 3000, kind: 'contribution', date: '2026-01-10', note: '' });
    repo.deleteTour(tour.id);
    expect(repo.getTour(tour.id)).toBeNull();
    expect(repo.listTours()).toEqual([]);
    expect(repo.listMembers(tour.id)).toEqual([]);
    for (const [table, id] of [['tours', tour.id], ['members', a.id], ['members', b.id], ['expenses', e.id], ['transfers', t.id]]) {
      expect(deletedAt(db, table, id)).toEqual(expect.any(String));
    }
  });

  it('returned objects keep their shape: status, but no other sync columns', async () => {
    const { repo, tour, a, b } = await seeded();
    const e = repo.saveExpense(lunch(tour.id, a.id, b.id));
    const t = repo.saveTransfer({ tourId: tour.id, fromId: a.id, toId: b.id, amount: 3000, kind: 'contribution', date: '2026-01-10', note: '' });
    expect(Object.keys(repo.getTour(tour.id)!).sort()).toEqual(['endDate', 'id', 'name', 'ownerMemberId', 'startDate', 'startTime', 'startedAt', 'stoppedAt', 'updatedAt']);
    expect(Object.keys(repo.listMembers(tour.id)[0]).sort()).toEqual(
      ['id', 'isOwner', 'isPotHolder', 'name', 'note', 'personalFund', 'removed', 'tourId', 'updatedAt']);
    expect(Object.keys(repo.getExpense(e.id)!).sort()).toEqual(
      ['amount', 'category', 'date', 'id', 'note', 'payerId', 'personalOf', 'shares', 'status', 'title', 'tourId', 'updatedAt']);
    expect(Object.keys(repo.getTransfer(t.id)!).sort()).toEqual(
      ['amount', 'date', 'fromId', 'id', 'kind', 'note', 'status', 'toId', 'tourId', 'updatedAt']);
    repo.updateMember({ ...a, name: 'Nirob Bhai' });
    const logged = JSON.parse(repo.listActivity(tour.id).at(-1)!.oldValue!);
    expect(logged).not.toHaveProperty('deletedAt');
    expect(Object.keys(repo.listActivity(tour.id)[0]).sort()).toEqual(
      ['action', 'at', 'entityId', 'entityType', 'id', 'newValue', 'oldValue', 'tourId']);
  });
});
