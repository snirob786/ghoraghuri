import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import Overview from '../../src/screens/Overview';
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

/** Nirob is the treasurer; Ayon handed him ৳2,000 after the tour started; he paid ৳300 of sweets from it. */
async function trip({ spend = true, give = true } = {}) {
  const app = await setupApp();
  const { service } = app;
  const tour = service.startTour('Rangamati', 'Nirob', '2026-12-10', '2026-12-13', true);
  const nirob = service.tourSummary(tour.id).members[0].id;
  const ayon = service.addMember(tour.id, 'Ayon', false).id;
  service.restoreJourney(tour.id, new Date(2026, 11, 10, 23, 25).toISOString(), null);
  if (give) service.recordContribution(tour.id, ayon, nirob, 200000, '2026-12-10');
  if (spend) service.addExpense({ tourId: tour.id, title: 'Sweets', category: 'Food', amount: 30000, payerId: nirob, sharedBy: [nirob, ayon], date: '2026-12-11' });
  mockParams = { id: tour.id };
  const show = (el: ReactElement) => render(withInsets(withSnackbar(app.ui(el))));
  return { ...app, tour, nirob, ayon, show };
}

describe('a treasurer cannot be switched off while the treasure depends on them', () => {
  it('refuses while they hold cash', async () => {
    const { service, tour, nirob } = await trip({ spend: false });
    expect(() => service.setPotHolder(tour.id, nirob, false)).toThrow('Nirob still holds ৳2,000 of the treasure. Hand it to another treasurer with Add to treasure first.');
    expect(service.tourSummary(tour.id).pots[nirob]).toBe(200000);
  });

  it('refuses while the treasure they keep is short', async () => {
    const { service, tour, nirob } = await trip({ give: false });
    expect(() => service.setPotHolder(tour.id, nirob, false)).toThrow(/is short by ৳300/);
  });

  it('refuses once they paid from the treasure, even with nothing left', async () => {
    const { service, tour, nirob, ayon } = await trip();
    // Hand the rest to Ayon as a second treasurer, so Nirob holds nothing.
    service.setPotHolder(tour.id, ayon, true);
    service.recordContribution(tour.id, nirob, ayon, 170000, '2026-12-11');
    expect(service.tourSummary(tour.id).pots[nirob]).toBe(0);
    expect(() => service.setPotHolder(tour.id, nirob, false)).toThrow('Nirob paid ৳300 from the treasure, so they stay treasurer to keep those payments right.');
  });

  it('allows it when the treasure never touched them', async () => {
    const { service, tour, ayon } = await trip({ spend: false, give: false });
    service.setPotHolder(tour.id, ayon, true);
    expect(service.setPotHolder(tour.id, ayon, false).isPotHolder).toBe(false);
  });
});

describe('marking a started tour as not started', () => {
  it('asks first when treasure spending would turn back into advances, and Keep started changes nothing', async () => {
    const { service, tour, show } = await trip();
    await show(<Overview />);
    await fireEvent.press(screen.getByRole('button', { name: 'Mark as not started' }));
    expect(screen.getByText(/৳300 paid from the treasure since the start will count as the treasurer's own advances again/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Keep started' }));
    expect(service.getTour(tour.id)!.startedAt).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Keep started' })).toBeNull();
  });

  it('marks it after the warning when confirmed', async () => {
    const { service, tour, nirob, show } = await trip();
    await show(<Overview />);
    await fireEvent.press(screen.getByRole('button', { name: 'Mark as not started' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Mark not started' }));
    expect(service.getTour(tour.id)!.startedAt).toBeNull();
    expect(service.tourSummary(tour.id).pots[nirob]).toBe(200000);
  });

  it('marks it straight away when nothing would change', async () => {
    const { service, tour, show } = await trip({ spend: false });
    await show(<Overview />);
    await fireEvent.press(screen.getByRole('button', { name: 'Mark as not started' }));
    expect(service.getTour(tour.id)!.startedAt).toBeNull();
  });

  it('does not count payments where someone chose Treasure or Advance themselves', async () => {
    const { service, tour, nirob, ayon, show } = await trip({ spend: false });
    service.addExpense({
      tourId: tour.id, title: 'Tea', category: 'Food', amount: 10000, sharedBy: [nirob, ayon], date: '2026-12-11',
      payments: [{ payerId: nirob, amount: 10000, date: '2026-12-11', kind: 'full', from: 'tour' }],
    });
    await show(<Overview />);
    await fireEvent.press(screen.getByRole('button', { name: 'Mark as not started' }));
    expect(service.getTour(tour.id)!.startedAt).toBeNull();
  });
});
