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
  // The journey started on the night of 10 Dec: the bookings before it were advances, the sweets came from the treasure.
  service.restoreJourney(tour.id, new Date(2026, 11, 10, 23, 25).toISOString(), null);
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
    // Ayon's ৳2,000 in, the ৳300 sweets out.
    expect(s.pots[ids.nirob]).toBe(170000);
    expect(s.treasureSpent).toBe(30000);
    // Nirob: bus ৳6,500 + hotel advances ৳2,000 + ৳1,000 + his train ৳470. Arif's resort advance, Dip's tickets.
    expect(s.advances).toEqual({ [ids.nirob]: 997000, [ids.arif]: 200000, [ids.dip]: 188000 });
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

  it('each row shows the cash in hand and how much of the cost is paid', async () => {
    const { show } = await rangamati();
    await show(<Tours />);
    expect(screen.getByLabelText('৳1,700 in treasure')).toBeTruthy();
    expect(screen.getByText('Paid ৳14,150 of ৳24,350')).toBeTruthy();
    expect(screen.queryByText(/^Over ৳/)).toBeNull();
    expect(screen.queryByText(/Spent ৳24,350 of ৳2,000/)).toBeNull();
  });

  it('each row shows the whole date range', async () => {
    const { show } = await rangamati();
    await show(<Tours />);
    expect(screen.getByText(/You are owed ৳3,400 · 10 – 13 Dec 2026|You are owed ৳3,400 · 10 Dec – 13 Dec 2026/)).toBeTruthy();
  });

  it('has no treasurer warning while the treasure holds money', async () => {
    const { show } = await rangamati();
    await show(<Tours />);
    expect(screen.queryByText(/^Treasurer (is short|paid)/)).toBeNull();
  });
});

describe('Overview', () => {
  it('leads with the treasure: Ayon\'s ৳2,000 in, the ৳300 sweets out', async () => {
    const { show } = await rangamati();
    await show(<Overview />);
    expect(screen.getByLabelText('Treasure, ৳1,700, cash in hand')).toBeTruthy();
    expect(screen.getByLabelText('Into treasure ৳2,000')).toBeTruthy();
    expect(screen.getByLabelText('Spent from treasure ৳300')).toBeTruthy();
    expect(screen.getByLabelText('Paid ৳14,150')).toBeTruthy();
    expect(screen.getByLabelText('Paid as advances ৳13,850')).toBeTruthy();
    expect(screen.getByLabelText('Due ৳10,200')).toBeTruthy();
    expect(screen.getByText('Treasurer Nirob holds ৳1,700')).toBeTruthy();
  });

  it('each balance row adds up on screen: advance + into treasure - share, and the treasurer holds the cash', async () => {
    const { show } = await rangamati();
    await show(<Overview />);
    // Ayon: paid 2,000 - cost 4,870 = -2,870. Nirob: 9,970 - 4,870 - 1,700 held = +3,400. Dip: 1,880 - 4,870 = -2,990.
    // Ayon (into treasure) and Arif (resort advance) both paid ৳2,000.
    expect(screen.getAllByText('Paid ৳2,000 · Cost ৳4,870')).toHaveLength(2);
    expect(screen.getByText('advance ৳0 · into treasure ৳2,000')).toBeTruthy();
    expect(screen.getByText('Paid ৳9,970 · Cost ৳4,870')).toBeTruthy();
    expect(screen.getByText('advance ৳9,970 · into treasure ৳0 · holds ৳1,700')).toBeTruthy();
    expect(screen.getByText('Paid ৳1,880 · Cost ৳4,870')).toBeTruthy();
    expect(screen.getAllByText('Paid ৳0 · Cost ৳4,870')).toHaveLength(1);
    // Everyone: 15,850 paid against 24,350 cost: the treasure's 1,700 less the 10,200 still due.
    expect(screen.getByLabelText('Everyone, paid ৳15,850, cost ৳24,350')).toBeTruthy();
    expect(screen.getByText(/Paid − cost = treasure ৳1,700 − still due ৳10,200/)).toBeTruthy();
  });

  it('lists what is still due, booking by booking', async () => {
    const { show } = await rangamati();
    await show(<Overview />);
    expect(screen.getByRole('header', { name: 'Still due' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rangadip Resort, ৳7,700 due of ৳10,700' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Parjatan Corporation Hotel, ৳2,500 due of ৳4,500' })).toBeTruthy();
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
