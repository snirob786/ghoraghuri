import { exportAll, importAll } from '../../src/backup/backup';
import { computeBalances } from '../../src/money/balances';
import { setupApp, type TestApp } from '../helpers/appDb';

const balancesOf = (app: TestApp, tourId: string) =>
  computeBalances(app.repo.listMembers(tourId), app.repo.listExpenses(tourId), app.repo.listTransfers(tourId));

describe('backup round trip of awkward data', () => {
  it('restores removed members, null payers, zero shares, Bangla names and a taka sign identically', async () => {
    const a = await setupApp();
    const b = await setupApp();
    const { repo } = a;

    const { tour, owner } = repo.createTourWithOwner({ name: 'বান্দরবান ট্রিপ', startDate: '2026-01-01', endDate: null, ownerName: 'নিরব' });
    const mk = (name: string, isPotHolder = false) =>
      repo.addMember({ tourId: tour.id, name, isPotHolder, isOwner: false, removed: false });
    const sagar = mk('সাগর দা', true);
    const ayon = mk('Ayon');
    const dip = mk('Dip');
    const gone = mk('Rafi (left early)', true);

    const base = { tourId: tour.id, category: 'Food', date: '2026-01-02' };
    repo.saveTransfer({ tourId: tour.id, fromId: owner.id, toId: gone.id, amount: 100000, kind: 'contribution', date: '2026-01-01', note: 'আগাম ৳১০০০' });
    repo.saveTransfer({ tourId: tour.id, fromId: ayon.id, toId: sagar.id, amount: 50000, kind: 'contribution', date: '2026-01-01', note: '' });
    // Past payer role of a member who is later removed.
    repo.saveExpense({ ...base, title: 'Dinner ৳ at Rafi', amount: 90000, payerId: gone.id, shares: { [owner.id]: 30000, [ayon.id]: 30000, [gone.id]: 30000 } });
    // Zero share for one member, paid by the pot (payerId null).
    repo.saveExpense({ ...base, title: 'দুপুরের খাবার', amount: 60000, payerId: null, shares: { [owner.id]: 30000, [ayon.id]: 30000, [dip.id]: 0 } });
    repo.saveExpense({ ...base, title: 'Boat', category: 'Transport', amount: 40000, payerId: sagar.id, shares: { [owner.id]: 20000, [sagar.id]: 20000 } });
    repo.updateMember({ ...gone, removed: true });

    expect(repo.listMembers(tour.id).find((m) => m.id === gone.id)?.removed).toBe(true);

    const result = importAll(b.db, exportAll(a.db));
    expect(result).toEqual({ tours: 1, skipped: 0, unreadable: 0 });

    expect(b.repo.listTours()).toEqual(a.repo.listTours());
    expect(b.repo.listMembers(tour.id)).toEqual(repo.listMembers(tour.id));
    expect(b.repo.listExpenses(tour.id)).toEqual(repo.listExpenses(tour.id));
    expect(b.repo.listTransfers(tour.id)).toEqual(repo.listTransfers(tour.id));
    expect(b.repo.listActivity(tour.id)).toEqual(repo.listActivity(tour.id));
    expect(balancesOf(b, tour.id)).toEqual(balancesOf(a, tour.id));
    expect(b.repo.listExpenses(tour.id).some((e) => e.payerId === null)).toBe(true);
    expect(b.repo.listExpenses(tour.id).some((e) => e.title === 'Dinner ৳ at Rafi')).toBe(true);
  });
});

describe('backup and deleted trips (sync marks)', () => {
  it('export leaves out a deleted trip and everything in it', async () => {
    const app = await setupApp();
    const doomed = app.repo.createTourWithOwner({ name: 'Gone', startDate: '2026-01-01', endDate: null, ownerName: 'Nirob' });
    const kept = app.repo.createTourWithOwner({ name: 'Kept', startDate: '2026-01-01', endDate: null, ownerName: 'Nirob' });
    const pal = app.repo.addMember({ tourId: doomed.tour.id, name: 'Ayon', isPotHolder: false, isOwner: false, removed: false });
    app.repo.saveExpense({ tourId: doomed.tour.id, title: 'Tea', category: 'Food', amount: 2000, payerId: pal.id, shares: { [pal.id]: 2000 }, date: '2026-01-01' });
    app.repo.saveTransfer({ tourId: doomed.tour.id, fromId: pal.id, toId: doomed.owner.id, amount: 1000, kind: 'contribution', date: '2026-01-01', note: '' });
    app.repo.deleteTour(doomed.tour.id);
    const out = JSON.parse(exportAll(app.db));
    expect(out.tours.map((t: { id: string }) => t.id)).toEqual([kept.tour.id]);
    for (const key of ['members', 'expenses', 'transfers', 'activity']) {
      expect(out[key].filter((r: { tourId: string }) => r.tourId === doomed.tour.id)).toEqual([]);
    }
    expect(out.tours[0]).not.toHaveProperty('deletedAt');
  });
});
