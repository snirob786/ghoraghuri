import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import { createTourService, MemberHasBalanceError, ValidationError } from '../../src/services/tourService';
import { bandarbanExpenses, bandarbanMembers, bandarbanTransfers, ids } from '../fixtures/bandarban';
import { createTestDb } from '../helpers/testDb';

async function setup() {
  const db = await createTestDb();
  migrate(db);
  let n = 0;
  let t = 0;
  const repo = createRepo(
    db,
    () => `id-${++n}`,
    () => `2026-02-01T00:00:${String(t++).padStart(2, '0')}.000Z`,
  );
  return { db, repo, svc: createTourService(repo) };
}

async function seedBandarban() {
  const ctx = await setup();
  const { svc } = ctx;
  const tour = svc.startTour('Bandarban', 'Nirob', '2026-01-01');
  const idMap: Record<string, string> = {};
  idMap[ids.nirob] = svc.tourSummary(tour.id).members[0].id;
  for (const m of bandarbanMembers.filter((x) => !x.isOwner)) {
    idMap[m.id] = svc.addMember(tour.id, m.name, m.isPotHolder).id;
  }
  for (const t of bandarbanTransfers) {
    svc.recordContribution(tour.id, idMap[t.fromId], idMap[t.toId], t.amount, t.date, t.note);
  }
  const expenseIds: string[] = [];
  for (const e of bandarbanExpenses) {
    const x = svc.addExpense({
      tourId: tour.id, title: e.title, category: e.category, amount: e.amount,
      payerId: idMap[e.payerId as string], sharedBy: Object.keys(e.shares).map((k) => idMap[k]), date: e.date,
    });
    expenseIds.push(x.id);
  }
  // Bandarban was paid as they went: the journey ran from the first day, so Sagar Da's payments come from the treasure.
  svc.restoreJourney(tour.id, new Date(2026, 0, 1, 8, 0).toISOString(), new Date(2026, 0, 3, 20, 0).toISOString());
  return { ...ctx, tour, idMap, expenseIds };
}

type Ctx = Awaited<ReturnType<typeof seedBandarban>>;

const counts = (db: Ctx['db']) => ({
  expenses: db.all<{ c: number }>('SELECT COUNT(*) AS c FROM expenses WHERE deletedAt IS NULL')[0].c,
  transfers: db.all<{ c: number }>('SELECT COUNT(*) AS c FROM transfers WHERE deletedAt IS NULL')[0].c,
  members: db.all<{ c: number }>('SELECT COUNT(*) AS c FROM members WHERE deletedAt IS NULL')[0].c,
  activity: db.all<{ c: number }>('SELECT COUNT(*) AS c FROM activity')[0].c,
});

function base(c: Pick<Ctx, 'tour' | 'idMap'>) {
  return {
    tourId: c.tour.id, title: 'Tea', category: 'Food', amount: 1000, payerId: c.idMap[ids.sagar],
    sharedBy: [c.idMap[ids.ayon], c.idMap[ids.arif]], date: '2026-01-03',
  };
}

