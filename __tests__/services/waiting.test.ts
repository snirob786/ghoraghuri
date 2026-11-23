import { exportAll, importAll } from '../../src/backup/backup';
import { seedBandarban, setupApp } from '../helpers/appDb';

// Entries a member logs for the tour wait for a treasurer. Until approved they count nowhere.
async function tourWithWaiting() {
  const app = await setupApp();
  const tour = seedBandarban(app.service);
  const before = app.service.tourSummary(tour.id);
  const [a, b] = before.members;
  return { ...app, tour, before, a, b };
}

describe('waiting entries', () => {
  it('a waiting tour expense changes no balance, total or payment, and is listed as waiting', async () => {
    const { repo, service, tour, before, a, b } = await tourWithWaiting();
    const e = repo.saveExpense({
      tourId: tour.id, title: 'Boat', category: 'Transport', amount: 40000, payerId: a.id,
      shares: { [a.id]: 20000, [b.id]: 20000 }, date: '2026-01-03', status: 'waiting',
    });
    const s = service.tourSummary(tour.id);
    expect(s.balances).toEqual(before.balances);
    expect(s.budget).toEqual(before.budget);
    expect(s.payments).toEqual(before.payments);
    expect(s.pots).toEqual(before.pots);
    expect(s.expenses.map((x) => x.id)).not.toContain(e.id);
    expect(s.waiting.expenses.map((x) => x.id)).toEqual([e.id]);
  });

  it('a waiting money-in entry changes no balance, budget or contribution', async () => {
    const { repo, service, tour, before, a, b } = await tourWithWaiting();
    const t = repo.saveTransfer({ tourId: tour.id, fromId: b.id, toId: a.id, amount: 50000, kind: 'contribution', date: '2026-01-03', note: '', status: 'waiting' });
    const s = service.tourSummary(tour.id);
    expect(s.balances).toEqual(before.balances);
    expect(s.budget).toEqual(before.budget);
    expect(s.contributed).toEqual(before.contributed);
    expect(s.transfers.map((x) => x.id)).not.toContain(t.id);
    expect(s.waiting.transfers.map((x) => x.id)).toEqual([t.id]);
  });

  it('a personal expense counts straight away, even if marked waiting', async () => {
    const { repo, service, tour, b } = await tourWithWaiting();
    service.setPersonalFund(tour.id, b.id, 10000);
    repo.saveExpense({
      tourId: tour.id, title: 'Chips', category: 'Food', amount: 3000, payerId: b.id, shares: {}, personalOf: b.id, date: '2026-01-03', status: 'waiting',
    });
    expect(service.tourSummary(tour.id).personal[b.id]).toEqual({ fund: 10000, spent: 3000, left: 7000 });
    expect(service.tourSummary(tour.id).waiting.expenses).toEqual([]);
  });

  it('editing a waiting entry without a status keeps it waiting', async () => {
    const { repo, service, tour, before, a, b } = await tourWithWaiting();
    const e = repo.saveExpense({
      tourId: tour.id, title: 'Boat', category: 'Transport', amount: 40000, payerId: a.id,
      shares: { [a.id]: 20000, [b.id]: 20000 }, date: '2026-01-03', status: 'waiting',
    });
    service.updateExpense(e.id, {
      tourId: tour.id, title: 'Boat ride', category: 'Transport', amount: 40000, payerId: a.id, sharedBy: [a.id, b.id], date: '2026-01-03',
    });
    const t = repo.saveTransfer({ tourId: tour.id, fromId: b.id, toId: a.id, amount: 500, kind: 'contribution', date: '2026-01-03', note: '', status: 'waiting' });
    repo.saveTransfer({ ...t, status: undefined });
    const s = service.tourSummary(tour.id);
    expect(s.waiting.expenses.map((x) => x.title)).toEqual(['Boat ride']);
    expect(s.waiting.transfers.map((x) => x.id)).toEqual([t.id]);
    expect(s.balances).toEqual(before.balances);
  });

  it('approving the entry makes it count', async () => {
    const { repo, service, tour, before, a, b } = await tourWithWaiting();
    const e = repo.saveExpense({
      tourId: tour.id, title: 'Boat', category: 'Transport', amount: 40000, payerId: a.id,
      shares: { [a.id]: 20000, [b.id]: 20000 }, date: '2026-01-03', status: 'waiting',
    });
    repo.saveExpense({ ...e, status: 'approved' });
    const s = service.tourSummary(tour.id);
    expect(s.budget.spent).toBe(before.budget.spent + 40000);
    expect(s.balances[b.id]).toBe(before.balances[b.id] - 20000);
    expect(s.waiting.expenses).toEqual([]);
  });

  it('removing a person ignores their waiting entries', async () => {
    const { repo, service, tour } = await tourWithWaiting();
    const zed = service.addMember(tour.id, 'Zed', false);
    const owner = service.tourSummary(tour.id).members[0];
    repo.saveExpense({
      tourId: tour.id, title: 'Tea', category: 'Food', amount: 2000, payerId: owner.id, shares: { [zed.id]: 2000 }, date: '2026-01-03', status: 'waiting',
    });
    expect(service.removeMember(tour.id, zed.id).removed).toBe(true);
  });

  it('a backup keeps the waiting status, and an older backup without it counts as approved', async () => {
    const { db, repo, tour, a, b } = await tourWithWaiting();
    const e = repo.saveExpense({
      tourId: tour.id, title: 'Boat', category: 'Transport', amount: 40000, payerId: a.id,
      shares: { [a.id]: 20000, [b.id]: 20000 }, date: '2026-01-03', status: 'waiting',
    });
    const json = exportAll(db);
    const fresh = await setupApp();
    importAll(fresh.db, json);
    expect(fresh.service.tourSummary(tour.id).waiting.expenses.map((x) => x.id)).toEqual([e.id]);

    const old = JSON.parse(json);
    for (const row of [...old.expenses, ...old.transfers]) delete row.status;
    const older = await setupApp();
    importAll(older.db, JSON.stringify(old));
    expect(older.service.tourSummary(tour.id).waiting.expenses).toEqual([]);
    expect(older.repo.getExpense(e.id)?.status).toBe('approved');
  });
});
