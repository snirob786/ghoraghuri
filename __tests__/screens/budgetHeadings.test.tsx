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
    expect(screen.getByLabelText(/^Tour balance, /)).toBeTruthy();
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

  it('the tour list heads with the budget across trips and keeps the owner line small', async () => {
    const { show } = await tripWithHotels();
    await show(<Tours />);
    expect(screen.getByLabelText('Budget ৳20,000')).toBeTruthy();
    expect(screen.getByLabelText('Spent ৳17,000')).toBeTruthy();
    expect(screen.getByLabelText('Left ৳3,000')).toBeTruthy();
    expect(screen.getByText(/Across tours, you (owe|are owed)/)).toBeTruthy();
  });

  it('each tour row shows what is left of its budget instead of the owner balance', async () => {
    const { show } = await tripWithHotels();
    await show(<Tours />);
    expect(screen.getByLabelText('Budget left ৳3,000')).toBeTruthy();
    expect(screen.getByText('Spent ৳17,000 of ৳20,000')).toBeTruthy();
  });

  it('across trips, budget, spent and left cover the same trips and the rest is said separately', async () => {
    const { service, show } = await tripWithHotels();
    // A second trip with no budget at all, with ৳5,000 spent.
    const other = service.startTour('Sajek', 'Nirob', '2026-02-01');
    const owner = service.tourSummary(other.id).members[0].id;
    service.addExpense({ tourId: other.id, title: 'Jeep', category: 'Transport', amount: 500000, payerId: owner, sharedBy: [owner], date: '2026-02-02' });
    await show(<Tours />);
    expect(screen.getByLabelText('Budget ৳20,000')).toBeTruthy();
    expect(screen.getByLabelText('Spent ৳17,000')).toBeTruthy();
    expect(screen.getByLabelText('Left ৳3,000')).toBeTruthy();
    expect(screen.getByText('Another ৳5,000 spent on trips without a budget')).toBeTruthy();
  });

  it('a row that has used its whole budget says left ৳0, not unused', async () => {
    const { service, show } = await tripWithHotels();
    const [a] = service.tourSummary(mockParams.id).expenses;
    service.updateExpense(a.id, { tourId: a.tourId, title: a.title, category: a.category, amount: a.amount + 300000, sharedBy: Object.keys(a.shares), date: a.date, payments: a.payments });
    await show(<Tours />);
    expect(screen.getByText('Left ৳0')).toBeTruthy();
    expect(screen.queryByText(/Unused/)).toBeNull();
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

  it('Overview says the tour balance once', async () => {
    const { show } = await tripWithHotels();
    await show(<Overview />);
    expect(screen.getAllByLabelText(/^Tour balance/)).toHaveLength(1);
  });

  it('the paid figure never goes below zero', async () => {
    await render(<CostSummary spent={50000} due={80000} balance={0} treasury={null} />);
    expect(screen.getByLabelText('Paid ৳0')).toBeTruthy();
  });

  it('shows no road before anything costs money', async () => {
    await render(<CostSummary spent={0} due={0} balance={0} treasury={null} />);
    expect(screen.queryByTestId('rickshaw-road', { includeHiddenElements: true })).toBeNull();
  });

  it('puts the rickshaw on the road once there is a cost', async () => {
    await render(<CostSummary spent={1700000} due={900000} balance={0} treasury={null} />);
    expect(screen.getByTestId('rickshaw-road', { includeHiddenElements: true })).toBeTruthy();
  });
});

describe('the tour balance says whether the money covers what is due', () => {
  // Cost ৳17,000, ৳9,000 of it still due, ৳6,970 short with the treasurer.
  const panel = (balance: number, treasury: number | null) =>
    render(<CostSummary spent={1700000} due={900000} balance={balance} treasury={treasury} />);

  it('is a red minus figure with the words when the cash is short of the dues', async () => {
    await panel(-1597000, -697000);
    expect(screen.getByLabelText('Tour balance, short ৳15,970')).toBeTruthy();
    const figure = StyleSheet.flatten(screen.getByText('−৳15,970').props.style);
    expect(figure.color).toBe(colors.owesOnTeal);
    expect(figure.fontSize).toBeGreaterThan(18);
    expect(screen.getByText('short after dues')).toBeTruthy();
  });

  it('is a green plus figure with the words when the cash covers the dues', async () => {
    await panel(50000, 950000);
    expect(screen.getByLabelText('Tour balance, ৳500 left after dues')).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByText('+৳500').props.style).color).toBe(colors.getsOnTeal);
    expect(screen.getByText('left after dues')).toBeTruthy();
  });

  it('is plain and even at zero', async () => {
    await panel(0, null);
    expect(screen.getByLabelText('Tour balance, even')).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByText('৳0', { exact: true }).props.style).color).toBe(colors.surface);
  });

  it('keeps cost, paid and due plain, and lists what is due and what the treasury holds', async () => {
    await panel(-1597000, -697000);
    expect(StyleSheet.flatten(screen.getByText('৳8,000').props.style).color).toBe(colors.surface);
    expect(StyleSheet.flatten(screen.getByText('৳17,000').props.style).color).toBe(colors.surface);
    expect(screen.getByLabelText('Due ৳9,000')).toBeTruthy();
    expect(screen.getByLabelText('In treasury −৳6,970')).toBeTruthy();
  });

  it('leaves the treasury out when nobody holds the tour money', async () => {
    await panel(-900000, null);
    expect(screen.getByLabelText('Due ৳9,000')).toBeTruthy();
    expect(screen.queryByLabelText(/^In treasury/)).toBeNull();
  });
});
