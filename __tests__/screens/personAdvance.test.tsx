import { fireEvent, render, screen } from '@testing-library/react-native';
import Person from '../../src/screens/Person';
import { withInsets } from '../helpers/safeArea';
import { withSnackbar } from '../helpers/snackbar';
import { setupApp } from '../helpers/appDb';

let mockParams: { id: string; memberId: string } = { id: '', memberId: '' };
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('../../src/navigation/router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
  usePreventRemove: () => () => {},
}));

beforeEach(() => jest.clearAllMocks());

async function trip() {
  const app = await setupApp();
  const { service } = app;
  const tour = service.startTour('Sajek', 'Nirob', '2026-01-01');
  const nirob = service.tourSummary(tour.id).members[0].id;
  service.setPotHolder(tour.id, nirob, true);
  const ayon = service.addMember(tour.id, 'Ayon', false).id;
  const advance = service.recordContribution(tour.id, nirob, nirob, 300000, '2026-01-02');
  mockParams = { id: tour.id, memberId: nirob };
  const show = () => render(withInsets(withSnackbar(app.ui(<Person />))));
  return { ...app, tour, nirob, ayon, advance, show };
}

const REMOVE = 'Remove from treasure, Added own money to the treasure, ৳3,000';

describe('the advance list on a person page', () => {
  it('opens an advance for editing', async () => {
    const { show, tour, advance } = await trip();
    await show();
    await fireEvent.press(screen.getByRole('button', { name: 'Details, Added own money to the treasure, ৳3,000' }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/tour/${tour.id}/transfer?transferId=${advance.id}`);
  });

  it('removes an advance after asking, and the put-in figure and list follow', async () => {
    const { show, service, tour } = await trip();
    await show();
    expect(screen.getByLabelText('Into treasure ৳3,000')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: REMOVE }));
    expect(screen.getByText('Remove this from the treasure?')).toBeTruthy();
    expect(service.tourSummary(tour.id).budget.total).toBe(300000);
    await fireEvent.press(screen.getByRole('button', { name: 'Yes, delete' }));
    expect(service.tourSummary(tour.id).budget.total).toBe(0);
    expect(screen.getByLabelText('Into treasure ৳0')).toBeTruthy();
    expect(screen.queryByText('Added own money to the treasure')).toBeNull();
  });

  it('keeps the advance when the question is cancelled', async () => {
    const { show, service, tour } = await trip();
    await show();
    await fireEvent.press(screen.getByRole('button', { name: REMOVE }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(service.tourSummary(tour.id).budget.total).toBe(300000);
    expect(screen.queryByText('Remove this from the treasure?')).toBeNull();
  });

  it('has no remove button on a payment between people', async () => {
    const { show, service, tour, nirob, ayon } = await trip();
    service.addExpense({ tourId: tour.id, title: 'Jeep', category: 'Transport', amount: 1000, payerId: nirob, sharedBy: [nirob, ayon], date: '2026-01-02' });
    service.recordPayment(tour.id, ayon, nirob, 500, '2026-01-03');
    await show();
    expect(screen.getByText('Ayon paid you')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Remove from treasure/ })).toHaveLength(1);
  });

  it('says you on another person page when the owner paid them', async () => {
    const { show, service, tour, nirob, ayon } = await trip();
    service.addExpense({ tourId: tour.id, title: 'Jeep', category: 'Transport', amount: 1000, payerId: ayon, sharedBy: [nirob, ayon], date: '2026-01-02' });
    service.recordPayment(tour.id, nirob, ayon, 500, '2026-01-03');
    mockParams = { id: tour.id, memberId: ayon };
    await show();
    expect(screen.getByText('You paid Ayon')).toBeTruthy();
  });
});
