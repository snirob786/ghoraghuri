import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import type { ReactElement } from 'react';
import Overview from '../../src/screens/Overview';
import Tours from '../../src/screens/Tours';
import { CostSummary } from '../../src/ui/Summary';
import { setupApp } from '../helpers/appDb';
import { withInsets } from '../helpers/safeArea';
import { withSnackbar } from '../helpers/snackbar';
import { colors } from '../../src/theme/tokens';

let mockParams: { id: string } = { id: '' };
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('../../src/navigation/router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
  usePreventRemove: () => () => {},
}));
jest.mock('@react-native-clipboard/clipboard', () => ({ __esModule: true, default: { setString: jest.fn() } }));

/**
 * Budget ৳20,000. Two hotels (৳4,000 with a ৳2,000 advance, ৳10,000 with a ৳3,000 advance) and ৳3,000 of
 * transport paid by three people. Spent is the whole cost of every expense: ৳17,000. Paid so far ৳8,000.
 */
async function tripWithHotels() {
  const app = await setupApp();
  const { service } = app;
  const tour = service.startTour('Cox', 'Nirob', '2026-01-01');
  const me = service.tourSummary(tour.id).members[0].id;
  const treasurer = service.addMember(tour.id, 'Sagar Da', true).id;
  const [x, y] = ['Ayon', 'Dip'].map((n) => service.addMember(tour.id, n, false).id);
  const all = [me, treasurer, x, y];
  service.recordContribution(tour.id, me, treasurer, 2000000, '2026-01-01');
  const base = { tourId: tour.id, category: 'Stay', sharedBy: all, date: '2026-01-02' };
  const adv = (payerId: string, amount: number) => ({ payerId, amount, date: '2026-01-02', kind: 'advance' as const });
  service.addExpense({ ...base, title: 'Hotel A', amount: 400000, payments: [adv(treasurer, 200000)] });
  service.addExpense({ ...base, title: 'Hotel B', amount: 1000000, payments: [adv(me, 300000)] });
  service.addExpense({
    ...base, title: 'Bus', category: 'Transport', amount: 300000,
    payments: [x, y, treasurer].map((p) => ({ ...adv(p, 100000), kind: 'full' as const })),
  });
  mockParams = { id: tour.id };
  const show = (el: ReactElement) => render(withInsets(withSnackbar(app.ui(el))));
  return { ...app, tour, show };
}

describe('the tour heading leads with the tour balance, paid and total cost', () => {
  it('Overview shows the tour balance, what is paid and the total cost, with every expense in the total', async () => {
    const { show } = await tripWithHotels();
    await show(<Overview />);
    expect(screen.getByLabelText(/^Treasure, /)).toBeTruthy();
    expect(screen.getByLabelText('Paid ৳8,000')).toBeTruthy();
    expect(screen.getByLabelText('Total cost ৳17,000')).toBeTruthy();
  });

  it('Overview no longer shows the budget figures; the budget lives in the tour money card', async () => {
    const { show } = await tripWithHotels();
    await show(<Overview />);
    expect(screen.queryByLabelText(/^Budget ৳/)).toBeNull();
    expect(screen.queryByLabelText(/^(Spent|Left|Over by|Unused) ৳/)).toBeNull();
    expect(screen.queryByText(/Still to pay/)).toBeNull();
    expect(screen.getByText(/৳20,000 in/)).toBeTruthy();
  });

  it('Overview says nothing about the owner in the panel: it is about the tour', async () => {
    const { show } = await tripWithHotels();
    await show(<Overview />);
    expect(screen.queryByLabelText(/^You (owe|are owed) /)).toBeNull();
    expect(screen.queryByLabelText(/^Your balance/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'See how it adds up' })).toBeNull();
  });

  it('Overview shows everything as paid when every expense is paid', async () => {
    const { service, tour, show } = await tripWithHotels();
    const [a, b] = service.tourSummary(tour.id).expenses;
    const pay = (id: string, amount: number) => ({ payerId: id, amount, date: '2026-01-03', kind: 'balance' as const });
    const me = service.tourSummary(tour.id).members[0].id;
    service.updateExpense(a.id, { tourId: tour.id, title: a.title, category: a.category, amount: a.amount, sharedBy: Object.keys(a.shares), date: a.date, payments: [...a.payments!, pay(me, 200000)] });
    service.updateExpense(b.id, { tourId: tour.id, title: b.title, category: b.category, amount: b.amount, sharedBy: Object.keys(b.shares), date: b.date, payments: [...b.payments!, pay(me, 700000)] });
    await show(<Overview />);
    expect(screen.getByLabelText('Paid ৳17,000')).toBeTruthy();
  });

  it('the tour list heads with the same cash book as the tour: total cost, paid and due', async () => {
    const { show } = await tripWithHotels();
    await show(<Tours />);
    expect(screen.getByLabelText('Total cost ৳17,000')).toBeTruthy();
    expect(screen.getByLabelText('Paid ৳8,000')).toBeTruthy();
    expect(screen.getByLabelText('Due ৳9,000')).toBeTruthy();
    expect(screen.queryByLabelText(/^(Budget|Spent|Left|Over by) ৳/)).toBeNull();
    expect(screen.getByText(/Across tours, you (owe|are owed)/)).toBeTruthy();
  });

  it('each tour row shows the tour balance: the treasure while it holds money', async () => {
    const { show } = await tripWithHotels();
    await show(<Tours />);
    // ৳20,000 handed to Sagar Da. His ৳3,000 of bookings were paid before the tour started, so they are his advances.
    expect(screen.getByLabelText('৳20,000 in treasure')).toBeTruthy();
    expect(screen.getByText('Paid ৳8,000 of ৳17,000')).toBeTruthy();
  });

  it('across trips, the heading adds up every trip, with or without tour money', async () => {
    const { service, show } = await tripWithHotels();
    // A second trip with no tour money at all, with ৳5,000 spent and paid.
    const other = service.startTour('Sajek', 'Nirob', '2026-02-01');
    const owner = service.tourSummary(other.id).members[0].id;
    service.addExpense({ tourId: other.id, title: 'Jeep', category: 'Transport', amount: 500000, payerId: owner, sharedBy: [owner], date: '2026-02-02' });
    await show(<Tours />);
    expect(screen.getByLabelText('Total cost ৳22,000')).toBeTruthy();
    expect(screen.getByLabelText('Paid ৳13,000')).toBeTruthy();
    expect(screen.getByLabelText('Due ৳9,000')).toBeTruthy();
    expect(screen.getByLabelText('Paid in full')).toBeTruthy();
  });

  it('a row says what the owner owes even when no single person is owed it', async () => {
    const app = await setupApp();
    const { service } = app;
    const tour = service.startTour('Bandarban', 'Nirob', '2026-01-01');
    const me = service.tourSummary(tour.id).members[0].id;
    const [a, b] = ['Ayon', 'Dip'].map((n) => service.addMember(tour.id, n, false).id);
    service.addExpense({
      tourId: tour.id, title: 'Lunch', category: 'Food', amount: 300000, sharedBy: [me, a, b], date: '2026-01-02',
      payments: [a, b].map((p) => ({ payerId: p, amount: 150000, date: '2026-01-02', kind: 'full' as const })),
    });
    await render(withInsets(withSnackbar(app.ui(<Tours />))));
    expect(screen.getByText('You owe ৳1,000 · 1 Jan 2026')).toBeTruthy();
  });

  it('Overview says the treasure once', async () => {
    const { show } = await tripWithHotels();
    await show(<Overview />);
    expect(screen.getAllByLabelText(/^Treasure, /)).toHaveLength(1);
  });

  it('the paid figure never goes below zero', async () => {
    await render(<CostSummary treasureIn={0} treasureSpent={0} advances={0} treasure={0} spent={50000} due={80000} />);
    expect(screen.getByLabelText('Paid ৳0')).toBeTruthy();
  });

  it('shows no road before anything costs money', async () => {
    await render(<CostSummary treasureIn={0} treasureSpent={0} advances={0} treasure={0} spent={0} due={0} />);
    expect(screen.queryByTestId('rickshaw-road', { includeHiddenElements: true })).toBeNull();
  });

  it('puts the rickshaw on the road once there is a cost', async () => {
    await render(<CostSummary treasureIn={0} treasureSpent={0} advances={800000} treasure={0} spent={1700000} due={900000} />);
    expect(screen.getByTestId('rickshaw-road', { includeHiddenElements: true })).toBeTruthy();
  });
});