describe('tourService', () => {
  it('startTour makes the owner a member and rejects blank names', async () => {
    const { svc, repo } = await setup();
    const tour = svc.startTour(' Trip ', ' Nirob ', '2026-01-01');
    const members = repo.listMembers(tour.id);
    expect(tour.name).toBe('Trip');
    expect(members).toHaveLength(1);
    expect(members[0]).toMatchObject({ name: 'Nirob', isOwner: true, removed: false });
    expect(repo.getTour(tour.id)?.ownerMemberId).toBe(members[0].id);
    expect(() => svc.startTour('   ', 'Nirob', '2026-01-01')).toThrow();
    expect(() => svc.startTour('Trip', ' ', '2026-01-01')).toThrow();
  });

  it('summarises Bandarban and settles with the 4 payments', async () => {
    const { svc, tour, idMap } = await seedBandarban();
    const s = svc.tourSummary(tour.id);
    expect(s.balances).toEqual({
      [idMap[ids.nirob]]: -105600,
      [idMap[ids.ayon]]: -111600,
      [idMap[ids.arif]]: -71600,
      [idMap[ids.sagar]]: 450400,
      [idMap[ids.dip]]: -161600,
    });
    expect(s.addsUp).toBe(true);
    expect(s.pots).toEqual({ [idMap[ids.sagar]]: -912000 });
    expect(s.needsPayer).toEqual([]);
    expect(s.payments).toHaveLength(4);
    expect(s.settled).toBe(false);
    expect(s.reopened).toBe(false);

    for (const p of s.payments) svc.recordPayment(tour.id, p.fromId, p.toId, p.amount, '2026-01-20');
    const after = svc.tourSummary(tour.id);
    expect(after.settled).toBe(true);
    expect(after.reopened).toBe(false);
    expect(after.payments).toEqual([]);
    expect(after.transfers.filter((t) => t.kind === 'payment')).toHaveLength(4);
  });

  it('reopens when an expense is edited after settling and logs old and new amount', async () => {
    const { svc, repo, tour, expenseIds, idMap } = await seedBandarban();
    for (const p of svc.tourSummary(tour.id).payments) svc.recordPayment(tour.id, p.fromId, p.toId, p.amount, '2026-01-20');
    const lunchId = expenseIds[bandarbanExpenses.findIndex((e) => e.title === 'Lunch')];
    const lunch = svc.tourSummary(tour.id).expenses.find((e) => e.id === lunchId)!;
    expect(lunch.amount).toBe(210000);
    svc.updateExpense(lunchId, {
      tourId: tour.id, title: 'Lunch', category: 'Food', amount: 260000,
      payerId: idMap[ids.sagar], sharedBy: Object.keys(lunch.shares), date: lunch.date,
    });
    const s = svc.tourSummary(tour.id);
    expect(s.reopened).toBe(true);
    expect(s.settled).toBe(false);
    const edit = repo.listActivity(tour.id).filter((a) => a.entityType === 'expense' && a.action === 'edit').pop()!;
    expect(JSON.parse(edit.oldValue!).amount).toBe(210000);
    expect(JSON.parse(edit.newValue!).amount).toBe(260000);
  });

  describe('reopened', () => {
    const edit = (ctx: Awaited<ReturnType<typeof seedBandarban>>, title: string, amount: number) => {
      const { svc, tour, expenseIds, idMap } = ctx;
      const id = expenseIds[bandarbanExpenses.findIndex((e) => e.title === title)];
      const e = svc.tourSummary(tour.id).expenses.find((x) => x.id === id)!;
      svc.updateExpense(id, { tourId: tour.id, title, category: e.category, amount, payerId: idMap[ids.sagar], sharedBy: Object.keys(e.shares), date: e.date });
    };

    it('stays false after one partial payment', async () => {
      const { svc, tour } = await seedBandarban();
      const p = svc.tourSummary(tour.id).payments[0];
      svc.recordPayment(tour.id, p.fromId, p.toId, p.amount, '2026-01-20');
      const s = svc.tourSummary(tour.id);
      expect(s.reopened).toBe(false);
      expect(s.settled).toBe(false);
    });

    it('is true when a contribution is added after a payment', async () => {
      const ctx = await seedBandarban();
      const { svc, tour, idMap } = ctx;
      const p = svc.tourSummary(tour.id).payments[0];
      svc.recordPayment(tour.id, p.fromId, p.toId, p.amount, '2026-01-20');
      svc.recordContribution(tour.id, idMap[ids.ayon], idMap[ids.sagar], 50000, '2026-01-21');
      expect(svc.tourSummary(tour.id).reopened).toBe(true);
    });

    it('goes false again when a payment is recorded after the last edit', async () => {
      const ctx = await seedBandarban();
      const { svc, tour } = ctx;
      for (const p of svc.tourSummary(tour.id).payments) svc.recordPayment(tour.id, p.fromId, p.toId, p.amount, '2026-01-20');
      edit(ctx, 'Lunch', 260000);
      expect(svc.tourSummary(tour.id).reopened).toBe(true);
      const next = svc.tourSummary(tour.id).payments[0];
      svc.recordPayment(tour.id, next.fromId, next.toId, next.amount, '2026-01-22');
      expect(svc.tourSummary(tour.id).reopened).toBe(false);
    });

    it('is true when an expense is deleted after a payment', async () => {
      const { svc, tour, expenseIds } = await seedBandarban();
      const p = svc.tourSummary(tour.id).payments[0];
      svc.recordPayment(tour.id, p.fromId, p.toId, p.amount, '2026-01-20');
      svc.deleteExpense(expenseIds[0]);
      expect(svc.tourSummary(tour.id).reopened).toBe(true);
    });
  });

  it('updateExpense validates without writing, and deleteExpense hides the row', async () => {
    const { svc, db, tour, expenseIds, idMap } = await seedBandarban();
    const before = counts(db);
    expect(() => svc.updateExpense(expenseIds[0], { ...base({ tour, idMap }), amount: 0 })).toThrow();
    expect(counts(db)).toEqual(before);
    svc.deleteExpense(expenseIds[0]);
    expect(counts(db).expenses).toBe(before.expenses - 1);
  });

  it('removeMember: blocked by balance, allowed at zero, owner never', async () => {
    const { svc, tour, idMap } = await seedBandarban();
    expect(() => svc.removeMember(tour.id, idMap[ids.ayon])).toThrow(MemberHasBalanceError);
    expect(() => svc.removeMember(tour.id, idMap[ids.ayon])).toThrow(/Ayon/);
    expect(() => svc.removeMember(tour.id, idMap[ids.nirob])).toThrow(/owner/i);

    const zed = svc.addMember(tour.id, 'Zed', false);
    const tea = svc.addExpense({
      tourId: tour.id, title: 'Tea', category: 'Food', amount: 1000, payerId: idMap[ids.sagar],
      sharedBy: [zed.id, idMap[ids.sagar]], date: '2026-01-03',
    });
    expect(() => svc.removeMember(tour.id, zed.id)).toThrow(MemberHasBalanceError);
    svc.recordContribution(tour.id, zed.id, idMap[ids.sagar], 500, '2026-01-03');
    const removed = svc.removeMember(tour.id, zed.id);
    expect(removed.removed).toBe(true);
    const s = svc.tourSummary(tour.id);
    expect(s.members.find((m) => m.id === zed.id)?.removed).toBe(true);
    expect(s.expenses.find((x) => x.id === tea.id)!.shares[zed.id]).toBe(500);
    expect(s.balances[zed.id]).toBe(0);
  });

  it('addMember: a removed name can be added again, an active duplicate is still refused', async () => {
    const { svc, tour } = await seedBandarban();
    const zed = svc.addMember(tour.id, 'Zed', false);
    expect(() => svc.addMember(tour.id, 'zED', false)).toThrow(/already on this tour/);
    svc.removeMember(tour.id, zed.id);
    const again = svc.addMember(tour.id, 'Zed', false);
    expect(again.id).not.toBe(zed.id);
    expect(svc.tourSummary(tour.id).members.filter((m) => m.name === 'Zed' && !m.removed)).toHaveLength(1);
  });

  it('startTour logs exactly the tour and owner creation', async () => {
    const { svc, repo } = await setup();
    const tour = svc.startTour('Trip', 'Nirob', '2026-01-01');
    expect(repo.listActivity(tour.id).map((a) => [a.action, a.entityType])).toEqual([['create', 'tour'], ['create', 'member']]);
  });

  it('deleteExpense of an unknown id throws a readable error and writes nothing', async () => {
    const { svc, db } = await seedBandarban();
    const before = counts(db);
    expect(() => svc.deleteExpense('nope')).toThrow('Expense not found.');
    expect(counts(db)).toEqual(before);
  });

  it('rejects transfers involving a removed member', async () => {
    const { svc, db, tour, idMap } = await seedBandarban();
    const z = svc.addMember(tour.id, 'Zed', true);
    svc.removeMember(tour.id, z.id);
    const before = counts(db);
    const sagar = idMap[ids.sagar];
    expect(() => svc.recordContribution(tour.id, sagar, z.id, 100, '2026-01-03')).toThrow(/removed/);
    expect(() => svc.recordPayment(tour.id, z.id, sagar, 100, '2026-01-03')).toThrow(/removed/);
    expect(() => svc.recordPayment(tour.id, sagar, z.id, 100, '2026-01-03')).toThrow(/removed/);
    expect(counts(db)).toEqual(before);
  });

  it('a removed member cannot share new expenses', async () => {
    const { svc, tour, idMap } = await seedBandarban();
    const z = svc.addMember(tour.id, 'Zed', false);
    svc.removeMember(tour.id, z.id);
    expect(() => svc.addExpense({ ...base({ tour, idMap }), sharedBy: [z.id] })).toThrow();
  });

  it('expenses whose payer was later removed need a payer', async () => {
    const { svc } = await setup();
    const tour = svc.startTour('T', 'Owner', '2026-01-01');
    const a = svc.addMember(tour.id, 'A', false);
    const e = svc.addExpense({ tourId: tour.id, title: 'Solo', category: 'Food', amount: 100, payerId: a.id, sharedBy: [a.id], date: '2026-01-02' });
    svc.removeMember(tour.id, a.id);
    expect(svc.tourSummary(tour.id).needsPayer.map((x) => x.id)).toEqual([e.id]);
  });

  describe('validation writes nothing', () => {
    it.each<[string, (c: Ctx) => unknown]>([
      ['zero amount', (c) => c.svc.addExpense({ ...base(c), amount: 0 })],
      ['negative amount', (c) => c.svc.addExpense({ ...base(c), amount: -5 })],
      ['whitespace title', (c) => c.svc.addExpense({ ...base(c), title: '   ' })],
      ['missing payer', (c) => c.svc.addExpense({ ...base(c), payerId: '' })],
      ['empty sharedBy', (c) => c.svc.addExpense({ ...base(c), sharedBy: [] })],
      ['payer not a member', (c) => c.svc.addExpense({ ...base(c), payerId: 'nope' })],
      ['sharer not a member', (c) => c.svc.addExpense({ ...base(c), sharedBy: ['nope'] })],
      ['bad custom shares', (c) => c.svc.addExpense({ ...base(c), customShares: { [c.idMap[ids.ayon]]: 100 } })],
      ['contribution amount 0', (c) => c.svc.recordContribution(c.tour.id, c.idMap[ids.ayon], c.idMap[ids.sagar], 0, '2026-01-01')],
      ['contribution to non pot holder', (c) => c.svc.recordContribution(c.tour.id, c.idMap[ids.sagar], c.idMap[ids.ayon], 5, '2026-01-01')],
      ['payment amount -1', (c) => c.svc.recordPayment(c.tour.id, c.idMap[ids.ayon], c.idMap[ids.sagar], -1, '2026-01-01')],
      ['payment from === to', (c) => c.svc.recordPayment(c.tour.id, c.idMap[ids.ayon], c.idMap[ids.ayon], 5, '2026-01-01')],
      ['payment unknown member', (c) => c.svc.recordPayment(c.tour.id, 'nope', c.idMap[ids.ayon], 5, '2026-01-01')],
      ['blank member name', (c) => c.svc.addMember(c.tour.id, '  ', false)],
      ['duplicate member name', (c) => c.svc.addMember(c.tour.id, '  ayon ', false)],
    ])('%s', async (_n, act) => {
      const ctx = await seedBandarban();
      const before = counts(ctx.db);
      expect(() => act(ctx)).toThrow(Error);
      expect(counts(ctx.db)).toEqual(before);
    });
  });

  it('accepts valid custom shares', async () => {
    const { svc, tour, idMap } = await seedBandarban();
    const e = svc.addExpense({
      ...base({ tour, idMap }), customShares: { [idMap[ids.ayon]]: 300, [idMap[ids.arif]]: 700 },
    });
    expect(e.shares).toEqual({ [idMap[ids.ayon]]: 300, [idMap[ids.arif]]: 700 });
  });

  it('rejects the 16th member but frees a slot when one is removed', async () => {
    const { svc, db } = await setup();
    const tour = svc.startTour('Big', 'Owner', '2026-01-01');
    const added = [];
    for (let i = 1; i <= 14; i++) added.push(svc.addMember(tour.id, `M${i}`, false));
    const before = counts(db);
    expect(() => svc.addMember(tour.id, 'M15', false)).toThrow(/15/);
    expect(counts(db)).toEqual(before);
    svc.removeMember(tour.id, added[0].id);
    expect(svc.addMember(tour.id, 'M15', false).name).toBe('M15');
  });

  it('exposes tours and activity from the repo', async () => {
    const { svc } = await setup();
    expect(svc.listTours()).toEqual([]);
    expect(svc.getTour('nope')).toBeUndefined();
    const tour = svc.startTour('Trip', 'Nirob', '2026-01-01');
    expect(svc.listTours().map((t) => t.id)).toEqual([tour.id]);
    expect(svc.getTour(tour.id)?.name).toBe('Trip');
    expect(svc.listActivity(tour.id).length).toBeGreaterThan(0);
  });
  describe('deleteTransfer', () => {
    it('removes a contribution, logs the delete and recomputes balances and the pot', async () => {
      const { svc, repo, tour, idMap } = await seedBandarban();
      const before = svc.tourSummary(tour.id);
      const t = before.transfers.find((x) => x.fromId === idMap[ids.ayon])!;
      svc.deleteTransfer(t.id);
      const after = svc.tourSummary(tour.id);
      expect(after.transfers.map((x) => x.id)).not.toContain(t.id);
      expect(after.balances[idMap[ids.ayon]]).toBe(before.balances[idMap[ids.ayon]] - t.amount);
      expect(after.pots[idMap[ids.sagar]]).toBe(before.pots[idMap[ids.sagar]] - t.amount);
      expect(after.addsUp).toBe(true);
      const last = repo.listActivity(tour.id).at(-1)!;
      expect([last.action, last.entityType, last.entityId]).toEqual(['delete', 'transfer', t.id]);
      expect(JSON.parse(last.oldValue!).amount).toBe(t.amount);
    });

    it('undoes a payment so it is needed again', async () => {
      const { svc, tour } = await seedBandarban();
      const p = svc.tourSummary(tour.id).payments[0];
      const paid = svc.recordPayment(tour.id, p.fromId, p.toId, p.amount, '2026-01-20');
      expect(svc.tourSummary(tour.id).payments).toHaveLength(3);
      svc.deleteTransfer(paid.id);
      const s = svc.tourSummary(tour.id);
      expect(s.payments).toHaveLength(4);
      expect(s.transfers.some((x) => x.kind === 'payment')).toBe(false);
      expect(s.reopened).toBe(false);
    });

    it('throws a readable error for an unknown id and writes nothing', async () => {
      const { svc, db } = await seedBandarban();
      const before = counts(db);
      expect(() => svc.deleteTransfer('nope')).toThrow('Transfer not found.');
      expect(counts(db)).toEqual(before);
    });

    it('deleting a contribution after a payment counts as a change after the last payment', async () => {
      const { svc, tour, idMap } = await seedBandarban();
      const p = svc.tourSummary(tour.id).payments[0];
      svc.recordPayment(tour.id, p.fromId, p.toId, p.amount, '2026-01-20');
      expect(svc.tourSummary(tour.id).reopened).toBe(false);
      const c = svc.tourSummary(tour.id).transfers.find((x) => x.kind === 'contribution' && x.fromId === idMap[ids.dip])!;
      svc.deleteTransfer(c.id);
      expect(svc.tourSummary(tour.id).reopened).toBe(true);
    });
  });

  describe('pot holders', () => {
    it('startTour can make the owner hold the pot, logged with the owner', async () => {
      const { svc, repo } = await setup();
      const tour = svc.startTour('Trip', 'Nirob', '2026-01-01', undefined, true);
      const [owner] = svc.tourSummary(tour.id).members;
      expect(owner.isPotHolder).toBe(true);
      const created = repo.listActivity(tour.id).find((a) => a.entityType === 'member')!;
      expect(JSON.parse(created.newValue!).isPotHolder).toBe(true);
      const ayon = svc.addMember(tour.id, 'Ayon', false);
      expect(svc.recordContribution(tour.id, ayon.id, owner.id, 50000, '2026-01-02').kind).toBe('contribution');
    });

    it('startTour leaves the owner without the pot by default', async () => {
      const { svc } = await setup();
      const tour = svc.startTour('Trip', 'Nirob', '2026-01-01');
      expect(svc.tourSummary(tour.id).members[0].isPotHolder).toBe(false);
    });

    it('setPotHolder turns the pot on for the owner and logs an edit', async () => {
      const { svc, repo, tour, idMap } = await seedBandarban();
      const nirob = idMap[ids.nirob];
      const m = svc.setPotHolder(tour.id, nirob, true);
      expect(m.isPotHolder).toBe(true);
      const s = svc.tourSummary(tour.id);
      expect(s.members.find((x) => x.id === nirob)!.isPotHolder).toBe(true);
      expect(s.pots[nirob]).toBe(-356000);
      const last = repo.listActivity(tour.id).at(-1)!;
      expect([last.action, last.entityType, last.entityId]).toEqual(['edit', 'member', nirob]);
      expect(JSON.parse(last.oldValue!).isPotHolder).toBe(false);
      expect(JSON.parse(last.newValue!).isPotHolder).toBe(true);
    });

    it('setPotHolder off is refused while the treasure depends on them, and changes nothing', async () => {
      const { svc, tour, idMap } = await seedBandarban();
      const before = svc.tourSummary(tour.id);
      expect(() => svc.setPotHolder(tour.id, idMap[ids.sagar], false)).toThrow(ValidationError);
      const after = svc.tourSummary(tour.id);
      expect(after.balances).toEqual(before.balances);
      expect(after.transfers).toEqual(before.transfers);
      expect(after.pots[idMap[ids.sagar]]).toBe(before.pots[idMap[ids.sagar]]);
    });

    it('setPotHolder rejects unknown and removed members and writes nothing', async () => {
      const { svc, db, tour } = await seedBandarban();
      const temp = svc.addMember(tour.id, 'Temp', false);
      svc.removeMember(tour.id, temp.id);
      const before = counts(db);
      expect(() => svc.setPotHolder(tour.id, 'nope', true)).toThrow('Member not found.');
      expect(() => svc.setPotHolder(tour.id, temp.id, true)).toThrow('Temp was removed from this tour.');
      expect(counts(db)).toEqual(before);
    });

    it('setPotHolder with the same value writes nothing', async () => {
      const { svc, db, tour, idMap } = await seedBandarban();
      const before = counts(db);
      expect(svc.setPotHolder(tour.id, idMap[ids.sagar], true).isPotHolder).toBe(true);
      expect(counts(db)).toEqual(before);
    });
  });
});
