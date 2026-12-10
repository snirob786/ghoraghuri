import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { exportAll, importAll } from '../../src/backup/backup';
import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import { createTourService } from '../../src/services/tourService';
import ExpenseForm from '../../src/screens/ExpenseForm';
import Expenses from '../../src/screens/Expenses';
import Overview from '../../src/screens/Overview';
import { treasureLeft } from '../../src/summary/format';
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

/** Nirob is the treasurer. Ayon hands him ৳2,000. Nirob pays a ৳6,500 bus and ৳300 of sweets; Ayon pays a ৳500 lunch. */
async function trip() {
  const app = await setupApp();
  const { service } = app;
  const tour = service.startTour('Rangamati', 'Nirob', '2026-12-10', '2026-12-13', true);
  const nirob = service.tourSummary(tour.id).members[0].id;
  const ayon = service.addMember(tour.id, 'Ayon', false).id;
  const all = [nirob, ayon];
  service.recordContribution(tour.id, ayon, nirob, 200000, '2026-12-01');
  const bus = service.addExpense({ tourId: tour.id, title: 'Bus', category: 'Transport', amount: 650000, payerId: nirob, sharedBy: all, date: '2026-12-02' });
  service.addExpense({ tourId: tour.id, title: 'Sweets', category: 'Food', amount: 30000, payerId: nirob, sharedBy: all, date: '2026-12-10' });
  service.addExpense({ tourId: tour.id, title: 'Lunch', category: 'Food', amount: 50000, payerId: ayon, sharedBy: all, date: '2026-12-10' });
  mockParams = { id: tour.id };
  const show = (el: ReactElement) => render(withInsets(withSnackbar(app.ui(el))));
  const own = (id: string) => {
    const e = service.tourSummary(tour.id).expenses.find((x) => x.id === id)!;
    service.updateExpense(id, {
      tourId: tour.id, title: e.title, category: e.category, amount: e.amount, sharedBy: Object.keys(e.shares), date: e.date,
      payments: [{ payerId: e.payerId!, amount: e.amount, date: e.date, kind: 'full', from: 'own' }],
    });
  };
  return { ...app, tour, nirob, ayon, bus, show, own };
}

