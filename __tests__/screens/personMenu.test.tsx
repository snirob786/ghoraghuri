import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import ExpenseForm from '../../src/screens/ExpenseForm';
import MoneyIn from '../../src/screens/MoneyIn';
import Person from '../../src/screens/Person';
import PersonalMoney from '../../src/screens/PersonalMoney';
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
jest.mock('../../src/platform/photos', () => ({
  pickPhotos: jest.fn(),
  photoUri: (f: string) => `file:///docs/photos/${f}`,
  photoExists: jest.fn(() => Promise.resolve(true)),
}));

/** Rangamati in short: Nirob booked the ৳6,500 bus before the tour; Ayon handed him ৳2,000; ৳300 sweets from the treasure. */
async function trip() {
  const app = await setupApp();
  const { service } = app;
  const tour = service.startTour('Rangamati', 'Nirob', '2026-12-10', '2026-12-13', true);
  const nirob = service.tourSummary(tour.id).members[0].id;
  const ayon = service.addMember(tour.id, 'Ayon Vai', false).id;
  service.addExpense({ tourId: tour.id, title: 'Bus', category: 'Transport', amount: 650000, payerId: nirob, sharedBy: [nirob, ayon], date: '2026-11-28' });
  service.restoreJourney(tour.id, new Date(2026, 11, 10, 23, 25).toISOString(), null);
  service.recordContribution(tour.id, ayon, nirob, 200000, '2026-12-10');
  service.addExpense({ tourId: tour.id, title: 'Sweets', category: 'Food', amount: 30000, payerId: nirob, sharedBy: [nirob, ayon], date: '2026-12-11' });
  const show = (el: ReactElement) => render(withInsets(withSnackbar(app.ui(el))));
  return { ...app, tour, nirob, ayon, show };
}

beforeEach(() => mockRouter.push.mockClear());

