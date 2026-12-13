import { buildLedger, spendingByDay } from '../../src/summary/ledger';
import { tourMoney } from '../../src/summary/format';
import { setupApp } from '../helpers/appDb';

/** Rangamati: Nirob (treasurer) booked the bus and two hotel advances before the tour; Arif and Dip paid their own. */
async function rangamati() {
  const { service } = await setupApp();
  const tour = service.startTour('Rangamati 2026', 'Nirob', '2026-12-10', '2026-12-13', true);
  const nirob = service.tourSummary(tour.id).members[0].id;
  const [sagar, dip, ayon, arif] = ['Sagar Da', 'Dip Da', 'Ayon Vai', 'Arif Vai'].map((n) => service.addMember(tour.id, n, false).id);
  const all = [nirob, sagar, dip, ayon, arif];
  const booked = (title: string, amount: number, paid: [string, number][], date: string) =>
    service.addExpense({ tourId: tour.id, title, category: 'Stay', amount, sharedBy: all, date, payments: paid.map(([payerId, a]) => ({ payerId, amount: a, date, kind: 'advance' as const })) });
  booked('Parjatan Corporation Hotel', 450000, [[nirob, 200000]], '2026-11-24');
  booked('Rangadip Resort', 1070000, [[nirob, 100000], [arif, 200000]], '2026-11-25');
  service.addExpense({ tourId: tour.id, title: 'Bus', category: 'Transport', amount: 650000, payerId: nirob, sharedBy: all, date: '2026-11-28' });
  service.addExpense({ tourId: tour.id, title: 'Train', category: 'Transport', amount: 188000, payerId: dip, sharedBy: [sagar, dip, ayon, arif], date: '2026-12-03' });
  service.addExpense({ tourId: tour.id, title: 'Train', category: 'Transport', amount: 47000, payerId: nirob, sharedBy: [nirob], date: '2026-12-03' });
  service.restoreJourney(tour.id, new Date(2026, 11, 10, 23, 25).toISOString(), null);
  service.recordContribution(tour.id, ayon, nirob, 200000, '2026-12-10');
  service.addExpense({ tourId: tour.id, title: 'Sweets', category: 'Food', amount: 30000, payerId: nirob, sharedBy: all, date: '2026-12-11' });
  return { service, tour, nirob, ayon };
}

describe('the balance sheet', () => {
  it('money in less money out is the treasure\'s cash, and the totals match the Overview', async () => {
    const { service, tour } = await rangamati();
    const s = service.tourSummary(tour.id);
    const l = buildLedger(s);
    // In: advances ৳13,850 + Ayon's ৳2,000. Out: the same advances + ৳300 of sweets.
    expect(l.in).toBe(1585000);
    expect(l.out).toBe(1415000);
    expect(l.cash).toBe(170000);
    expect(l.cash).toBe(tourMoney(s));
    expect(l.advances).toBe(1385000);
    expect(l.treasureIn).toBe(200000);
    expect(l.treasureOut).toBe(30000);
    expect(l.dues.map((d) => [d.expense.title, d.left])).toEqual([['Rangadip Resort', 770000], ['Parjatan Corporation Hotel', 250000]]);
  });

  it('lists everything oldest first: an advance is in and out on one line, treasure spending is out only', async () => {
    const { service, tour } = await rangamati();
    const l = buildLedger(service.tourSummary(tour.id));
    expect(l.entries.map((e) => e.title)).toEqual([
      'Parjatan Corporation Hotel', 'Rangadip Resort', 'Rangadip Resort', 'Bus', 'Train', 'Train', 'Ayon Vai', 'Sweets',
    ]);
    expect(l.entries.find((e) => e.title === 'Bus')).toEqual(expect.objectContaining({ in: 650000, out: 650000, kind: 'advance', detail: 'Nirob paid it as an advance' }));
    expect(l.entries.find((e) => e.title === 'Sweets')).toEqual(expect.objectContaining({ in: 0, out: 30000, kind: 'from-treasure' }));
    expect(l.entries.find((e) => e.title === 'Ayon Vai')).toEqual(expect.objectContaining({ in: 200000, out: 0, kind: 'into-treasure', detail: 'Into the treasure' }));
  });

  it('keeps cash moved between two treasurers out of it, and counts settle-up with the treasure', async () => {
    const { service, tour, nirob, ayon } = await rangamati();
    const sagar = service.tourSummary(tour.id).members.find((m) => m.name === 'Sagar Da')!.id;
    service.setPotHolder(tour.id, sagar, true);
    service.recordContribution(tour.id, nirob, sagar, 50000, '2026-12-12');
    service.recordPayment(tour.id, ayon, nirob, 10000, '2026-12-12');
    const s = service.tourSummary(tour.id);
    const l = buildLedger(s);
    expect(l.entries.some((e) => e.title === 'Nirob' && e.date === '2026-12-12')).toBe(false);
    expect(l.entries.find((e) => e.title === 'Ayon Vai paid back')).toEqual(expect.objectContaining({ in: 10000, kind: 'settle' }));
    expect(l.cash).toBe(tourMoney(s));
  });

  it('adds up spending per day for the chart', async () => {
    const { service, tour } = await rangamati();
    const days = spendingByDay(buildLedger(service.tourSummary(tour.id)));
    expect(days[0]).toEqual({ date: '2026-11-24', out: 200000 });
    expect(days.find((d) => d.date === '2026-12-03')).toEqual({ date: '2026-12-03', out: 235000 });
    expect(days.slice(-1)[0]).toEqual({ date: '2026-12-11', out: 30000 });
  });
});