describe('tour money and own money', () => {
  it('counts a treasurer payment as tour money unless it is marked as own money', async () => {
    const { service, tour, nirob, bus, own } = await trip();
    // ৳2,000 in, ৳6,800 paid from it: nothing is left.
    expect(service.tourSummary(tour.id).pots[nirob]).toBe(200000 - 680000);
    expect(treasureLeft(service.tourSummary(tour.id))).toBe(0);
    own(bus.id);
    // Only the ৳300 sweets came from the tour money now.
    expect(service.tourSummary(tour.id).pots[nirob]).toBe(170000);
    expect(treasureLeft(service.tourSummary(tour.id))).toBe(170000);
  });

  it('never changes who owes whom', async () => {
    const { service, tour, bus, own } = await trip();
    const before = service.tourSummary(tour.id).balances;
    own(bus.id);
    expect(service.tourSummary(tour.id).balances).toEqual(before);
  });

  it('the tour balance goes up with each advance and down with each tour-money payment', async () => {
    const { service, tour, nirob, ayon, bus, own, show } = await trip();
    own(bus.id);
    const first = await show(<Overview />);
    expect(screen.getByLabelText('Tour balance, ৳1,700, tour money in hand')).toBeTruthy();
    first.unmount();
    service.recordContribution(tour.id, ayon, nirob, 100000, '2026-12-10');
    const second = await show(<Overview />);
    expect(screen.getByLabelText('Tour balance, ৳2,700, tour money in hand')).toBeTruthy();
    second.unmount();
    service.addExpense({ tourId: tour.id, title: 'Tea', category: 'Food', amount: 20000, payerId: nirob, sharedBy: [nirob, ayon], date: '2026-12-10' });
    await show(<Overview />);
    expect(screen.getByLabelText('Tour balance, ৳2,500, tour money in hand')).toBeTruthy();
  });

  it('a payment by someone who is not a treasurer never touches the tour money', async () => {
    const { service, tour, nirob } = await trip();
    const pot = service.tourSummary(tour.id).pots[nirob];
    const ayon = service.tourSummary(tour.id).members.find((m) => m.name === 'Ayon')!.id;
    service.addExpense({ tourId: tour.id, title: 'Boat', category: 'Transport', amount: 100000, payerId: ayon, sharedBy: [nirob, ayon], date: '2026-12-11' });
    expect(service.tourSummary(tour.id).pots[nirob]).toBe(pot);
  });

  it('refuses a payment source it does not know', async () => {
    const { service, tour, nirob } = await trip();
    expect(() =>
      service.addExpense({
        tourId: tour.id, title: 'X', category: 'Food', amount: 1000, sharedBy: [nirob], date: '2026-12-10',
        payments: [{ payerId: nirob, amount: 1000, date: '2026-12-10', kind: 'full', from: 'bank' as never }],
      }),
    ).toThrow(/tour money or the payer's own money/);
  });

  it('the expense list says when a payment came from own money', async () => {
    const { bus, own, show } = await trip();
    own(bus.id);
    await show(<Expenses />);
    expect(screen.getByText(/Nirob paid from own money/)).toBeTruthy();
    expect(screen.getAllByText(/Nirob paid · /).length).toBeGreaterThan(0);
  });
});

describe('the expense form', () => {
  it('offers Tour money or Own money when the treasurer paid, and saves own money', async () => {
    const { service, tour, nirob, show } = await trip();
    await show(<ExpenseForm />);
    await fireEvent.changeText(screen.getByLabelText('Amount'), '400');
    await fireEvent.changeText(screen.getByLabelText('What for'), 'Fuel');
    await fireEvent.press(screen.getByRole('button', { name: 'Paid by Nirob' }));
    expect(screen.getByRole('button', { name: 'Paid from tour money' }).props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Paid from own money' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save expense' }));
    const fuel = service.tourSummary(tour.id).expenses.find((e) => e.title === 'Fuel')!;
    expect(fuel.payerId).toBe(nirob);
    expect(fuel.payments).toEqual([{ payerId: nirob, amount: 40000, date: expect.any(String), kind: 'full', from: 'own' }]);
  });

  it('reopens an own-money expense with Own money chosen, not as paid in parts', async () => {
    const { tour, bus, own, show } = await trip();
    own(bus.id);
    mockParams = { id: tour.id, expenseId: bus.id };
    await show(<ExpenseForm />);
    expect(screen.getByRole('button', { name: 'Paid from own money' }).props.accessibilityState.selected).toBe(true);
    expect(screen.getByLabelText('Paid in parts').props.value).toBe(false);
  });

  it('switching back to Tour money saves a plain payment again', async () => {
    const { service, tour, bus, own, show } = await trip();
    own(bus.id);
    mockParams = { id: tour.id, expenseId: bus.id };
    await show(<ExpenseForm />);
    await fireEvent.press(screen.getByRole('button', { name: 'Paid from tour money' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save expense' }));
    expect(service.tourSummary(tour.id).expenses.find((e) => e.id === bus.id)!.payments).toBeUndefined();
  });

  it('does not offer the choice when someone who is not a treasurer paid', async () => {
    const { show } = await trip();
    await show(<ExpenseForm />);
    await fireEvent.press(screen.getByRole('button', { name: 'Paid by Ayon' }));
    expect(screen.queryByRole('button', { name: 'Paid from own money' })).toBeNull();
  });
});

describe('backup', () => {
  it('keeps where each payment came from', async () => {
    const { db, service, tour, nirob, bus, own } = await trip();
    own(bus.id);
    const json = exportAll(db);
    const fresh = await createTestDb();
    migrate(fresh);
    importAll(fresh, json);
    let n = 0;
    const restored = createTourService(createRepo(fresh, () => `r-${++n}`, () => '2026-12-11T00:00:00.000Z'));
    expect(restored.tourSummary(tour.id).pots[nirob]).toBe(service.tourSummary(tour.id).pots[nirob]);
    expect(restored.tourSummary(tour.id).expenses.find((e) => e.id === bus.id)!.payments![0].from).toBe('own');
  });
});
