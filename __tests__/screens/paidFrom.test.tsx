import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { exportAll, importAll } from '../../src/backup/backup';
import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import { createTourService } from '../../src/services/tourService';
import ExpenseForm from '../../src/screens/ExpenseForm';
import Expenses from '../../src/screens/Expenses';
import Overview from '../../src/screens/Overview';
import { setupApp } from '../helpers/appDb';
import { withInsets } from '../helpers/safeArea';
import { withSnackbar } from '../helpers/snackbar';
import { createTestDb } from '../helpers/testDb';

let mockParams: { id: string; expenseId?: string } = { id: '' };
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('../../src/navigation/router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
  usePreventRemove: () => () => {},
}));
jest.mock('@react-native-clipboard/clipboard', () => ({ __esModule: true, default: { setString: jest.fn() } }));
jest.mock('../../src/platform/photos', () => ({
  pickPhotos: jest.fn(),
  photoUri: (f: string) => `file:///docs/photos/${f}`,
  photoExists: jest.fn(() => Promise.resolve(true)),
}));

/**
 * Nirob is the treasurer. Before the tour he books a ৳6,500 bus himself. On the night of 10 Dec the tour starts and
 * Ayon hands him ৳2,000; he pays ৳300 of sweets on 11 Dec. Ayon pays a ৳500 lunch himself.
 */
async function trip({ started = true } = {}) {
  const app = await setupApp();
  const { service } = app;
  const tour = service.startTour('Rangamati', 'Nirob', '2026-12-10', '2026-12-13', true);
  const nirob = service.tourSummary(tour.id).members[0].id;
  const ayon = service.addMember(tour.id, 'Ayon', false).id;
  const all = [nirob, ayon];
  const bus = service.addExpense({ tourId: tour.id, title: 'Bus', category: 'Transport', amount: 650000, payerId: nirob, sharedBy: all, date: '2026-11-28' });
  if (started) service.restoreJourney(tour.id, new Date(2026, 11, 10, 23, 25).toISOString(), null);
  service.recordContribution(tour.id, ayon, nirob, 200000, '2026-12-10');
  const sweets = service.addExpense({ tourId: tour.id, title: 'Sweets', category: 'Food', amount: 30000, payerId: nirob, sharedBy: all, date: '2026-12-11' });
  service.addExpense({ tourId: tour.id, title: 'Lunch', category: 'Food', amount: 50000, payerId: ayon, sharedBy: all, date: '2026-12-11' });
  mockParams = { id: tour.id };
  const show = (el: ReactElement) => render(withInsets(withSnackbar(app.ui(el))));
  const choose = (id: string, from: 'tour' | 'own') => {
    const e = service.tourSummary(tour.id).expenses.find((x) => x.id === id)!;
    service.updateExpense(id, {
      tourId: tour.id, title: e.title, category: e.category, amount: e.amount, sharedBy: Object.keys(e.shares), date: e.date,
      payments: [{ payerId: e.payerId!, amount: e.amount, date: e.date, kind: 'full', from }],
    });
  };
  const treasure = () => service.tourSummary(tour.id).pots[nirob];
  return { ...app, tour, nirob, ayon, bus, sweets, show, choose, treasure };
}

