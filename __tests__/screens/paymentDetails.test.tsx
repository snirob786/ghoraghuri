import { fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import ExpenseForm from '../../src/screens/ExpenseForm';
import Expenses from '../../src/screens/Expenses';
import Overview from '../../src/screens/Overview';
import Person from '../../src/screens/Person';
import Tours from '../../src/screens/Tours';
import { StyleSheet } from 'react-native';
import { setupApp } from '../helpers/appDb';
import { withInsets } from '../helpers/safeArea';
import { withSnackbar } from '../helpers/snackbar';

let mockParams: { id: string; memberId?: string; expenseId?: string } = { id: '' };
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('../../src/navigation/router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
  usePreventRemove: () => () => {},
}));
jest.mock('@react-native-clipboard/clipboard', () => ({ __esModule: true, default: { setString: jest.fn() } }));

/** Hotel ৳4,000 for four: Sagar Da paid a ৳1,000 advance on 2 Jan and the ৳3,000 balance on 5 Jan. Lunch ৳800 by Nirob. */
async function trip() {
  const app = await setupApp();
  const { service } = app;
  const tour = service.startTour('Cox', 'Nirob', '2026-01-01');
  const me = service.tourSummary(tour.id).members[0].id;
  const sagar = service.addMember(tour.id, 'Sagar Da', true).id;
  const [a, b] = ['Ayon', 'Dip'].map((n) => service.addMember(tour.id, n, false).id);
  const all = [me, sagar, a, b];
  const hotel = service.addExpense({
    tourId: tour.id, title: 'Hotel', category: 'Stay', amount: 400000, sharedBy: all, date: '2026-01-02',
    payments: [{ payerId: sagar, amount: 100000, date: '2026-01-02', kind: 'advance' }],
  });
  service.addExpense({ tourId: tour.id, title: 'Lunch', category: 'Food', amount: 80000, payerId: me, sharedBy: all, date: '2026-01-03' });
  mockParams = { id: tour.id };
  const show = (el: ReactElement) => render(withInsets(withSnackbar(app.ui(el))));
  return { ...app, tour, me, sagar, all, hotel, show };
}

describe('payment details', () => {
  it('a person page lists each payment they made, with its kind and date', async () => {
    const { service, tour, sagar, all, hotel, show } = await trip();
    service.updateExpense(hotel.id, {
      tourId: tour.id, title: 'Hotel', category: 'Stay', amount: 400000, sharedBy: all, date: '2026-01-02',
      payments: [...hotel.payments!, { payerId: sagar, amount: 300000, date: '2026-01-05', kind: 'balance' }],
    });
    mockParams = { id: tour.id, memberId: sagar };
    await show(<Person />);
    const section = within(screen.getByTestId('history'));
    expect(section.getByText('History')).toBeTruthy();
    expect(section.getByLabelText('Paid Hotel, Advance, 2 Jan 2026, ৳1,000')).toBeTruthy();
    expect(section.getByLabelText('Paid Hotel, Balance, 5 Jan 2026, ৳3,000')).toBeTruthy();
  });

  it('a long history shows the five newest first, and the rest one tap away', async () => {
    const { service, tour, sagar, all, show } = await trip();
    for (let day = 10; day <= 15; day++) {
      service.addExpense({ tourId: tour.id, title: `Tea ${day}`, category: 'Food', amount: 10000, payerId: sagar, sharedBy: all, date: `2026-01-${day}` });
    }
    mockParams = { id: tour.id, memberId: sagar };
    await show(<Person />);
    const section = () => within(screen.getByTestId('history'));
    expect(section().getAllByText(/^Paid /).map((n) => n.props.children)).toEqual(['Paid Tea 15', 'Paid Tea 14', 'Paid Tea 13', 'Paid Tea 12', 'Paid Tea 11']);
    expect(section().queryByText('Paid Hotel')).toBeNull();
    await fireEvent.press(section().getByRole('button', { name: 'Show all 7' }));
    expect(section().getAllByText(/^Paid /)).toHaveLength(7);
    expect(section().getByText('Paid Hotel')).toBeTruthy();
    expect(section().queryByRole('button', { name: /^Show all/ })).toBeNull();
  });

  it('a person who paid and added nothing has no history', async () => {
    const { tour, all, show } = await trip();
    mockParams = { id: tour.id, memberId: all[2] };
    await show(<Person />);
    expect(screen.queryByTestId('history')).toBeNull();
  });

  it('the expense list tags a part-paid expense with what is due, and keeps the subtitle short', async () => {
    const { show } = await trip();
    await show(<Expenses />);
    expect(screen.getByText('৳3,000 due')).toBeTruthy();
    expect(screen.getByText(/^Sagar Da paid ৳1,000 of ৳4,000( as advance)? · shared by 4$/)).toBeTruthy();
    expect(screen.getAllByText(/ due$/)).toHaveLength(1);
  });

  it('the expense form puts the Paid in parts switch before the payer and payments it controls', async () => {
    const { show } = await trip();
    await show(<ExpenseForm />);
    const order = () => screen.getAllByText(/^(Paid in parts|Who paid\?|Paid so far)$/).map((n) => String(n.props.children));
    expect(order()).toEqual(['Paid in parts', 'Who paid?']);
    await fireEvent(screen.getByLabelText('Paid in parts'), 'valueChange', true);
    expect(order()).toEqual(['Paid in parts', 'Paid so far']);
  });

  it('each balance row says what the person paid and what their share is', async () => {
    const { show } = await trip();
    await show(<Overview />);
    // Sagar Da paid ৳1,000; everyone's share is ৳1,000 of the hotel and ৳200 of lunch.
    expect(screen.getByText('Paid ৳1,000 · Cost ৳1,200')).toBeTruthy();
    expect(screen.getByText('Paid ৳800 · Cost ৳1,200')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Money details, advances ৳1,800, / })).toBeTruthy();
  });

  it('the tour list says the total cost once, in the heading', async () => {
    const { show } = await trip();
    await show(<Tours />);
    // Hotel ৳4,000 + lunch ৳800. The heading has the total; the row says what is paid of it.
    expect(screen.getAllByLabelText('Total cost ৳4,800')).toHaveLength(1);
    expect(screen.queryByText(/Spent ৳/)).toBeNull();
  });

  it('the tour balance on Overview is larger than the other figures', async () => {
    const { show } = await trip();
    await show(<Overview />);
    const figure = StyleSheet.flatten(screen.getAllByText(/^Paid ৳/)[0].props.style).fontSize;
    // The tour balance leads, ahead of the rows below.
    const balance = within(screen.getByLabelText(/^Treasure, /));
    const lead = StyleSheet.flatten(balance.getByText(/^−?৳/).props.style).fontSize;
    expect(lead).toBeGreaterThan(figure);
  });
});
