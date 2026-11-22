import { exportAll, importAll } from '../../src/backup/backup';
import { describeActivity } from '../../src/features/activity/describe';
import { formatTaka } from '../../src/money/taka';
import { seedBandarban, setupApp } from '../helpers/appDb';
import { createTestDb } from '../helpers/testDb';
import { migrate } from '../../src/db/migrations';

async function pair() {
  const app = await setupApp();
  const tour = app.service.startTour('Sajek', 'Nirob', '2026-01-01', undefined, true);
  const a = app.service.tourSummary(tour.id).members[0].id;
  const b = app.service.addMember(tour.id, 'Ayon', false).id;
  const base = { tourId: tour.id, title: 'Tea', category: 'Food', amount: 10000, date: '2026-01-02' };
  return { ...app, tour, a, b, base };
}

it('someone who only has personal expenses can be removed', async () => {
  const { service, tour, b, base } = await pair();
  service.addExpense({ ...base, payerId: b, sharedBy: [], personal: true });
  expect(service.removeMember(tour.id, b).removed).toBe(true);
});

it('turning a shared expense personal after payments reopens the tour', async () => {
  const { service, tour, a, b, base } = await pair();
  const e = service.addExpense({ ...base, payerId: a, sharedBy: [a, b] });
  service.recordPayment(tour.id, b, a, 5000, '2026-01-03');
  service.updateExpense(e.id, { ...base, payerId: a, sharedBy: [], personal: true });
  expect(service.tourSummary(tour.id).reopened).toBe(true);
});

it('negative money is written with a minus before the taka sign', () => {
  expect(formatTaka(-45000)).toBe('−৳450');
  expect(formatTaka(-150)).toBe('−৳1.50');
});

it.each([
  ['a personal expense that also has shares', (d: any) => { d.expenses[0].personalOf = d.expenses[0].payerId; }],
  ['negative personal money', (d: any) => { d.members[0].personalFund = -1; }],
])('restore refuses %s', async (_name, tamper) => {
  const { db, service } = await setupApp();
  seedBandarban(service);
  const doc = JSON.parse(exportAll(db));
  tamper(doc);
  const fresh = await createTestDb();
  migrate(fresh);
  expect(() => importAll(fresh, JSON.stringify(doc))).toThrow();
});

it('the log says who became treasurer, and reads naturally when own budget money is deleted', async () => {
  const { service, tour, a, b } = await pair();
  const last = () => describeActivity(service.listActivity(tour.id).slice(-1)[0], service.tourSummary(tour.id).members);
  service.setPotHolder(tour.id, b, true);
  expect(last()).toBe('Nirob made Ayon a treasurer');
  const t = service.recordContribution(tour.id, a, a, 100000, '2026-01-02');
  service.deleteTransfer(t.id);
  expect(last()).toBe("Nirob removed ৳1,000 of Nirob's own money from the tour budget");
});
