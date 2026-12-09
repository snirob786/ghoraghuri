import { setupApp } from '../helpers/appDb';

async function trip() {
  const { service } = await setupApp();
  const tour = service.startTour('Sajek', 'Nirob', '2026-01-01');
  const nirob = service.tourSummary(tour.id).members[0].id;
  service.setPotHolder(tour.id, nirob, true);
  const ayon = service.addMember(tour.id, 'Ayon', false).id;
  return { service, tour, nirob, ayon };
}

describe('changing an advance', () => {
  it('changes the amount and the date, and the totals follow', async () => {
    const { service, tour, nirob, ayon } = await trip();
    const c = service.recordContribution(tour.id, ayon, nirob, 300000, '2026-01-02', 'cash');
    const saved = service.updateContribution(c.id, 250000, '2026-01-03');
    expect(saved).toMatchObject({ amount: 250000, date: '2026-01-03', note: 'cash', fromId: ayon, toId: nirob });
    const s = service.tourSummary(tour.id);
    expect(s.budget.total).toBe(250000);
    expect(s.contributed[ayon]).toBe(250000);
  });

  it('logs the edit so the activity list shows it', async () => {
    const { service, tour, nirob, ayon } = await trip();
    const c = service.recordContribution(tour.id, ayon, nirob, 300000, '2026-01-02');
    const before = service.listActivity(tour.id).length;
    service.updateContribution(c.id, 250000, '2026-01-02');
    expect(service.listActivity(tour.id)).toHaveLength(before + 1);
  });

  it('writes nothing when nothing changed', async () => {
    const { service, tour, nirob, ayon } = await trip();
    const c = service.recordContribution(tour.id, ayon, nirob, 300000, '2026-01-02');
    const before = service.listActivity(tour.id).length;
    service.updateContribution(c.id, 300000, '2026-01-02');
    expect(service.listActivity(tour.id)).toHaveLength(before);
  });

  it.each([0, -5, 1.5])('refuses an amount of %s', async (amount) => {
    const { service, tour, nirob, ayon } = await trip();
    const c = service.recordContribution(tour.id, ayon, nirob, 300000, '2026-01-02');
    expect(() => service.updateContribution(c.id, amount, '2026-01-02')).toThrow('Amount must be greater than zero.');
    expect(service.tourSummary(tour.id).budget.total).toBe(300000);
  });

  it('refuses to change a payment between people, or an entry that is gone', async () => {
    const { service, tour, nirob, ayon } = await trip();
    service.addExpense({ tourId: tour.id, title: 'Jeep', category: 'Transport', amount: 1000, payerId: nirob, sharedBy: [nirob, ayon], date: '2026-01-02' });
    const p = service.recordPayment(tour.id, ayon, nirob, 500, '2026-01-03');
    expect(() => service.updateContribution(p.id, 400, '2026-01-03')).toThrow('Only money added to the tour budget can be changed here.');
    expect(() => service.updateContribution('nope', 400, '2026-01-03')).toThrow('Transfer not found.');
  });
});
