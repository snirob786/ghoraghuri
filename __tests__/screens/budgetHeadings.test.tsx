import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import type { ReactElement } from 'react';
import Overview from '../../src/screens/Overview';
import Tours from '../../src/screens/Tours';
import { GistSummary } from '../../src/ui/Gist';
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
    await render(<GistSummary cash={0} moneyIn={0} moneyOut={0} cost={50000} due={80000} onTreasure={noop} onSheet={noop} />);
    expect(screen.getByText('Paid ৳0')).toBeTruthy();
  });

  it('shows no road before anything costs money, but still the figures', async () => {
    await render(<GistSummary cash={0} moneyIn={0} moneyOut={0} cost={0} due={0} onTreasure={noop} onSheet={noop} />);
    expect(screen.queryByTestId('rickshaw-road', { includeHiddenElements: true })).toBeNull();
  });

  it('puts the rickshaw on the road once there is a cost', async () => {
    await render(<GistSummary cash={0} moneyIn={800000} moneyOut={800000} cost={1700000} due={900000} onTreasure={noop} onSheet={noop} />);
    expect(screen.getByTestId('rickshaw-road', { includeHiddenElements: true })).toBeTruthy();
  });
});

const noop = () => {};

describe('the gist leads with the treasure, then money in and out', () => {
  // ৳10,000 came in (৳3,000 into the treasure, ৳7,000 as advances); ৳8,000 went out; ৳9,000 of ৳17,000 is still due.
  const panel = (cash: number, onTreasure = noop, onSheet = noop) =>
    render(<GistSummary cash={cash} moneyIn={1000000} moneyOut={800000} cost={1700000} due={900000} onTreasure={onTreasure} onSheet={onSheet} />);

  it('is a large green figure with the words while cash is in hand, even with dues outstanding', async () => {
    await panel(200000);
    expect(screen.getByLabelText('Treasure, ৳2,000, cash in hand')).toBeTruthy();
    const figure = StyleSheet.flatten(screen.getByText('৳2,000').props.style);
    expect(figure.color).toBe(colors.getsOnTeal);
    expect(figure.fontSize).toBeGreaterThan(18);
  });

  it('is ৳0, not minus what is due, when no cash is in hand', async () => {
    await panel(0);
    expect(screen.getByLabelText('Treasure, ৳0, no cash in hand')).toBeTruthy();
    expect(screen.queryByText(/^[+−]৳/)).toBeNull();
  });

  it('is a red minus when more was paid from it than came in', async () => {
    await panel(-827000);
    expect(screen.getByLabelText('Treasure, minus ৳8,270, short: more paid from it than came in')).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByText('−৳8,270').props.style).color).toBe(colors.owesOnTeal);
  });

  it('shows Money in and Money out in English only, and the paid and due stretches of the cost', async () => {
    await panel(200000);
    expect(screen.getByText('Money in')).toBeTruthy();
    expect(screen.getByText('Money out')).toBeTruthy();
    // Bengali letters, not the ৳ sign: the app reads in plain English for everyone.
    expect(screen.queryAllByText(/[\u0980-\u09F2\u09F4-\u09FF]/)).toHaveLength(0);
    expect(screen.getByLabelText('Money in ৳10,000')).toBeTruthy();
    expect(screen.getByLabelText('Money out ৳8,000')).toBeTruthy();
    expect(screen.getByText('Paid ৳8,000')).toBeTruthy();
    expect(screen.getByText('Due ৳9,000')).toBeTruthy();
    expect(screen.getByText('of ৳17,000 total')).toBeTruthy();
  });

  it('opens the treasure from the figure, and the balance sheet from money in or out', async () => {
    const onTreasure = jest.fn();
    const onSheet = jest.fn();
    await panel(200000, onTreasure, onSheet);
    await fireEvent.press(screen.getByRole('button', { name: 'Treasure, ৳2,000, cash in hand' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Money in ৳10,000' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Money out ৳8,000' }));
    expect(onTreasure).toHaveBeenCalledTimes(1);
    expect(onSheet).toHaveBeenCalledTimes(2);
  });
});
