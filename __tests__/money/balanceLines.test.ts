import {balanceLines} from '../../src/summary/format';
import {setupApp} from '../helpers/appDb';

type Service = Awaited<ReturnType<typeof setupApp>>['service'];

/** A treasurer tour: cash handed in, advances to sellers, treasure spending after the start. */
async function tour() {
  const {service} = await setupApp();
  const t = service.startTour('Rangamati', 'Nirob', '2026-12-10', '2026-12-13', true);
  const nirob = service.tourSummary(t.id).members[0].id;
  const [sagar, dip, ayon] = ['Sagar Da', 'Dip Da', 'Ayon Vai'].map(n => service.addMember(t.id, n, false).id);
  const all = [nirob, sagar, dip, ayon];
  service.recordContribution(t.id, ayon, nirob, 600000, '2026-11-20');
  service.recordContribution(t.id, nirob, nirob, 55000, '2026-11-20');
  service.addExpense({
    tourId: t.id, title: 'Hotel', category: 'Stay', amount: 400000, sharedBy: all, date: '2026-11-24',
    payments: [
      {payerId: nirob, amount: 200000, date: '2026-11-24', kind: 'advance'},
      {payerId: dip, amount: 200000, date: '2026-11-24', kind: 'advance'},
    ],
  });
  service.restoreJourney(t.id, new Date(2026, 11, 10, 9, 0).toISOString(), null);
  service.addExpense({tourId: t.id, title: 'Boat', category: 'Transport', amount: 300000, payerId: nirob, sharedBy: all, date: '2026-12-11'});
  return {service, t, ids: {nirob, sagar, dip, ayon}};
}

const sum = (l: ReturnType<typeof balanceLines>) => l.paidIn + l.paidToOthers - l.share - l.holding - l.receivedBack;

/** Every member's lines add up to their balance, and no line is negative (holding may be: a short treasure). */
function expectAddsUp(service: Service, tourId: string) {
  const s = service.tourSummary(tourId);
  for (const m of s.members) {
    const l = balanceLines(s, m.id);
    expect({who: m.name, sum: sum(l)}).toEqual({who: m.name, sum: s.balances[m.id] ?? 0});
    for (const v of [l.paidIn, l.paidToOthers, l.share, l.receivedBack]) expect(v).toBeGreaterThanOrEqual(0);
  }
  return s;
}

describe('balanceLines', () => {
  it('adds up to the balance for everyone', async () => {
    const {service, t} = await tour();
    expectAddsUp(service, t.id);
  });

  it('shows the treasurer as paid in, less their share, less the treasure cash they hold', async () => {
    const {service, t, ids} = await tour();
    const n = balanceLines(service.tourSummary(t.id), ids.nirob);
    expect(n.paidIn).toBe(255000); // ৳2,000 advance + ৳550 into the treasure
    expect(n.holding).toBe(355000); // ৳6,000 + ৳550 handed in, less the ৳3,000 boat
    expect(n.share).toBe(175000);
    expect(n.paidToOthers).toBe(0);
    expect(n.receivedBack).toBe(0);
  });

  it('keeps adding up after settle-up payments, for the treasurer and for others', async () => {
    const {service, t, ids} = await tour();
    service.recordPayment(t.id, ids.sagar, ids.dip, 100000, '2026-12-14');
    service.recordPayment(t.id, ids.sagar, ids.nirob, 50000, '2026-12-14');
    const s = expectAddsUp(service, t.id);
    expect(balanceLines(s, ids.sagar).paidToOthers).toBe(150000);
    expect(balanceLines(s, ids.dip).receivedBack).toBe(100000);
  });

  it('adds up when one treasurer hands cash to another', async () => {
    const {service, t, ids} = await tour();
    const second = service.addMember(t.id, 'Rafi', true).id;
    service.recordContribution(t.id, ids.nirob, second, 100000, '2026-12-11');
    expectAddsUp(service, t.id);
  });

  it('adds up for the treasurer once the tour is settled', async () => {
    const {service, t} = await tour();
    for (const p of service.tourSummary(t.id).payments) service.recordPayment(t.id, p.fromId, p.toId, p.amount, '2026-12-14');
    expect(expectAddsUp(service, t.id).settled).toBe(true);
  });

  it('adds up for a treasurer who was removed', async () => {
    const {service, t, ids} = await tour();
    const rafi = service.addMember(t.id, 'Rafi', true).id;
    service.recordContribution(t.id, ids.ayon, rafi, 100000, '2026-12-11');
    service.addExpense({tourId: t.id, title: 'Tea', category: 'Food', amount: 60000, payerId: rafi, sharedBy: [ids.ayon], date: '2026-12-11'});
    // Rafi paid ৳600 from the treasure and received ৳1,000, so pays ৳400 back to even out before leaving.
    service.recordPayment(t.id, rafi, ids.ayon, 40000, '2026-12-12');
    service.removeMember(t.id, rafi);
    expectAddsUp(service, t.id);
  });
});