describe('the tour balance is the tour money in hand, never what is due', () => {
  // Cost ৳17,000 with ৳9,000 still due, so ৳8,000 is paid. The advance is the money people put in.
  // ৳8,000 paid: ৳1,000 from the treasure and ৳7,000 as advances.
  const panel = (treasure: number, advance = 300000) =>
    render(<CostSummary treasureIn={advance} treasureSpent={100000} advances={700000} treasure={treasure} spent={1700000} due={900000} />);

  it('is a green figure with the words while tour money is in hand, even with dues outstanding', async () => {
    await panel(300000);
    expect(screen.getByLabelText('Treasure, ৳3,000, cash in hand')).toBeTruthy();
    const figure = StyleSheet.flatten(screen.getAllByText('৳3,000')[0].props.style);
    expect(figure.color).toBe(colors.getsOnTeal);
    expect(figure.fontSize).toBeGreaterThan(18);
    expect(screen.getByText('cash in hand')).toBeTruthy();
  });

  it('is ৳0, not minus what is due, when no tour money is in hand', async () => {
    await panel(0, 0);
    expect(screen.getByLabelText('Treasure, ৳0, no cash in hand')).toBeTruthy();
    expect(screen.queryByText(/^[+−]৳/)).toBeNull();
    expect(screen.getByLabelText('Due ৳9,000')).toBeTruthy();
  });

  it('is a red minus when more was paid from the tour money than the advances recorded', async () => {
    await panel(-827000, 200000);
    expect(screen.getByLabelText('Treasure, minus ৳8,270, short: more paid from it than came in')).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByText('−৳8,270').props.style).color).toBe(colors.owesOnTeal);
  });

  it('lists the treasure rows, then paid, advances, due and total cost as plain rows', async () => {
    await panel(300000);
    for (const label of ['Into treasure ৳3,000', 'Spent from treasure ৳1,000', 'Paid ৳8,000', 'Paid as advances ৳7,000', 'Due ৳9,000', 'Total cost ৳17,000']) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    for (const value of ['৳3,000', '৳8,000', '৳9,000', '৳17,000']) {
      expect(StyleSheet.flatten(screen.getAllByText(value).slice(-1)[0].props.style).color).toBe(colors.surface);
    }
  });

  it('keeps the rows in cash-book order', async () => {
    await panel(300000);
    const order = screen.getAllByText(/^(Into treasure|Spent from treasure|Paid|Paid as advances|Due|Total cost)$/).map((n) => String(n.props.children));
    expect(order).toEqual(['Into treasure', 'Spent from treasure', 'Paid', 'Paid as advances', 'Due', 'Total cost']);
  });
});
