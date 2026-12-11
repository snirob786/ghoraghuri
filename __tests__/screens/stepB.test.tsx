import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { describeActivity } from '../../src/features/activity/describe';
import { rowsToPayments, paymentRowStatus } from '../../src/features/expenses/paymentRows';
import ExpenseForm from '../../src/screens/ExpenseForm';
import Settle from '../../src/screens/Settle';
import { setupApp } from '../helpers/appDb';
import { withInsets } from '../helpers/safeArea';
import { withSnackbar } from '../helpers/snackbar';

let mockParams: Record<string, string> = {};
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('../../src/navigation/router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
  usePreventRemove: () => () => {},
}));
jest.mock('@react-native-clipboard/clipboard', () => ({ __esModule: true, default: { setString: jest.fn() } }));
jest.mock('../../src/platform/bkash', () => ({ openBkash: jest.fn() }));
jest.mock('../../src/platform/photos', () => ({
  pickPhotos: jest.fn(),
  photoUri: (f: string) => `file:///docs/photos/${f}`,
  photoExists: jest.fn(() => Promise.resolve(true)),
}));

async function trip() {
  const app = await setupApp();
  const { service } = app;
  const tour = service.startTour('Rangamati', 'Nirob', '2026-02-01', '2026-02-03', true);
  const nirob = service.tourSummary(tour.id).members[0].id;
  const ayon = service.addMember(tour.id, 'Ayon', false).id;
  mockParams = { id: tour.id };
  const show = (el: ReactElement) => render(withInsets(withSnackbar(app.ui(el))));
  const lastAt = () => app.repo.listActivity(tour.id).slice(-1)[0].at;
  return { ...app, tour, nirob, ayon, show, lastAt };
}

describe('on the day the tour starts', () => {
  it('a booking entered before the start is an advance; spending entered after it is from the treasure', async () => {
    const { service, tour, nirob, ayon, lastAt } = await trip();
    service.recordContribution(tour.id, ayon, nirob, 200000, '2026-02-01');
    const booking = service.addExpense({ tourId: tour.id, title: 'Boat booking', category: 'Transport', amount: 50000, payerId: nirob, sharedBy: [nirob, ayon], date: '2026-02-01' });
    // The tour starts half a second after the booking was entered, the same day.
    service.restoreJourney(tour.id, new Date(Date.parse(lastAt()) + 500).toISOString(), null);
    service.addExpense({ tourId: tour.id, title: 'Tea', category: 'Food', amount: 10000, payerId: nirob, sharedBy: [nirob, ayon], date: '2026-02-01' });
    const s = service.tourSummary(tour.id);
    expect(s.enteredBeforeStart).toEqual([booking.id]);
    expect(s.advances[nirob]).toBe(50000);
    expect(s.treasureSpent).toBe(10000);
    expect(s.pots[nirob]).toBe(190000);
  });

  it('the form opens that booking on Advance', async () => {
    const { service, tour, nirob, ayon, show, lastAt } = await trip();
    const booking = service.addExpense({ tourId: tour.id, title: 'Boat booking', category: 'Transport', amount: 50000, payerId: nirob, sharedBy: [nirob, ayon], date: '2026-02-01' });
    service.restoreJourney(tour.id, new Date(Date.parse(lastAt()) + 500).toISOString(), null);
    mockParams = { id: tour.id, expenseId: booking.id };
    await show(<ExpenseForm />);
    expect(screen.getByRole('button', { name: 'Paid as advance' }).props.accessibilityState.selected).toBe(true);
  });
});