describe('a person page', () => {
  it('leads with their advance, what they put into the treasure and their share', async () => {
    const { tour, ayon, nirob, show } = await trip();
    mockParams = { id: tour.id, memberId: ayon };
    const first = await show(<Person />);
    expect(screen.getByLabelText('Total paid ৳2,000')).toBeTruthy();
    expect(screen.getByLabelText('Tour cost ৳3,400')).toBeTruthy();
    expect(screen.getByLabelText('Advance (paid sellers themselves) ৳0')).toBeTruthy();
    expect(screen.getByLabelText('Into treasure ৳2,000')).toBeTruthy();
    // The totals sit in the summary once; the section below only splits what was paid.
    expect(screen.getByRole('header', { name: 'How they paid' })).toBeTruthy();
    expect(screen.queryByLabelText('Paid in total ৳2,000')).toBeNull();
    expect(screen.queryByLabelText('Tour cost (their share) ৳3,400')).toBeNull();
    first.unmount();
    mockParams = { id: tour.id, memberId: nirob };
    await show(<Person />);
    expect(screen.getByLabelText('Total paid ৳6,500')).toBeTruthy();
    expect(screen.getByLabelText('Advance (paid sellers themselves) ৳6,500')).toBeTruthy();
    // The owner's own page speaks to them.
    expect(screen.getByText('Your own money, kept apart from the tour')).toBeTruthy();
  });

  it('for the treasurer, the balance is paid in, less their share, less the treasure cash they hold', async () => {
    const { tour, nirob, show } = await trip();
    mockParams = { id: tour.id, memberId: nirob };
    await show(<Person />);
    // 6,500 paid in - 3,400 share - 1,700 treasure cash (2,000 handed in, 300 spent) = +1,400.
    expect(screen.getByLabelText('Paid in ৳6,500')).toBeTruthy();
    expect(screen.getByLabelText('Share of the costs ৳3,400')).toBeTruthy();
    expect(screen.getByLabelText('Treasure cash in hand ৳1,700')).toBeTruthy();
    expect(screen.getByText('Paid in, less the share of the costs and the treasure cash in hand.')).toBeTruthy();
    // No accounting signs: money handed to the treasurer is not shown as a loss.
    expect(screen.queryByText('Received into the treasure')).toBeNull();
    expect(screen.queryByText('−৳2,000')).toBeNull();
    expect(screen.queryByText('−৳3,400')).toBeNull();
    expect(screen.getByRole('header', { name: 'As treasurer' })).toBeTruthy();
  });

  it('has a Settle section with a way to Settle up', async () => {
    const { tour, ayon, show } = await trip();
    mockParams = { id: tour.id, memberId: ayon };
    await show(<Person />);
    expect(screen.getByRole('header', { name: 'Settle' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Settle up' }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/tour/${tour.id}/settle`);
  });
});

describe('the + button on a person page', () => {
  const openMenu = async () => fireEvent.press(screen.getByRole('button', { name: 'Add for Ayon Vai' }));

  it('offers the treasure, a shared expense, a personal expense and personal money, each saying where the money goes', async () => {
    const { tour, ayon, show } = await trip();
    mockParams = { id: tour.id, memberId: ayon };
    await show(<Person />);
    await openMenu();
    for (const name of ['Add to treasure', 'Shared expense', 'Personal expense', 'Personal money']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    expect(screen.getByText(/Goes into the treasure and counts toward their share/)).toBeTruthy();
    expect(screen.getByText(/Not split, never from the treasure/)).toBeTruthy();
  });

  it('Add to treasure opens the money form with them as the giver', async () => {
    const { tour, ayon, show } = await trip();
    mockParams = { id: tour.id, memberId: ayon };
    await show(<Person />);
    await openMenu();
    await fireEvent.press(screen.getByRole('button', { name: 'Add to treasure' }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/tour/${tour.id}/money-in?fromId=${ayon}`);
  });

  it('the expense choices open the form with them as the payer, personal when asked', async () => {
    const { tour, ayon, show } = await trip();
    mockParams = { id: tour.id, memberId: ayon };
    await show(<Person />);
    await openMenu();
    await fireEvent.press(screen.getByRole('button', { name: 'Shared expense' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/tour/${tour.id}/expense-form?payerId=${ayon}`);
    await openMenu();
    await fireEvent.press(screen.getByRole('button', { name: 'Personal expense' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/tour/${tour.id}/expense-form?payerId=${ayon}&personal=1`);
  });

  it('Personal money opens their personal page', async () => {
    const { tour, ayon, show } = await trip();
    mockParams = { id: tour.id, memberId: ayon };
    await show(<Person />);
    await openMenu();
    await fireEvent.press(screen.getByRole('button', { name: 'Personal money' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/tour/${tour.id}/personal?memberId=${ayon}`);
  });

  it('the personal page sets personal money', async () => {
    const { service, tour, ayon, show } = await trip();
    mockParams = { id: tour.id, memberId: ayon };
    await show(<PersonalMoney />);
    await fireEvent.press(screen.getByRole('button', { name: 'Personal money, not set, edit' }));
    await fireEvent.changeText(screen.getByLabelText('Personal money of Ayon Vai'), '1600');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(service.tourSummary(tour.id).members.find((m) => m.id === ayon)!.personalFund).toBe(160000);
    expect(screen.getByText('৳1,600 left')).toBeTruthy();
    expect(screen.getByLabelText('Brought ৳1,600')).toBeTruthy();
  });

  it('is not offered for someone removed from the tour', async () => {
    const { service, tour, show } = await trip();
    const temp = service.addMember(tour.id, 'Temp', false).id;
    service.removeMember(tour.id, temp);
    mockParams = { id: tour.id, memberId: temp };
    await show(<Person />);
    expect(screen.queryByRole('button', { name: 'Add for Temp' })).toBeNull();
  });
});

describe('forms opened from a person', () => {
  it('the expense form starts with them as the payer, and as personal when asked', async () => {
    const { tour, ayon, show } = await trip();
    mockParams = { id: tour.id, payerId: ayon, personal: '1' };
    await show(<ExpenseForm />);
    expect(screen.getByLabelText('Personal expense').props.value).toBe(true);
    expect(screen.getByRole('button', { name: 'Paid by Ayon Vai' }).props.accessibilityState.selected).toBe(true);
  });

  it('the money form starts with them as the giver', async () => {
    const { tour, ayon, show } = await trip();
    mockParams = { id: tour.id, fromId: ayon };
    await show(<MoneyIn />);
    expect(screen.getByRole('button', { name: 'Given by Ayon Vai' }).props.accessibilityState.selected).toBe(true);
  });
});

describe('the person page is about the tour', () => {
  it('shows their money history newest first, and keeps personal spending on its own page', async () => {
    const { service, tour, nirob, ayon, show } = await trip();
    service.addExpense({ tourId: tour.id, title: 'Sunglasses', category: 'Other', amount: 40000, payerId: nirob, sharedBy: [nirob], date: '2026-12-11', personal: true });
    mockParams = { id: tour.id, memberId: nirob };
    await show(<Person />);
    // Bus booked 28 Nov as an advance; Ayon's ৳2,000 on 10 Dec; sweets on 11 Dec from the treasure.
    const order = screen.getAllByText(/^(Paid Bus|Ayon Vai added to the treasure|Paid Sweets)$/).map((n) => String(n.props.children));
    expect(order).toEqual(['Paid Sweets', 'Ayon Vai added to the treasure', 'Paid Bus']);
    expect(screen.getByLabelText(/^Paid Bus, Paid in full, /)).toBeTruthy();
    expect(screen.getByLabelText(/^Paid Sweets, Paid in full · from the treasure, /)).toBeTruthy();
    // Nothing personal on the tour page except the way to it.
    expect(screen.queryByText('Sunglasses')).toBeNull();
    expect(screen.queryByText(/share of each expense/i)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Personal money and spending, Personal money: ৳400 spent' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/tour/${tour.id}/personal?memberId=${nirob}`);
    void ayon;
  });

  it('the personal page lists only their personal expenses', async () => {
    const { service, tour, nirob, ayon, show } = await trip();
    service.addExpense({ tourId: tour.id, title: 'Sunglasses', category: 'Other', amount: 40000, payerId: nirob, sharedBy: [nirob], date: '2026-12-11', personal: true });
    service.addExpense({ tourId: tour.id, title: 'Shawl', category: 'Other', amount: 30000, payerId: ayon, sharedBy: [ayon], date: '2026-12-11', personal: true });
    mockParams = { id: tour.id, memberId: nirob };
    await show(<PersonalMoney />);
    expect(screen.getByText('Sunglasses')).toBeTruthy();
    expect(screen.queryByText('Shawl')).toBeNull();
    expect(screen.queryByText('Paid Bus')).toBeNull();
    expect(screen.getByLabelText('Spent ৳400')).toBeTruthy();
  });
});
