import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import Expenses from '../../src/screens/Expenses';
import Overview from '../../src/screens/Overview';
import People from '../../src/screens/People';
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

/** Nirob (treasurer) paid a ৳1,000 dinner for him and Ayon: Ayon owes ৳500. */
async function trip() {
  const app = await setupApp();
  const { service } = app;
  const tour = service.startTour('Sajek', 'Nirob', '2026-12-10', '2026-12-12', true);
  const nirob = service.tourSummary(tour.id).members[0].id;
  const ayon = service.addMember(tour.id, 'Ayon', false).id;
  service.addExpense({ tourId: tour.id, title: 'Dinner', category: 'Food', amount: 100000, payerId: nirob, sharedBy: [nirob, ayon], date: '2026-12-10' });
  mockParams = { id: tour.id };
  const show = (el: ReactElement) => render(withInsets(withSnackbar(app.ui(el))));
  return { ...app, tour, nirob, ayon, show };
}

const menuNames = () => screen.getAllByRole('button').map((b) => b.props.accessibilityLabel).filter(Boolean);
beforeEach(() => mockRouter.push.mockClear());

describe('the same + button on every page, with what fits that page', () => {
  it('Overview: shared expense, treasure, personal expense and a new person', async () => {
    const { tour, nirob, show } = await trip();
    await show(<Overview />);
    await fireEvent.press(screen.getByRole('button', { name: 'Add menu' }));
    expect(menuNames()).toEqual(expect.arrayContaining(['Shared expense', 'Add to treasure', 'Personal expense', 'Add person']));
    // The Treasure card has its own Add to treasure button; the sheet's is the last one on screen.
    await fireEvent.press(screen.getAllByRole('button', { name: 'Add to treasure' }).slice(-1)[0]);
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/tour/${tour.id}/money-in`);
    await fireEvent.press(screen.getByRole('button', { name: 'Add menu' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Personal expense' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/tour/${tour.id}/expense-form?personal=1&payerId=${nirob}`);
    await fireEvent.press(screen.getByRole('button', { name: 'Add menu' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Add person' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/tour/${tour.id}/people`);
  });

  it('Expenses: a shared or a personal expense', async () => {
    const { tour, show } = await trip();
    await show(<Expenses />);
    await fireEvent.press(screen.getByRole('button', { name: 'Add menu' }));
    expect(screen.getByRole('button', { name: 'Shared expense' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add to treasure' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Personal expense' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/tour/${tour.id}/expense-form?personal=1`);
  });

  it('People: money into the treasure or a shared expense; the form on top adds a person', async () => {
    const { tour, show } = await trip();
    await show(<People />);
    await fireEvent.press(screen.getByRole('button', { name: 'Add menu' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Add to treasure' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/tour/${tour.id}/money-in`);
    await fireEvent.press(screen.getByRole('button', { name: 'Add menu' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Shared expense' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/tour/${tour.id}/expense-form`);
  });

  it('every option says where the money goes, and Cancel closes the sheet', async () => {
    const { show } = await trip();
    await show(<Overview />);
    await fireEvent.press(screen.getByRole('button', { name: 'Add menu' }));
    expect(screen.getByText(/Goes into the treasure and counts toward their share/)).toBeTruthy();
    expect(screen.getByText(/Not split, never from the treasure/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText(/Not split, never from the treasure/)).toBeNull();
  });
});

describe('Settle shows where everyone stands', () => {
  it('lists who pays, who gets, and who is settled once it is recorded', async () => {
    const { show } = await trip();
    const view = await show(<Settle />);
    expect(screen.getByRole('header', { name: 'Everyone' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ayon, Pays ৳500, details' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Nirob, Gets ৳500, details' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Mark paid, Ayon to Nirob' }));
    expect(screen.getByRole('button', { name: 'Ayon, Settled, details' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Nirob, Settled, details' })).toBeTruthy();
    view.unmount();
  });

  it('a person in the list opens their page', async () => {
    const { tour, ayon, show } = await trip();
    await show(<Settle />);
    await fireEvent.press(screen.getByRole('button', { name: 'Ayon, Pays ৳500, details' }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/tour/${tour.id}/person?memberId=${ayon}`);
  });
});

describe('the expense list filter', () => {
  it('shows tour expenses or personal expenses on their own, and says when there are none', async () => {
    const { service, tour, ayon, show } = await trip();
    service.addExpense({ tourId: tour.id, title: 'Sunglasses', category: 'Other', amount: 40000, payerId: ayon, sharedBy: [ayon], date: '2026-12-11', personal: true });
    await show(<Expenses />);
    expect(screen.getByText('Dinner')).toBeTruthy();
    expect(screen.getByText('Sunglasses')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Show personal expenses only' }));
    expect(screen.queryByText('Dinner')).toBeNull();
    expect(screen.getByText('Sunglasses')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Show tour expenses only' }));
    expect(screen.getByText('Dinner')).toBeTruthy();
    expect(screen.queryByText('Sunglasses')).toBeNull();
    // Works together with a category: no tour expense is in Other.
    await fireEvent.press(screen.getByRole('button', { name: 'Show Other' }));
    expect(screen.getByText('No tour expenses in Other')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Show tour and personal expenses' }));
    expect(screen.getByText('Sunglasses')).toBeTruthy();
  });
});
