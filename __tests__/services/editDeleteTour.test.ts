import { exportAll, importAll } from '../../src/backup/backup';
import type { Db } from '../../src/db/db';
import { describeActivity } from '../../src/features/activity/describe';
import { createRepo } from '../../src/db/repo';
import { createTourService } from '../../src/services/tourService';
import { seedBandarban, setupApp } from '../helpers/appDb';

// Live rows only: a deleted tour's rows stay, marked with deletedAt, so sync can pass the delete on.
const rowsOf = (db: Db, tourId: string) =>
  ['members', 'expenses', 'transfers'].map((t) => db.all(`SELECT id FROM ${t} WHERE tourId = ? AND deletedAt IS NULL`, [tourId]).length);

describe('edit tour', () => {
  it('changes the name and dates and leaves every balance alone', async () => {
    const { service } = await setupApp();
    const tour = seedBandarban(service);
    // A started tour keeps its start; mark it not started to move the dates.
    service.markNotStarted(tour.id);
    const before = service.tourSummary(tour.id).balances;
    service.updateTour(tour.id, { name: '  Sajek  ', startDate: '2026-03-01', endDate: '2026-03-04' });
    expect(service.getTour(tour.id)).toMatchObject({ name: 'Sajek', startDate: '2026-03-01', endDate: '2026-03-04' });
    expect(service.tourSummary(tour.id).balances).toEqual(before);
  });

  it('can clear the end date', async () => {
    const { service } = await setupApp();
    const tour = service.startTour('Sajek', 'Nirob', '2026-03-01', '2026-03-04');
    service.updateTour(tour.id, { name: 'Sajek', startDate: '2026-03-01', endDate: null });
    expect(service.getTour(tour.id)!.endDate).toBeNull();
  });

  it.each([
    ['a blank name', { name: ' ', startDate: '2026-03-01', endDate: null }, 'Tour name is required.'],
    ['an end before the start', { name: 'Sajek', startDate: '2026-03-04', endDate: '2026-03-01' }, 'The end date is before the start date.'],
    ['an impossible date', { name: 'Sajek', startDate: '2026-02-31', endDate: null }, 'Choose a real date.'],
  ])('refuses %s and writes nothing', async (_name, change, message) => {
    const { service } = await setupApp();
    const tour = service.startTour('Trip', 'Nirob', '2026-01-01');
    const logged = service.listActivity(tour.id).length;
    expect(() => service.updateTour(tour.id, change)).toThrow(message);
    expect(service.getTour(tour.id)).toEqual(tour);
    expect(service.listActivity(tour.id)).toHaveLength(logged);
  });

  it('logs nothing when nothing changed', async () => {
    const { service } = await setupApp();
    const tour = service.startTour('Trip', 'Nirob', '2026-01-01');
    const logged = service.listActivity(tour.id).length;
    service.updateTour(tour.id, { name: 'Trip', startDate: '2026-01-01', endDate: null });
    expect(service.listActivity(tour.id)).toHaveLength(logged);
  });

  it.each([
    [{ name: 'Sajek', startDate: '2026-01-01' }, 'Nirob renamed the tour from Trip to Sajek'],
    [{ name: 'Trip', startDate: '2026-01-05' }, 'Nirob changed the tour dates to 5 Jan 2026'],
    [{ name: 'Sajek', startDate: '2026-01-05' }, 'Nirob renamed the tour from Trip to Sajek and changed the dates to 5 Jan 2026'],
  ])('logs %j readably', async (change, sentence) => {
    const { service } = await setupApp();
    const tour = service.startTour('Trip', 'Nirob', '2026-01-01');
    service.updateTour(tour.id, { ...change, endDate: null });
    expect(describeActivity(service.listActivity(tour.id).slice(-1)[0], service.tourSummary(tour.id).members)).toBe(sentence);
  });

  it('does not reopen a settled tour', async () => {
    const { service } = await setupApp();
    const tour = seedBandarban(service);
    for (const p of service.tourSummary(tour.id).payments) service.recordPayment(tour.id, p.fromId, p.toId, p.amount, '2026-02-02');
    service.updateTour(tour.id, { name: 'Renamed', startDate: '2026-01-01', endDate: null });
    expect(service.tourSummary(tour.id)).toMatchObject({ settled: true, reopened: false });
  });

  it('survives a backup and restore', async () => {
    const a = await setupApp();
    const tour = a.service.startTour('Trip', 'Nirob', '2026-01-01');
    a.service.updateTour(tour.id, { name: 'Sajek', startDate: '2026-01-02', endDate: null });
    const b = await setupApp();
    importAll(b.db, exportAll(a.db));
    expect(b.service.getTour(tour.id)!.name).toBe('Sajek');
  });
});

describe('delete tour', () => {
  it('hides that tour and all of its rows, and not one row of another tour', async () => {
    const { db, service } = await setupApp();
    const doomed = seedBandarban(service);
    const kept = seedBandarban(service);
    const keptRows = rowsOf(db, kept.id);
    const keptBalances = service.tourSummary(kept.id).balances;
    service.deleteTour(doomed.id);
    expect(service.getTour(doomed.id)).toBeUndefined();
    expect(rowsOf(db, doomed.id)).toEqual([0, 0, 0]);
    expect(rowsOf(db, kept.id)).toEqual(keptRows);
    expect(service.tourSummary(kept.id).balances).toEqual(keptBalances);
  });

  it.each(['members', 'expenses', 'transfers', 'tours'])('deletes nothing when marking %s fails', async (table) => {
    const { db, service } = await setupApp();
    const tour = seedBandarban(service);
    const before = rowsOf(db, tour.id);
    const failing: Db = {
      ...db,
      run: (sql, params) => {
        if (sql.startsWith(`UPDATE ${table} SET deletedAt`)) throw new Error('disk I/O error');
        db.run(sql, params);
      },
    };
    const broken = createTourService(createRepo(failing, () => 'x', () => 'now'));
    expect(() => broken.deleteTour(tour.id)).toThrow('disk I/O error');
    expect(service.getTour(tour.id)).toBeDefined();
    expect(rowsOf(db, tour.id)).toEqual(before);
  });

  it('refuses a tour that is not there', async () => {
    const { service } = await setupApp();
    expect(() => service.deleteTour('gone')).toThrow('Tour not found.');
  });

  it('can be brought back from a backup made before deleting', async () => {
    const { db, service } = await setupApp();
    const tour = seedBandarban(service);
    const backup = exportAll(db);
    const balances = service.tourSummary(tour.id).balances;
    service.deleteTour(tour.id);
    expect(importAll(db, backup)).toEqual({ tours: 1, skipped: 0, unreadable: 0 });
    expect(service.tourSummary(tour.id).balances).toEqual(balances);
  });
});
