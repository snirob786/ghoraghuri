import { fireEvent, render, screen } from '@testing-library/react-native';
import { formatDateTime } from '../../src/ui/formatDate';
import { seedBandarban, setupApp } from '../helpers/appDb';
import Activity from '../../src/screens/Activity';

let mockParams: { id: string } = { id: '' };
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('../../src/navigation/router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
}));

async function open(seed: (app: Awaited<ReturnType<typeof setupApp>>) => string) {
  const app = await setupApp();
  mockParams = { id: seed(app) };
  await render(app.ui(<Activity />));
  return app;
}

const lunchOf = (app: Awaited<ReturnType<typeof setupApp>>, tourId: string) =>
  app.service.tourSummary(tourId).expenses.find((e) => e.title === 'Lunch')!;

describe('Activity log screen', () => {
  it('describes the Bandarban history in plain sentences', async () => {
    await open((app) => seedBandarban(app.service).id);
    expect(screen.getByText('Nirob started the tour')).toBeTruthy();
    expect(screen.getByText('Nirob added Sagar Da to the tour')).toBeTruthy();
    expect(screen.getByText('Nirob added ৳3,560 to the treasure from Nirob to Sagar Da')).toBeTruthy();
    expect(screen.getByText('Nirob added Lunch ৳2,100')).toBeTruthy();
  });

  it('shows an edit with the old and the new amount', async () => {
    await open((app) => {
      const tour = seedBandarban(app.service);
      const lunch = lunchOf(app, tour.id);
      app.service.updateExpense(lunch.id, {
        tourId: tour.id, title: 'Lunch', category: lunch.category, amount: 220000,
        payerId: lunch.payerId!, sharedBy: Object.keys(lunch.shares), date: lunch.date,
      });
      return tour.id;
    });
    expect(screen.getByText('Nirob changed Lunch ৳2,100 → ৳2,200')).toBeTruthy();
  });

  it('says edited when only other details changed', async () => {
    await open((app) => {
      const tour = seedBandarban(app.service);
      const lunch = lunchOf(app, tour.id);
      app.service.updateExpense(lunch.id, {
        tourId: tour.id, title: 'Lunch', category: 'Other', amount: lunch.amount,
        payerId: lunch.payerId!, sharedBy: Object.keys(lunch.shares), date: lunch.date,
      });
      return tour.id;
    });
    expect(screen.getByText('Nirob edited Lunch')).toBeTruthy();
  });

  it('shows a deleted expense with its amount', async () => {
    await open((app) => {
      const tour = seedBandarban(app.service);
      app.service.deleteExpense(lunchOf(app, tour.id).id);
      return tour.id;
    });
    expect(screen.getByText('Nirob deleted Lunch ৳2,100')).toBeTruthy();
  });

  it('describes payments and removed people', async () => {
    await open((app) => {
      const tour = app.service.startTour('Trip', 'Nirob', '2026-01-01');
      const ayon = app.service.addMember(tour.id, 'Ayon', false);
      const owner = app.service.tourSummary(tour.id).members[0];
      app.service.recordPayment(tour.id, ayon.id, owner.id, 50000, '2026-01-02');
      app.service.recordPayment(tour.id, owner.id, ayon.id, 50000, '2026-01-02');
      app.service.removeMember(tour.id, ayon.id);
      return tour.id;
    });
    expect(screen.getByText('Nirob recorded a payment of ৳500 from Ayon to Nirob')).toBeTruthy();
    expect(screen.getByText('Nirob removed Ayon')).toBeTruthy();
  });

  it('shows entries newest first with a readable local date and time', async () => {
    const app = await open((a) => seedBandarban(a.service).id);
    const flat = JSON.stringify(screen.toJSON());
    expect(flat.indexOf('Nirob added Lunch')).toBeLessThan(flat.indexOf('Nirob started the tour'));
    const first = app.repo.listActivity(mockParams.id)[0];
    expect(screen.getAllByText(formatDateTime(first.at)).length).toBeGreaterThan(0);
  });

  it('is read-only: no buttons or inputs', async () => {
    await open((app) => seedBandarban(app.service).id);
    // The shared header's Back arrow is the only control.
    expect(screen.queryAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Back']);
    expect(screen.queryAllByLabelText(/edit|delete/i)).toHaveLength(0);
    expect(screen.queryByText(/^(Edit|Delete)$/)).toBeNull();
  });

  it('falls back to a neutral name for a person who is no longer there', async () => {
    const app = await setupApp();
    const tour = app.service.startTour('Trip', 'Nirob', '2026-01-01');
    app.db.run(
      'INSERT INTO activity (id, tourId, action, entityType, entityId, oldValue, newValue, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [
        'x1', tour.id, 'create', 'transfer', 't1', null,
        JSON.stringify({ fromId: 'gone', toId: 'gone-too', amount: 100000, kind: 'contribution' }), '2026-02-02T00:00:00.000Z',
      ],
    );
    mockParams = { id: tour.id };
    await render(app.ui(<Activity />));
    expect(screen.getByText('Nirob added ৳1,000 to the treasure from a removed person to a removed person')).toBeTruthy();
  });

  it('has an Activity log header and a Back arrow, also when empty', async () => {
    const app = await setupApp();
    const tour = app.service.startTour('Trip', 'Nirob', '2026-01-01');
    app.db.run('DELETE FROM activity');
    mockParams = { id: tour.id };
    await render(app.ui(<Activity />));
    expect(screen.getByRole('header', { name: 'Activity log' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('shows a friendly empty state when there is no activity', async () => {
    const app = await setupApp();
    const tour = app.service.startTour('Trip', 'Nirob', '2026-01-01');
    app.db.run('DELETE FROM activity');
    mockParams = { id: tour.id };
    await render(app.ui(<Activity />));
    expect(screen.getByText('Nothing has happened yet')).toBeTruthy();
  });
});
