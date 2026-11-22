import { personBreakdown } from '../../src/money/person';
import { seedBandarban, setupApp } from '../helpers/appDb';

it('matches the balance list for every person, before and after payments', async () => {
  const { service } = await setupApp();
  const tour = seedBandarban(service);
  const check = () => {
    const s = service.tourSummary(tour.id);
    for (const m of s.members) expect(personBreakdown(m.id, s.expenses, s.transfers).balance).toBe(s.balances[m.id]);
  };
  check();
  const first = service.tourSummary(tour.id).payments[0];
  service.recordPayment(tour.id, first.fromId, first.toId, first.amount, '2026-02-02');
  check();
});

it('splits a balance into paid, given, received and share', async () => {
  const { service } = await setupApp();
  const tour = seedBandarban(service);
  const s = service.tourSummary(tour.id);
  const sagar = s.members.find((m) => m.name === 'Sagar Da')!;
  expect(personBreakdown(sagar.id, s.expenses, s.transfers)).toMatchObject({
    paid: 2308000, given: 0, received: 1396000, share: 461600, balance: 450400,
  });
});

it("a treasurer's own budget money is neither given nor received, but is listed", async () => {
  const { service } = await setupApp();
  const tour = service.startTour('Sajek', 'Nirob', '2026-01-01', undefined, true);
  const id = service.tourSummary(tour.id).members[0].id;
  service.recordContribution(tour.id, id, id, 300000, '2026-01-02');
  const b = personBreakdown(id, [], service.tourSummary(tour.id).transfers);
  expect(b).toMatchObject({ given: 0, received: 0, balance: 0 });
  expect(b.transfers).toHaveLength(1);
});

it('personal expenses never enter the breakdown', async () => {
  const { service, repo } = await setupApp();
  const tour = service.startTour('Sajek', 'Nirob', '2026-01-01');
  const id = service.tourSummary(tour.id).members[0].id;
  service.addExpense({ tourId: tour.id, title: 'Gift', category: 'Other', amount: 5000, payerId: id, sharedBy: [], personal: true, date: '2026-01-02' });
  expect(personBreakdown(id, repo.listExpenses(tour.id), [])).toMatchObject({ paid: 0, share: 0, balance: 0, expenses: [] });
});
