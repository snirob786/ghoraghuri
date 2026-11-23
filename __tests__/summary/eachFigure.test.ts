import { perPersonFigure } from '../../src/summary/format';
import { setupApp } from '../helpers/appDb';

async function three(amounts: number[]) {
  const { service } = await setupApp();
  const tour = service.startTour('Trip', 'Nirob', '2026-01-01');
  const all = [service.tourSummary(tour.id).members[0].id, service.addMember(tour.id, 'Ayon', false).id, service.addMember(tour.id, 'Dip', false).id];
  for (const amount of amounts) {
    service.addExpense({ tourId: tour.id, title: 'Food', category: 'Food', amount, payerId: all[0], sharedBy: all, date: '2026-01-02' });
  }
  return perPersonFigure(service.tourSummary(tour.id)).each;
}

it('gives no each figure when leftover paisa pile up on the same people', async () => {
  expect(await three([10000, 10000, 10000])).toBeNull(); // really 100.02, 99.99, 99.99
});

it('still gives one when every share is exactly equal', async () => {
  expect(await three([30000, 15000])).toBe(15000);
});
