import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import { ServiceProvider } from '../../src/providers/providers';
import { createTourService } from '../../src/services/tourService';
import { CategoryBar } from '../../src/ui/CategoryBar';
import { bandarbanExpenses, bandarbanMembers, bandarbanTransfers, ids } from '../fixtures/bandarban';
import { createTestDb } from '../helpers/testDb';
import Overview from '../../app/tour/[id]/index';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
let mockParams: { id: string } = { id: '' };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
}));

async function setup() {
  const db = await createTestDb();
  migrate(db);
  let n = 0;
  let t = 0;
  const repo = createRepo(
    db,
    () => `id-${++n}`,
    () => `2026-02-01T00:00:${String(t++).padStart(2, '0')}.000Z`,
  );
  const service = createTourService(repo);
  const ui = (el: ReactElement) => <ServiceProvider value={{ db, service }}>{el}</ServiceProvider>;
  return { service, repo, ui };
}

function seedBandarban(svc: ReturnType<typeof createTourService>) {
  const tour = svc.startTour('Bandarban', 'Nirob', '2026-01-01');
  const idMap: Record<string, string> = { [ids.nirob]: svc.tourSummary(tour.id).members[0].id };
  for (const m of bandarbanMembers.filter((x) => !x.isOwner)) idMap[m.id] = svc.addMember(tour.id, m.name, m.isPotHolder).id;
  for (const t of bandarbanTransfers) svc.recordContribution(tour.id, idMap[t.fromId], idMap[t.toId], t.amount, t.date, t.note);
  for (const e of bandarbanExpenses) {
    svc.addExpense({
      tourId: tour.id, title: e.title, category: e.category, amount: e.amount,
      payerId: e.payerId ? idMap[e.payerId] : '', sharedBy: Object.keys(e.shares).map((k) => idMap[k]),
      customShares: Object.fromEntries(Object.entries(e.shares).map(([k, v]) => [idMap[k], v])), date: e.date,
    });
  }
  return tour;
}

beforeEach(() => jest.clearAllMocks());

describe('Overview', () => {
  it('leads with the owner sentence and a Settle up button', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.getByText('You owe Sagar Da ৳1,056')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Settle up' }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/tour/${tour.id}/settle`);
  });

  it('shows the total line and a category legend', async () => {
    const { service, ui } = await setup();
    mockParams = { id: seedBandarban(service).id };
    await render(ui(<Overview />));
    expect(screen.getByText('Total ৳23,080 · ৳4,616 each')).toBeTruthy();
    expect(screen.getByText(/Food ৳6,950/)).toBeTruthy();
  });

  it('lists five balance rows with words', async () => {
    const { service, ui } = await setup();
    mockParams = { id: seedBandarban(service).id };
    await render(ui(<Overview />));
    expect(screen.getByText('You')).toBeTruthy();
    for (const name of ['Sagar Da', 'Dip', 'Ayon', 'Arif']) expect(screen.getByText(name)).toBeTruthy();
    expect(screen.getAllByText(/gets/)).toHaveLength(1);
    expect(screen.getAllByText(/owes/)).toHaveLength(4);
    expect(screen.getByText(/\+৳4,504/)).toBeTruthy();
    expect(screen.getByText(/−৳1,616/)).toBeTruthy();
    expect(screen.getByText(/−৳1,116/)).toBeTruthy();
    expect(screen.getByText(/−৳1,056/)).toBeTruthy();
    expect(screen.getByText(/−৳716/)).toBeTruthy();
  });

  it('shows the pot status for the pot holder', async () => {
    const { service, ui } = await setup();
    mockParams = { id: seedBandarban(service).id };
    await render(ui(<Overview />));
    expect(screen.getByText(/Sagar Da: Pot is short ৳9,120/)).toBeTruthy();
  });

  it('warns about an expense that needs a payer and balances not adding up', async () => {
    const { service, repo, ui } = await setup();
    const tour = service.startTour('Trip', 'Nirob', '2026-03-01');
    const ayon = service.addMember(tour.id, 'Ayon', false);
    // The service refuses a payer-less expense, so write one straight to the repo (as an old import might).
    repo.saveExpense({ tourId: tour.id, title: 'Tea stall', category: 'Food', amount: 1000, payerId: null, shares: { [ayon.id]: 1000 }, date: '2026-03-02' });
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.getByText('Needs a payer')).toBeTruthy();
    expect(screen.getByText(/Tea stall/)).toBeTruthy();
    expect(screen.getByText(/Balances do not add up by ৳/)).toBeTruthy();
  });

  it('shows a reopened notice when balances changed after payments', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    const s = service.tourSummary(tour.id);
    const owner = s.members.find((m) => m.isOwner)!;
    const sagar = s.members.find((m) => m.isPotHolder)!;
    service.recordPayment(tour.id, owner.id, sagar.id, 100_00, '2026-02-02');
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.getByText(/Payments were recorded, but balances changed/)).toBeTruthy();
  });

  it('shows an empty state with no NaN for a tour without expenses', async () => {
    const { service, ui } = await setup();
    const tour = service.startTour('Empty trip', 'Nirob', '2026-03-01');
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.getByText('No expenses yet')).toBeTruthy();
    expect(screen.queryByText(/NaN|Infinity/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Add first expense' }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/tour/${tour.id}/expenses`);
  });
});

describe('CategoryBar', () => {
  it('omits zero categories and labels each segment in text', async () => {
    await render(<CategoryBar data={[{ category: 'Food', total: 888000 }, { category: 'Stay', total: 0 }, { category: 'Transport', total: 100000 }]} />);
    expect(screen.getByText('Food ৳8,880')).toBeTruthy();
    expect(screen.getByText('Transport ৳1,000')).toBeTruthy();
    expect(screen.queryByText(/Stay/)).toBeNull();
  });
});
