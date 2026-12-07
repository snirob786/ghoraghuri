import { setupApp } from '../helpers/appDb';

async function trip() {
  const { service, repo } = await setupApp();
  const tour = service.startTour('Sajek', 'Nirob', '2026-01-01');
  const nirob = service.tourSummary(tour.id).members[0].id;
  service.setPotHolder(tour.id, nirob, true);
  const ayon = service.addMember(tour.id, 'Ayon', false).id;
  const base = { tourId: tour.id, title: 'Jeep', category: 'Transport', payerId: nirob, sharedBy: [nirob, ayon], date: '2026-01-02' };
  return { service, repo, tour, nirob, ayon, base };
}

describe('a note or photo edit is not a balance change', () => {
  it('editing a payment note keeps the "balances changed" notice that an expense edit raised', async () => {
    const { service, tour, nirob, ayon, base } = await trip();
    const e = service.addExpense({ ...base, amount: 1000 });
    const pay = service.recordPayment(tour.id, ayon, nirob, 500, '2026-01-03');
    service.updateExpense(e.id, { ...base, amount: 1200 });
    expect(service.tourSummary(tour.id).reopened).toBe(true);
    service.setTransferNote(pay.id, 'bKash ref 4F2A');
    expect(service.tourSummary(tour.id).reopened).toBe(true);
  });

  it('editing a contribution note does not raise the notice', async () => {
    const { service, tour, nirob, ayon, base } = await trip();
    const c = service.recordContribution(tour.id, ayon, nirob, 10000, '2026-01-01');
    service.addExpense({ ...base, amount: 1000 });
    service.recordPayment(tour.id, ayon, nirob, 200, '2026-01-03');
    expect(service.tourSummary(tour.id).reopened).toBe(false);
    service.setTransferNote(c.id, 'first instalment');
    expect(service.tourSummary(tour.id).reopened).toBe(false);
  });

  it('saving the same note again writes nothing to the activity log', async () => {
    const { service, tour, nirob, ayon } = await trip();
    const c = service.recordContribution(tour.id, ayon, nirob, 10000, '2026-01-01', 'cash');
    const before = service.listActivity(tour.id).length;
    service.setTransferNote(c.id, '  cash ');
    expect(service.listActivity(tour.id)).toHaveLength(before);
  });

  it('a contribution amount change still raises the notice', async () => {
    const { service, repo, tour, nirob, ayon, base } = await trip();
    const c = service.recordContribution(tour.id, ayon, nirob, 10000, '2026-01-01');
    service.addExpense({ ...base, amount: 1000 });
    service.recordPayment(tour.id, ayon, nirob, 200, '2026-01-03');
    repo.saveTransfer({ ...repo.getTransfer(c.id)!, amount: 20000 });
    expect(service.tourSummary(tour.id).reopened).toBe(true);
  });

  it('recordContribution trims its note and refuses a note over 2000 characters', async () => {
    const { service, tour, nirob, ayon } = await trip();
    expect(service.recordContribution(tour.id, ayon, nirob, 100, '2026-01-01', '   ').note).toBe('');
    expect(() => service.recordContribution(tour.id, ayon, nirob, 100, '2026-01-01', 'x'.repeat(2001))).toThrow();
  });
});
