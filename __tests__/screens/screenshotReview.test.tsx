import { render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import Overview from '../../src/screens/Overview';
import Packing from '../../src/screens/Packing';
import Tours from '../../src/screens/Tours';
import { setupApp } from '../helpers/appDb';
import { withInsets } from '../helpers/safeArea';
import { withSnackbar } from '../helpers/snackbar';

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
 * The Rangamati trip from the owner's screenshots. Nirob is the treasurer and holds Ayon's ৳2,000 advance. Total cost
 * ৳24,350; ৳14,150 paid and ৳10,200 still due to the two hotels. Each share is ৳4,870. Nirob gets ৳3,400.
 */
async function rangamati() {
  const app = await setupApp();
  const { service } = app;
  const tour = service.startTour('Rangamati 2026', 'Nirob', '2026-12-10', '2026-12-13', true);
  const nirob = service.tourSummary(tour.id).members[0].id;
  const [sagar, dip, ayon, arif] = ['Sagar Da', 'Dip Da', 'Ayon Vai', 'Arif Vai'].map((n) => service.addMember(tour.id, n, false).id);
  const all = [nirob, sagar, dip, ayon, arif];
  service.recordContribution(tour.id, ayon, nirob, 200000, '2026-11-20');
  const add = (title: string, category: string, amount: number, payerId: string, sharedBy: string[], date: string) =>
    service.addExpense({ tourId: tour.id, title, category, amount, payerId, sharedBy, date });
  const booked = (title: string, amount: number, paid: [string, number][], date: string) =>
    service.addExpense({
      tourId: tour.id, title, category: 'Stay', amount, sharedBy: all, date,
      payments: paid.map(([payerId, a]) => ({ payerId, amount: a, date, kind: 'advance' as const })),
    });
  booked('Parjatan Corporation Hotel', 450000, [[nirob, 200000]], '2026-11-24');
  booked('Rangadip Resort', 1070000, [[nirob, 100000], [arif, 200000]], '2026-11-25');
  add('Dhaka to Rangamati Ticket', 'Transport', 650000, nirob, all, '2026-11-28');
  add('Return Train Ticket', 'Transport', 188000, dip, [sagar, dip, ayon, arif], '2026-12-03');
  add('Return Train Ticket', 'Transport', 47000, nirob, [nirob], '2026-12-03');
  add('Comilla Bus Stoppage Sweets', 'Food', 30000, nirob, all, '2026-12-11');
  mockParams = { id: tour.id };
  const show = (el: ReactElement) => render(withInsets(withSnackbar(app.ui(el))));
  return { ...app, tour, ids: { nirob, sagar, dip, ayon, arif }, show };
}

describe('the numbers in the screenshots', () => {
  it('match the app', async () => {
    const { service, tour, ids } = await rangamati();
    const s = service.tourSummary(tour.id);
    expect(s.budget.spent).toBe(2435000);
    expect(s.due).toBe(1020000);
    expect(s.balances[ids.nirob]).toBe(340000);
    expect(s.balances[ids.ayon]).toBe(-287000);
    expect(s.pots[ids.nirob]).toBe(-827000);
  });
});

describe('the tour list follows the cash book, not an advance used as a budget', () => {
  it('heads with total cost, paid and due, never "Budget" or "Over by"', async () => {
    const { show } = await rangamati();
    await show(<Tours />);
    expect(screen.getByLabelText('Total cost ৳24,350')).toBeTruthy();
    expect(screen.getByLabelText('Paid ৳14,150')).toBeTruthy();
    expect(screen.getByLabelText('Due ৳10,200')).toBeTruthy();
    expect(screen.queryByLabelText(/^(Budget|Over by|Left) ৳/)).toBeNull();
    expect(screen.getByText('Across tours, you are owed ৳3,400')).toBeTruthy();
  });

  it('each row shows what is still due and how much of the cost is paid', async () => {
    const { show } = await rangamati();
    await show(<Tours />);
    expect(screen.getByLabelText('৳10,200 still due')).toBeTruthy();
    expect(screen.getByText('Paid ৳14,150 of ৳24,350')).toBeTruthy();
    expect(screen.queryByText(/^Over ৳/)).toBeNull();
    expect(screen.queryByText(/Spent ৳24,350 of ৳2,000/)).toBeNull();
  });

  it('each row shows the whole date range', async () => {
    const { show } = await rangamati();
    await show(<Tours />);
    expect(screen.getByText(/You are owed ৳3,400 · 10 – 13 Dec 2026|You are owed ৳3,400 · 10 Dec – 13 Dec 2026/)).toBeTruthy();
  });

  it('says the treasurer paid extra, not that money is missing', async () => {
    const { show } = await rangamati();
    await show(<Tours />);
    expect(screen.queryByText('Treasurer is short')).toBeNull();
    expect(screen.getByText('Treasurer paid ৳8,270 extra')).toBeTruthy();
  });
});

describe('Overview', () => {
  it('each balance row adds up on screen, advances included', async () => {
    const { show } = await rangamati();
    await show(<Overview />);
    // Ayon: 0 paid + 2,000 given - 4,870 share = -2,870. Nirob: 10,270 paid - 2,000 received - 4,870 share = +3,400.
    expect(screen.getByText('paid ৳0 · gave ৳2,000 · share ৳4,870')).toBeTruthy();
    expect(screen.getByText('paid ৳10,270 · got ৳2,000 · share ৳4,870')).toBeTruthy();
    expect(screen.getByText('paid ৳0 · share ৳4,870')).toBeTruthy();
  });

  it('says the treasurer covered the gap from their own money', async () => {
    const { show } = await rangamati();
    await show(<Overview />);
    expect(screen.queryByText(/is short/)).toBeNull();
    expect(screen.getByText('Treasurer Nirob paid ৳8,270 more than the tour money')).toBeTruthy();
    expect(screen.getByText(/choose Own money/)).toBeTruthy();
  });
});

describe('Packing suggestions', () => {
  it('does not suggest Medicine when medicine is already on the list', async () => {
    const { service, tour, show } = await rangamati();
    service.addPackingItem(tour.id, 'Paracetamol tabs');
    await show(<Packing />);
    expect(screen.queryByText('Medicine')).toBeNull();
  });

  it('still suggests Medicine on a list without any', async () => {
    const { service, tour, show } = await rangamati();
    service.addPackingItem(tour.id, 'Towel');
    await show(<Packing />);
    expect(screen.getByText('Medicine')).toBeTruthy();
  });
});