describe('treasure or advance', () => {
  it('a booking before the tour starts is the treasurer\'s own advance; spending after it comes from the treasure', async () => {
    const { service, tour, nirob, treasure } = await trip();
    // ৳2,000 in, ৳300 of sweets out. The ৳6,500 bus was his advance.
    expect(treasure()).toBe(170000);
    const s = service.tourSummary(tour.id);
    expect(s.advances[nirob]).toBe(650000);
    expect(s.treasureSpent).toBe(30000);
  });

  it('before the tour starts nothing comes out of the treasure by itself', async () => {
    const { treasure } = await trip({ started: false });
    expect(treasure()).toBe(200000);
  });

  it('a choice on the payment wins over the start', async () => {
    const { bus, sweets, choose, treasure } = await trip();
    choose(sweets.id, 'own');
    expect(treasure()).toBe(200000);
    choose(bus.id, 'tour');
    expect(treasure()).toBe(200000 - 650000);
  });

  it('never changes who owes whom', async () => {
    const { service, tour, sweets, bus, choose } = await trip();
    const before = service.tourSummary(tour.id).balances;
    choose(sweets.id, 'own');
    choose(bus.id, 'tour');
    expect(service.tourSummary(tour.id).balances).toEqual(before);
  });

  it('a payment by someone who is not a treasurer never touches the treasure', async () => {
    const { service, tour, ayon, nirob, treasure } = await trip();
    const before = treasure();
    service.addExpense({ tourId: tour.id, title: 'Boat', category: 'Transport', amount: 100000, payerId: ayon, sharedBy: [nirob, ayon], date: '2026-12-12' });
    expect(treasure()).toBe(before);
    expect(service.tourSummary(tour.id).advances[ayon]).toBe(150000);
  });

  it('refuses a payment source it does not know', async () => {
    const { service, tour, nirob } = await trip();
    expect(() =>
      service.addExpense({
        tourId: tour.id, title: 'X', category: 'Food', amount: 1000, sharedBy: [nirob], date: '2026-12-11',
        payments: [{ payerId: nirob, amount: 1000, date: '2026-12-11', kind: 'full', from: 'bank' as never }],
      }),
    ).toThrow(/treasure or the payer's own advance/);
  });
});

describe('the treasure on Overview', () => {
  it('goes up with every amount added and down with every payment from it, below zero if need be', async () => {
    const { service, tour, nirob, ayon, show } = await trip();
    const first = await show(<Overview />);
    expect(screen.getByLabelText('Treasure, ৳1,700, cash in hand')).toBeTruthy();
    first.unmount();
    service.recordContribution(tour.id, ayon, nirob, 100000, '2026-12-11');
    const second = await show(<Overview />);
    expect(screen.getByLabelText('Treasure, ৳2,700, cash in hand')).toBeTruthy();
    second.unmount();
    service.addExpense({ tourId: tour.id, title: 'Jeep', category: 'Transport', amount: 300000, payerId: nirob, sharedBy: [nirob, ayon], date: '2026-12-12' });
    await show(<Overview />);
    expect(screen.getByLabelText('Treasure, minus ৳300, short: more paid from it than came in')).toBeTruthy();
    expect(screen.getByText('Treasurer Nirob paid ৳300 more than the treasure held')).toBeTruthy();
  });
});

describe('the expense list', () => {
  it('says where a treasurer\'s payment came from', async () => {
    const { show } = await trip();
    await show(<Expenses />);
    expect(screen.getByText(/Nirob paid from treasure · shared by 2/)).toBeTruthy();
    expect(screen.getByText(/Nirob paid as advance · shared by 2/)).toBeTruthy();
    // Anyone else simply paid.
    expect(screen.getByText(/^Ayon paid · shared by 2/)).toBeTruthy();
  });
});

describe('the expense form', () => {
  const fill = async (amount: string, title: string) => {
    await fireEvent.changeText(screen.getByLabelText('Amount'), amount);
    await fireEvent.changeText(screen.getByLabelText('What for'), title);
  };

  it('during the tour, a treasurer payment starts on Treasure and saves as a plain payment', async () => {
    const { service, tour, nirob, show } = await trip();
    await show(<ExpenseForm />);
    await fill('400', 'Fuel');
    await fireEvent.press(screen.getByRole('button', { name: 'Paid by Nirob' }));
    expect(screen.getByRole('button', { name: 'Paid from treasure' }).props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Save expense' }));
    const fuel = service.tourSummary(tour.id).expenses.find((e) => e.title === 'Fuel')!;
    expect(fuel.payerId).toBe(nirob);
    expect(fuel.payments).toBeUndefined();
  });

  it('choosing Advance saves the choice, and reopening shows it without "paid in parts"', async () => {
    const { service, tour, nirob, show } = await trip();
    const form = await show(<ExpenseForm />);
    await fill('400', 'Fuel');
    await fireEvent.press(screen.getByRole('button', { name: 'Paid by Nirob' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Paid as advance' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save expense' }));
    const fuel = service.tourSummary(tour.id).expenses.find((e) => e.title === 'Fuel')!;
    expect(fuel.payments).toEqual([{ payerId: nirob, amount: 40000, date: expect.any(String), kind: 'full', from: 'own' }]);
    form.unmount();
    mockParams = { id: tour.id, expenseId: fuel.id };
    await show(<ExpenseForm />);
    expect(screen.getByRole('button', { name: 'Paid as advance' }).props.accessibilityState.selected).toBe(true);
    expect(screen.getByLabelText('Paid in parts').props.value).toBe(false);
  });

  it('a booking dated before the tour started opens on Advance, and Treasure can still be chosen', async () => {
    const { service, tour, bus, show } = await trip();
    mockParams = { id: tour.id, expenseId: bus.id };
    await show(<ExpenseForm />);
    expect(screen.getByRole('button', { name: 'Paid as advance' }).props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Paid from treasure' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save expense' }));
    expect(service.tourSummary(tour.id).expenses.find((e) => e.id === bus.id)!.payments![0].from).toBe('tour');
  });

  it('does not offer the choice when someone who is not a treasurer paid', async () => {
    const { show } = await trip();
    await show(<ExpenseForm />);
    await fireEvent.press(screen.getByRole('button', { name: 'Paid by Ayon' }));
    expect(screen.queryByRole('button', { name: 'Paid as advance' })).toBeNull();
  });
});

