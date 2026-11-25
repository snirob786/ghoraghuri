import { setupApp } from '../helpers/appDb';

async function hotels() {
  const { service, repo } = await setupApp();
  const tour = service.startTour('Cox', 'Me', '2026-01-01');
  const me = service.tourSummary(tour.id).members[0].id;
  const p = service.addMember(tour.id, 'P', false).id;
  const [x, y, z] = ['X', 'Y', 'Z'].map((n) => service.addMember(tour.id, n, false).id);
  const all = [me, p, x, y, z];
  const base = { tourId: tour.id, category: 'Stay', sharedBy: all, date: '2026-01-02' };
  const adv = (payerId: string, amount: number) => ({ payerId, amount, date: '2026-01-02', kind: 'advance' as const });
  const a = service.addExpense({ ...base, title: 'Hotel A', amount: 400000, payments: [adv(p, 200000)] });
  const b = service.addExpense({ ...base, title: 'Hotel B', amount: 1000000, payments: [adv(me, 300000)] });
  return { service, repo, tour, me, p, x, y, z, all, base, a, b, adv };
}

describe('advance payments through the service', () => {
  it('shares each whole cost, keeps 9,000 due, and holds back settle-up until the hotels are paid', async () => {
    const { service, tour, me, p, x, a, b } = await hotels();
    expect(a.payerId).toBe(p);
    expect(b.payerId).toBe(me);
    const s = service.tourSummary(tour.id);
    expect(s.balances[me]).toBe(20000);
    expect(s.balances[p]).toBe(-80000);
    expect(s.balances[x]).toBe(-280000);
    expect(s.due).toBe(900000);
    expect(s.addsUp).toBe(true);
    expect(s.payments).toEqual([]);
    expect(s.needsPayer).toEqual([]);
  });

  it('after the rest is paid at checkout, due is 0 and settle-up appears', async () => {
    const { service, tour, me, base, a, b, adv } = await hotels();
    const bal = (payerId: string, amount: number) => ({ payerId, amount, date: '2026-01-05', kind: 'balance' as const });
    service.updateExpense(a.id, { ...base, title: 'Hotel A', amount: 400000, payments: [adv(a.payerId!, 200000), bal(me, 200000)] });
    service.updateExpense(b.id, { ...base, title: 'Hotel B', amount: 1000000, payments: [adv(me, 300000), bal(me, 700000)] });
    const s = service.tourSummary(tour.id);
    expect(s.due).toBe(0);
    expect(s.payments.length).toBeGreaterThan(0);
    expect(s.payments.reduce((t, q) => t + q.amount, 0)).toBe(Math.abs(Object.values(s.balances).filter((v) => v < 0).reduce((t, v) => t + v, 0)));
  });

  it('refuses payments above the cost, with no payer, from outsiders, and a cost cut below what is paid', async () => {
    const { service, base, a, adv, p, me } = await hotels();
    const input = { ...base, title: 'H', amount: 400000 };
    expect(() => service.addExpense({ ...input, payments: [adv(p, 300000), adv(me, 200000)] })).toThrow('Payments add up to more than the cost.');
    expect(() => service.addExpense({ ...input, payments: [adv('', 1000)] })).toThrow('Choose who paid.');
    expect(() => service.addExpense({ ...input, payments: [adv('ghost', 1000)] })).toThrow('The payer is not a member of this tour.');
    expect(() => service.addExpense({ ...input, payments: [adv(p, 0)] })).toThrow('Each payment must be greater than zero.');
    expect(() => service.updateExpense(a.id, { ...input, amount: 100000, payments: [adv(p, 200000)] })).toThrow('Payments add up to more than the cost.');
  });

  it('refuses a payment with a date that does not exist or a kind it does not know', async () => {
    const { service, base, adv, p } = await hotels();
    const input = { ...base, title: 'H', amount: 400000 };
    expect(() => service.addExpense({ ...input, payments: [{ ...adv(p, 1000), date: '2026-13-45' }] })).toThrow('Each payment needs a real date.');
    expect(() => service.addExpense({ ...input, payments: [{ ...adv(p, 1000), kind: 'foo' as never }] })).toThrow('Each payment must be an advance, a balance or paid in full.');
  });

  it('an expense booked with nothing paid is saved, has no payer yet, and is not flagged as missing one', async () => {
    const { service, tour, base } = await hotels();
    const booked = service.addExpense({ ...base, title: 'Booked', amount: 50000, payments: [] });
    expect(booked.payerId).toBeNull();
    const s = service.tourSummary(tour.id);
    expect(s.needsPayer).toEqual([]);
    expect(s.due).toBe(900000 + 50000);
  });

  it('flags an expense for a new payer when someone who paid part of it has been removed', async () => {
    const { service, repo, tour, p } = await hotels();
    repo.updateMember({ ...repo.listMembers(tour.id).find((m) => m.id === p)!, removed: true });
    expect(service.tourSummary(tour.id).needsPayer.map((e) => e.title)).toEqual(['Hotel A']);
  });

  it('keeps personal expenses out of payments and due', async () => {
    const { service, tour, me } = await hotels();
    service.addExpense({ tourId: tour.id, title: 'Snack', category: 'Food', amount: 500, payerId: me, sharedBy: [], personal: true, date: '2026-01-03' });
    expect(service.tourSummary(tour.id).due).toBe(900000);
  });
});
