import { exportAll, importAll } from '../../src/backup/backup';
import { describeActivity } from '../../src/features/activity/describe';
import { seedBandarban, setupApp, type TestApp } from '../helpers/appDb';

async function paidTour() {
  const app = await setupApp();
  const tour = seedBandarban(app.service);
  const p = app.service.tourSummary(tour.id).payments[0];
  app.service.recordPayment(tour.id, p.fromId, p.toId, p.amount, '2026-02-02');
  return { ...app, tour, balances: app.service.tourSummary(tour.id).balances };
}

function opens(app: TestApp, tourId: string) {
  const s = app.service.tourSummary(tourId);
  for (const entry of app.service.listActivity(tourId)) expect(typeof describeActivity(entry, s.members)).toBe('string');
  return s;
}

describe('a phone that already holds damage from an older restore', () => {
  it.each(['oops', 'null', '7', '[]'])('still opens the tour and its log when a log value is %s', async (bad) => {
    const app = await paidTour();
    app.db.run('UPDATE activity SET oldValue = ?, newValue = ?', [bad, bad]);
    expect(opens(app, app.tour.id).balances).toEqual(app.balances);
  });

  // The one thing a backup must never be is unrestorable.
  it.each([
    ['unreadable log text', "UPDATE activity SET newValue = 'oops'"],
    ['a log value that is not a record', "UPDATE activity SET newValue = '7', oldValue = '[]'"],
    ['a tour date in another format', "UPDATE tours SET startDate = '11/12/2025'"],
    ['a bad expense date', "UPDATE expenses SET date = 'yesterday'"],
    ['a bad transfer date', "UPDATE transfers SET date = ''"],
  ])('can back up %s and restore it, with every balance intact', async (_name, damage) => {
    const from = await paidTour();
    from.db.exec(damage);
    const to = await setupApp();
    expect(importAll(to.db, exportAll(from.db))).toMatchObject({ tours: 1, skipped: 0 });
    expect(opens(to, from.tour.id).balances).toEqual(from.balances);
  });

  it('restore drops only the unreadable log text', async () => {
    const from = await paidTour();
    const last = from.service.listActivity(from.tour.id).slice(-1)[0];
    from.db.run("UPDATE activity SET newValue = 'oops' WHERE id = ?", [last.id]);
    const to = await setupApp();
    importAll(to.db, exportAll(from.db));
    const was = from.service.listActivity(from.tour.id);
    expect(to.service.listActivity(from.tour.id)).toEqual(was.map((a) => (a.id === last.id ? { ...a, newValue: null } : a)));
  });
});

describe('what a restore tells you', () => {
  it('counts the log values it could not read', async () => {
    const from = await paidTour();
    from.db.exec("UPDATE activity SET newValue = 'oops' WHERE rowid IN (SELECT rowid FROM activity LIMIT 2)");
    const to = await setupApp();
    expect(importAll(to.db, exportAll(from.db))).toEqual({ tours: 1, skipped: 0, unreadable: 2 });
  });

  it('keeps the balances-changed notice after a restore that dropped an expense log value', async () => {
    const from = await paidTour();
    from.service.updateExpense(
      from.service.tourSummary(from.tour.id).expenses[0].id,
      { ...(() => { const e = from.service.tourSummary(from.tour.id).expenses[0]; return { tourId: from.tour.id, title: 'Changed', category: e.category, amount: e.amount, payerId: e.payerId!, sharedBy: Object.keys(e.shares), date: e.date }; })() },
    );
    expect(from.service.tourSummary(from.tour.id).reopened).toBe(true);
    const last = from.service.listActivity(from.tour.id).slice(-1)[0];
    from.db.run("UPDATE activity SET oldValue = 'oops', newValue = 'oops' WHERE id = ?", [last.id]);
    const to = await setupApp();
    importAll(to.db, exportAll(from.db));
    expect(to.service.tourSummary(from.tour.id).reopened).toBe(true);
  });
});
