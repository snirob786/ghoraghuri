import { render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import Waiting from '../../src/screens/Waiting';
import Expenses from '../../src/screens/Expenses';
import Overview from '../../src/screens/Overview';
import Settle from '../../src/screens/Settle';
import { formatTourText } from '../../src/summary/format';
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

/** Hotel of ৳4,000 shared by two; the treasurer has put in an advance of ৳1,000, so ৳3,000 is due. */
async function advanceTrip() {
  const app = await setupApp();
  const tour = app.service.startTour('Cox', 'Nirob', '2026-01-01');
  const owner = app.service.tourSummary(tour.id).members[0].id;
  const treasurer = app.service.addMember(tour.id, 'Sagar Da', true).id;
  app.service.addExpense({
    tourId: tour.id, title: 'Hotel', category: 'Stay', amount: 400000, sharedBy: [owner, treasurer], date: '2026-01-02',
    payments: [{ payerId: treasurer, amount: 100000, date: '2026-01-02', kind: 'advance' }],
  });
  mockParams = { id: tour.id };
  const show = (el: ReactElement) => render(withInsets(withSnackbar(app.ui(el))));
  return { ...app, tour, show };
}

describe('what is still due is shown everywhere a total is', () => {
  it('the expense list says how much of the cost is paid and what is due', async () => {
    const { show } = await advanceTrip();
    await show(<Expenses />);
    expect(screen.getByText('Sagar Da paid ৳1,000 of ৳4,000 · ৳3,000 due · shared by 2')).toBeTruthy();
  });

  it('Overview shows the amount still to pay and does not call the books broken', async () => {
    const { show } = await advanceTrip();
    await show(<Overview />);
    expect(screen.getByText('Paid ৳1,000 · Still to pay ৳3,000')).toBeTruthy();
    expect(screen.queryByText(/do not add up/)).toBeNull();
  });

  it('Settle waits for the sellers to be paid instead of listing payments', async () => {
    const { show } = await advanceTrip();
    await show(<Settle />);
    expect(screen.getByText(/Still to pay the sellers: ৳3,000/)).toBeTruthy();
    expect(screen.queryByText(/ pays /)).toBeNull();
    expect(screen.queryByText(/do not add up/)).toBeNull();
  });

  it('the waiting list shows part-paid expenses the same way as the expense list', async () => {
    const { service, tour, show } = await advanceTrip();
    const waiting = service.tourSummary(tour.id).expenses[0];
    // Move it to waiting directly: the screen only reads entries a treasurer has not approved yet.
    jest.spyOn(service, 'waitingEntries').mockReturnValue({ expenses: [{ ...waiting, status: 'waiting' }], transfers: [] });
    await show(<Waiting />);
    expect(screen.getByText(/Sagar Da paid ৳1,000 of ৳4,000 · ৳3,000 due/)).toBeTruthy();
  });

  it('Share and Copy carry the tour-level amount still to pay, and no balance line', async () => {
    const { service, tour } = await advanceTrip();
    const summary = service.tourSummary(tour.id);
    for (const mode of ['short', 'full'] as const) {
      const text = formatTourText(summary, 'Cox', '2 Jan 2026', mode);
      expect(text).toContain('Still to pay the sellers: ৳3,000');
      expect(text).not.toContain('do not add up');
    }
  });
});