describe('payments made in parts', () => {
  async function withHotel() {
    const app = await trip();
    const { service, tour, nirob, ayon } = app;
    // Booked before the tour: Nirob ৳2,000 and Ayon ৳1,000 of a ৳4,500 hotel.
    const hotel = service.addExpense({
      tourId: tour.id, title: 'Hotel', category: 'Stay', amount: 450000, sharedBy: [nirob, ayon], date: '2026-11-24',
      payments: [
        { payerId: nirob, amount: 200000, date: '2026-11-24', kind: 'advance' },
        { payerId: ayon, amount: 100000, date: '2026-11-24', kind: 'advance' },
      ],
    });
    return { ...app, hotel };
  }

  it('the treasurer\'s booking advance is his own and leaves the treasure alone', async () => {
    const { treasure } = await withHotel();
    expect(treasure()).toBe(170000);
  });

  it('each treasurer payment offers Treasure or Advance, by its date, and only theirs', async () => {
    const { service, tour, hotel, treasure, show } = await withHotel();
    mockParams = { id: tour.id, expenseId: hotel.id };
    await show(<ExpenseForm />);
    expect(screen.getByRole('button', { name: 'Payment 1 as advance' }).props.accessibilityState.selected).toBe(true);
    expect(screen.queryByRole('button', { name: 'Payment 2 as advance' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Payment 1 from treasure' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save expense' }));
    const saved = service.tourSummary(tour.id).expenses.find((e) => e.id === hotel.id)!;
    expect(saved.payments![0].from).toBe('tour');
    expect(saved.payments![1].from).toBeUndefined();
    expect(treasure()).toBe(170000 - 200000);
  });

  it('paying the rest at checkout during the tour comes from the treasure', async () => {
    const { service, tour, nirob, ayon, hotel, treasure } = await withHotel();
    service.updateExpense(hotel.id, {
      tourId: tour.id, title: 'Hotel', category: 'Stay', amount: 450000, sharedBy: [nirob, ayon], date: '2026-11-24',
      payments: [
        { payerId: nirob, amount: 200000, date: '2026-11-24', kind: 'advance' },
        { payerId: ayon, amount: 100000, date: '2026-11-24', kind: 'advance' },
        { payerId: nirob, amount: 150000, date: '2026-12-12', kind: 'balance' },
      ],
    });
    expect(treasure()).toBe(170000 - 150000);
  });
});

describe('backup', () => {
  it('keeps where each payment came from', async () => {
    const { db, service, tour, nirob, sweets, choose } = await trip();
    choose(sweets.id, 'own');
    const json = exportAll(db);
    const fresh = await createTestDb();
    migrate(fresh);
    importAll(fresh, json);
    let n = 0;
    const restored = createTourService(createRepo(fresh, () => `r-${++n}`, () => '2026-12-11T00:00:00.000Z'));
    expect(restored.tourSummary(tour.id).pots[nirob]).toBe(service.tourSummary(tour.id).pots[nirob]);
    expect(restored.tourSummary(tour.id).expenses.find((e) => e.id === sweets.id)!.payments![0].from).toBe('own');
  });
});
