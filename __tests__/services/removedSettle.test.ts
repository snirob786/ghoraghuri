import { setupApp } from '../helpers/appDb';

/** Temp was square when removed; deleting the payment gives them a balance again. */
async function unbalanced(tempOwes: boolean) {
  const { service } = await setupApp();
  const tour = service.startTour('Trip', 'Nirob', '2026-01-01', undefined, true);
  const owner = service.tourSummary(tour.id).members[0].id;
  const temp = service.addMember(tour.id, 'Temp', false).id;
  const payer = tempOwes ? owner : temp;
  service.addExpense({ tourId: tour.id, title: 'Jeep', category: 'Transport', amount: 10000, payerId: payer, sharedBy: [owner, temp], date: '2026-01-02' });
  const paid = service.recordPayment(tour.id, tempOwes ? temp : owner, tempOwes ? owner : temp, 5000, '2026-01-03');
  service.removeMember(tour.id, temp);
  service.deleteTransfer(paid.id);
  return { service, tour, owner, temp };
}

describe('a removed person with a balance', () => {
  it.each([true, false])('can be settled (they owe: %s)', async (tempOwes) => {
    const { service, tour } = await unbalanced(tempOwes);
    const [p] = service.tourSummary(tour.id).payments;
    service.recordPayment(tour.id, p.fromId, p.toId, p.amount, '2026-01-04');
    expect(service.tourSummary(tour.id).settled).toBe(true);
  });

  it('can pay part of it', async () => {
    const { service, tour, owner, temp } = await unbalanced(true);
    service.recordPayment(tour.id, temp, owner, 2000, '2026-01-04');
    expect(service.tourSummary(tour.id).balances[temp]).toBe(-3000);
  });

  it('cannot pay more than they owe', async () => {
    const { service, tour, owner, temp } = await unbalanced(true);
    expect(() => service.recordPayment(tour.id, temp, owner, 5001, '2026-01-04')).toThrow('Temp was removed');
  });

  it('cannot be paid when they are the one who owes', async () => {
    const { service, tour, owner, temp } = await unbalanced(true);
    expect(() => service.recordPayment(tour.id, owner, temp, 1000, '2026-01-04')).toThrow('Temp was removed');
  });

  it('still cannot add to the budget', async () => {
    const { service, tour, owner, temp } = await unbalanced(true);
    expect(() => service.recordContribution(tour.id, temp, owner, 1000, '2026-01-04')).toThrow('Temp was removed');
  });
});