describe('refunds', () => {
  const hotel = async () => {
    const app = await trip();
    const { service, tour, nirob, ayon, lastAt } = app;
    // Booked before the tour: Nirob paid a ৳2,000 advance on a ৳4,000 hotel.
    const e = service.addExpense({
      tourId: tour.id, title: 'Hotel', category: 'Stay', amount: 400000, sharedBy: [nirob, ayon], date: '2026-01-20',
      payments: [{ payerId: nirob, amount: 200000, date: '2026-01-20', kind: 'advance' }],
    });
    service.restoreJourney(tour.id, new Date(Date.parse(lastAt()) + 500).toISOString(), null);
    return { ...app, e };
  };

  it('a cancelled booking: the cost drops and the money back goes into the treasure during the tour', async () => {
    const { service, tour, nirob, ayon, e } = await hotel();
    // The hotel keeps ৳500 and returns ৳1,500 to Nirob during the tour.
    service.updateExpense(e.id, {
      tourId: tour.id, title: 'Hotel', category: 'Stay', amount: 50000, sharedBy: [nirob, ayon], date: '2026-01-20',
      payments: [
        { payerId: nirob, amount: 200000, date: '2026-01-20', kind: 'advance' },
        { payerId: nirob, amount: -150000, date: '2026-02-02', kind: 'refund' },
      ],
    });
    const s = service.tourSummary(tour.id);
    expect(s.due).toBe(0);
    expect(s.pots[nirob]).toBe(150000);
    expect(s.advances[nirob]).toBe(200000);
    // Nirob: paid ৳500 net, share ৳250, holds ৳1,500 for the group. Ayon owes his ৳250 share.
    expect(s.balances[ayon]).toBe(-25000);
    expect(s.balances[nirob]).toBe(25000);
  });

  it('refuses refunds that add up to more than was paid, and a refund above zero', async () => {
    const { service, tour, nirob, ayon, e } = await hotel();
    const save = (payments: { payerId: string; amount: number; date: string; kind: 'advance' | 'refund' }[]) =>
      service.updateExpense(e.id, { tourId: tour.id, title: 'Hotel', category: 'Stay', amount: 400000, sharedBy: [nirob, ayon], date: '2026-01-20', payments });
    expect(() => save([{ payerId: nirob, amount: 200000, date: '2026-01-20', kind: 'advance' }, { payerId: nirob, amount: -250000, date: '2026-02-02', kind: 'refund' }]))
      .toThrow('Refunds add up to more than was paid.');
    expect(() => save([{ payerId: nirob, amount: 200000, date: '2026-01-20', kind: 'advance' }, { payerId: nirob, amount: 1000, date: '2026-02-02', kind: 'refund' }]))
      .toThrow('Each payment must be greater than zero.');
  });

  it('the form adds a refund, saves it below zero, and opens it again as a refund', async () => {
    const { service, tour, e, show } = await hotel();
    mockParams = { id: tour.id, expenseId: e.id };
    const view = await show(<ExpenseForm />);
    await fireEvent.changeText(screen.getByLabelText('Amount'), '500');
    await fireEvent.press(screen.getByRole('button', { name: 'Add a refund' }));
    expect(screen.getByText(/Refund \(payment 2\): money back from the seller/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Payment 2 amount'), '1500');
    expect(screen.getByText('Fully paid')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Save expense' }));
    const saved = service.tourSummary(tour.id).expenses.find((x) => x.id === e.id)!;
    expect(saved.payments![1]).toEqual(expect.objectContaining({ amount: -150000, kind: 'refund' }));
    view.unmount();
    await show(<ExpenseForm />);
    expect(screen.getByLabelText('Payment 2 amount').props.value).toBe('1500');
    expect(screen.getByText(/Refund \(payment 2\)/)).toBeTruthy();
  });

  it('the form says when refunds are more than was paid', () => {
    expect(paymentRowStatus([
      { key: 'a', payerId: 'n', amountText: '100', date: '2026-01-01' },
      { key: 'b', payerId: 'n', amountText: '300', date: '2026-01-02', refund: true },
    ], 1000)).toEqual({ kind: 'refundTooBig', by: 20000 });
    expect(rowsToPayments([
      { key: 'a', payerId: 'n', amountText: '100', date: '2026-01-01' },
      { key: 'b', payerId: 'n', amountText: '50', date: '2026-01-02', refund: true },
    ], 5000)![1]).toEqual({ payerId: 'n', amount: -5000, date: '2026-01-02', kind: 'refund' });
  });

  it('the activity log says a refund was added', async () => {
    const { service, repo, tour, nirob, ayon, e } = await hotel();
    service.updateExpense(e.id, {
      tourId: tour.id, title: 'Hotel', category: 'Stay', amount: 400000, sharedBy: [nirob, ayon], date: '2026-01-20',
      payments: [
        { payerId: nirob, amount: 200000, date: '2026-01-20', kind: 'advance' },
        { payerId: nirob, amount: -50000, date: '2026-02-02', kind: 'refund' },
      ],
    });
    const last = repo.listActivity(tour.id).slice(-1)[0];
    expect(describeActivity(last, service.tourSummary(tour.id).members)).toBe('Nirob added a refund of ৳500 to Hotel');
  });
});

describe('the activity log', () => {
  it('says when a payment is switched to the treasure or to an advance', async () => {
    const { service, repo, tour, nirob, ayon } = await trip();
    const e = service.addExpense({ tourId: tour.id, title: 'Bus', category: 'Transport', amount: 10000, payerId: nirob, sharedBy: [nirob, ayon], date: '2026-02-01' });
    const save = (from: 'tour' | 'own') =>
      service.updateExpense(e.id, {
        tourId: tour.id, title: 'Bus', category: 'Transport', amount: 10000, sharedBy: [nirob, ayon], date: '2026-02-01',
        payments: [{ payerId: nirob, amount: 10000, date: '2026-02-01', kind: 'full', from }],
      });
    const last = () => describeActivity(repo.listActivity(tour.id).slice(-1)[0], service.tourSummary(tour.id).members);
    save('tour');
    expect(last()).toBe('Nirob marked Bus as paid from the treasure');
    save('own');
    expect(last()).toBe('Nirob marked Bus as paid as an advance');
  });
});

describe('Settle: part of a payment', () => {
  const dinner = async () => {
    const app = await trip();
    // Nirob paid a ৳1,000 dinner for both: Ayon owes ৳500.
    app.service.addExpense({ tourId: app.tour.id, title: 'Dinner', category: 'Food', amount: 100000, payerId: app.nirob, sharedBy: [app.nirob, app.ayon], date: '2026-02-01' });
    return app;
  };

  it('records part, and the rest stays to settle', async () => {
    const { service, tour, ayon, show } = await dinner();
    await show(<Settle />);
    await fireEvent.press(screen.getByRole('button', { name: 'Paid part of it, Ayon to Nirob' }));
    await fireEvent.changeText(screen.getByLabelText('Amount paid, Ayon to Nirob'), '200');
    await fireEvent.press(screen.getByRole('button', { name: 'Save part paid, Ayon to Nirob' }));
    expect(service.tourSummary(tour.id).balances[ayon]).toBe(-30000);
    expect(screen.getByRole('button', { name: 'Ayon, Pays ৳300, details' })).toBeTruthy();
    expect(screen.getByText('Ayon paid Nirob ৳200 of ৳500')).toBeTruthy();
  });

  it('refuses more than planned and nothing at all', async () => {
    const { service, tour, show } = await dinner();
    await show(<Settle />);
    await fireEvent.press(screen.getByRole('button', { name: 'Paid part of it, Ayon to Nirob' }));
    await fireEvent.changeText(screen.getByLabelText('Amount paid, Ayon to Nirob'), '900');
    await fireEvent.press(screen.getByRole('button', { name: 'Save part paid, Ayon to Nirob' }));
    expect(screen.getByText(/more than the ৳500 planned/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Amount paid, Ayon to Nirob'), '');
    await fireEvent.press(screen.getByRole('button', { name: 'Save part paid, Ayon to Nirob' }));
    expect(screen.getByText('Enter how much was paid, like 500.')).toBeTruthy();
    expect(service.tourSummary(tour.id).transfers.filter((t) => t.kind === 'payment')).toHaveLength(0);
  });

  it('the whole amount typed as a part counts as paid in full', async () => {
    const { service, tour, ayon, show } = await dinner();
    await show(<Settle />);
    await fireEvent.press(screen.getByRole('button', { name: 'Paid part of it, Ayon to Nirob' }));
    await fireEvent.changeText(screen.getByLabelText('Amount paid, Ayon to Nirob'), '500');
    await fireEvent.press(screen.getByRole('button', { name: 'Save part paid, Ayon to Nirob' }));
    expect(service.tourSummary(tour.id).balances[ayon]).toBe(0);
  });
});
