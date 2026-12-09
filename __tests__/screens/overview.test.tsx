import { act, fireEvent, render, screen } from '@testing-library/react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import type { ReactElement } from 'react';
import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import { ServiceProvider } from '../../src/providers/providers';
import { createTourService } from '../../src/services/tourService';
import { CategoryBar } from '../../src/ui/CategoryBar';
import { TabIcon, TabLabel } from '../../src/ui/TabItem';
import { Wallet } from 'lucide-react-native';
import { Share, StyleSheet } from 'react-native';
import { formatTourText } from '../../src/summary/format';
import { formatDateRange } from '../../src/ui/formatDate';
import { formatTaka } from '../../src/money/taka';
import { colors, fontFamily } from '../../src/theme/tokens';
import { bandarbanExpenses, bandarbanMembers, bandarbanTransfers, ids } from '../fixtures/bandarban';
import { createTestDb } from '../helpers/testDb';
import Overview from '../../src/screens/Overview';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
let mockParams: { id: string } = { id: '' };
jest.mock('../../src/navigation/router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
}));

jest.mock('@react-native-clipboard/clipboard', () => ({ __esModule: true, default: { setString: jest.fn() } }));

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
  it('leads with your balance and a Settle up button', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.getByLabelText('Your balance, you owe ৳1,056')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Settle up' }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/tour/${tour.id}/settle`);
  });

  it('has a Add to tour budget button that opens the money-in form', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    await fireEvent.press(screen.getByRole('button', { name: 'Add to tour budget' }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/tour/${tour.id}/money-in`);
  });

  it('shows the total line and a category legend', async () => {
    const { service, ui } = await setup();
    mockParams = { id: seedBandarban(service).id };
    await render(ui(<Overview />));
    expect(screen.getByText('Total ৳23,080 · ৳4,616 each')).toBeTruthy();
    expect(screen.getByText(/Food ৳6,950/)).toBeTruthy();
  });

  it('opens the Expenses tab from the expense summary', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    await fireEvent.press(screen.getByRole('button', { name: 'View all expenses' }));
    expect(mockRouter.push).toHaveBeenCalledWith(expect.stringMatching(/\/expenses\?category=&at=\d+$/));
  });

  it('opens Expenses filtered to a category when its legend item is tapped', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    await fireEvent.press(screen.getByRole('button', { name: 'Show Food expenses' }));
    const href: string = mockRouter.push.mock.calls[0][0];
    expect(href.startsWith(`/tour/${tour.id}/expenses?category=Food&at=`)).toBe(true);
    expect(Number.isInteger(Number(href.split('&at=')[1]))).toBe(true);
  });

  it('previews the next payments in the Settle up card, at most two, and opens Settle', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.getByText('You pay Sagar Da ৳1,056')).toBeTruthy();
    const lines = screen.getAllByText(/ pays? .* ৳/);
    expect(lines.length).toBeLessThanOrEqual(2);
    expect(screen.getByText(/^\+\d+ more$/)).toBeTruthy();
  });

  it('shows no Settle up card when nothing needs paying', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    for (const p of service.tourSummary(tour.id).payments) service.recordPayment(tour.id, p.fromId, p.toId, p.amount, '2026-02-02');
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.queryByRole('button', { name: 'Settle up' })).toBeNull();
  });

  it('keeps a Settle up button when the books need attention and no payments can be previewed', async () => {
    const { service, repo, ui } = await setup();
    const tour = service.startTour('Trip', 'Nirob', '2026-03-01');
    const ayon = service.addMember(tour.id, 'Ayon', false);
    repo.saveExpense({ tourId: tour.id, title: 'Tea stall', category: 'Food', amount: 1000, payerId: null, shares: { [ayon.id]: 1000 }, date: '2026-03-02' });
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    await fireEvent.press(screen.getByRole('button', { name: 'Settle up' }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/tour/${tour.id}/settle`);
  });

  it('shows the cost figures when no budget is set', async () => {
    const { service, ui } = await setup();
    const tour = service.startTour('Trip', 'Nirob', '2026-03-01');
    const o = service.tourSummary(tour.id).members[0].id;
    service.addExpense({ tourId: tour.id, title: 'Tea', category: 'Food', amount: 1000, payerId: o, sharedBy: [o], date: '2026-03-02' });
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.queryByText('Not set')).toBeNull();
    expect(screen.getByLabelText('Total cost ৳10')).toBeTruthy();
    expect(screen.getByLabelText('Paid ৳10')).toBeTruthy();
    expect(screen.getByLabelText('Your balance, even')).toBeTruthy();
  });

  it('keeps put-in and personal money off the Overview; they live on the person page', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    const owner = service.tourSummary(tour.id).members.find((m) => m.isOwner)!;
    service.setPersonalFund(tour.id, owner.id, 200000);
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.queryByText('You put in')).toBeNull();
    expect(screen.queryByText(/Personal money/)).toBeNull();
    expect(screen.queryByText(/^put in /)).toBeNull();
  });

  it('shows balance, paid and total cost, with every expense added into the total', async () => {
    const { service, ui } = await setup();
    mockParams = { id: seedBandarban(service).id };
    await render(ui(<Overview />));
    expect(screen.getByLabelText('Total cost ৳23,080')).toBeTruthy();
    expect(screen.getByLabelText(/^Paid ৳/)).toBeTruthy();
    expect(screen.getByLabelText(/^Your balance, /)).toBeTruthy();
    expect(screen.queryByText('Budget')).toBeNull();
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
    // Once as your balance at the top, once on your own row.
    expect(screen.getAllByText(/−৳1,056/)).toHaveLength(2);
    expect(screen.getByText(/−৳716/)).toBeTruthy();
  });

  it('gives tour money its own card with who gave it and a full button to add more', async () => {
    const { service, ui } = await setup();
    mockParams = { id: seedBandarban(service).id };
    await render(ui(<Overview />));
    expect(screen.getByRole('header', { name: 'Tour money' })).toBeTruthy();
    expect(screen.getByText(/^From \d+ (person|people)/)).toBeTruthy();
    const button = screen.getByRole('button', { name: 'Add to tour budget' });
    expect(screen.getByText('Add to tour budget')).toBeTruthy();
    await fireEvent.press(button);
    expect(mockRouter.push).toHaveBeenCalledWith(expect.stringMatching(/\/money-in$/));
  });

  it('raises the header and folds the expense button to a plus once the page scrolls', async () => {
    const { service, ui } = await setup();
    mockParams = { id: seedBandarban(service).id };
    await render(ui(<Overview />));
    expect(screen.getByText('+ Expense')).toBeTruthy();
    const scroll = screen.getByTestId('overview-scroll');
    await act(async () => {
      fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { y: 300, x: 0 }, contentSize: { height: 2000, width: 400 }, layoutMeasurement: { height: 800, width: 400 } } });
    });
    expect(screen.queryByText('+ Expense')).toBeNull();
    expect(screen.getByRole('button', { name: 'Add expense' })).toBeTruthy();
    const header = StyleSheet.flatten(screen.getByTestId('screen-header').props.style);
    expect(header.elevation).toBeGreaterThan(0);
  });

  it('shows the pot status for the pot holder', async () => {
    const { service, ui } = await setup();
    mockParams = { id: seedBandarban(service).id };
    await render(ui(<Overview />));
    expect(screen.getByText('Treasurer Sagar Da is short ৳9,120')).toBeTruthy();
  });

  it('shows a pot shortfall in the banner style, not small red text', async () => {
    const { service, ui } = await setup();
    mockParams = { id: seedBandarban(service).id };
    await render(ui(<Overview />));
    const style = StyleSheet.flatten(screen.getByText(/Treasurer Sagar Da is short/).props.style);
    expect(style.backgroundColor).toBe(colors.owesTint);
    expect(style.fontSize).toBeGreaterThanOrEqual(13);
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
    expect(screen.getByText('Balances do not add up by ৳10')).toBeTruthy();
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('shows a reopened notice when balances changed after payments', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    const s = service.tourSummary(tour.id);
    const owner = s.members.find((m) => m.isOwner)!;
    const sagar = s.members.find((m) => m.isPotHolder)!;
    service.recordPayment(tour.id, owner.id, sagar.id, 100_00, '2026-02-02');
    service.recordContribution(tour.id, owner.id, sagar.id, 50_00, '2026-02-03');
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.getByText(/Payments were recorded, but balances changed/)).toBeTruthy();
  });

  it('shows a guided start with one clear next step and no NaN for a tour without expenses', async () => {
    const { service, ui } = await setup();
    const tour = service.startTour('Empty trip', 'Nirob', '2026-03-01');
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.getByRole('header', { name: 'Who is coming along?' })).toBeTruthy();
    expect(screen.queryByText('No expenses or money yet')).toBeNull();
    expect(screen.queryByText(/NaN|Infinity/)).toBeNull();
    expect(screen.getByText('0 added')).toBeTruthy();
    expect(screen.getByText('Total cost')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Add people' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/tour/${tour.id}/people`);
    // The first expense opens the form itself, not the Expenses tab.
    await fireEvent.press(screen.getByRole('button', { name: 'Add first expense' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/tour/${tour.id}/expense-form`);
    await fireEvent.press(screen.getByRole('button', { name: 'Add to tour budget' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/tour/${tour.id}/money-in`);
  });

  it('counts the people already added in the checklist', async () => {
    const { service, ui } = await setup();
    const tour = service.startTour('Empty trip', 'Nirob', '2026-03-01');
    service.addMember(tour.id, 'Ayon', false);
    service.addMember(tour.id, 'Dip', false);
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.getByText('2 added')).toBeTruthy();
    // With friends added, the next step becomes the first expense.
    expect(screen.getByRole('header', { name: 'Add your first expense' })).toBeTruthy();
  });

  it('shows the tour dates and people count under the name', async () => {
    const { service, ui } = await setup();
    const tour = service.startTour('Sajek', 'Nirob', '2025-12-11', '2025-12-14');
    for (const name of ['Ayon', 'Arif', 'Dip', 'Sagar Da']) service.addMember(tour.id, name, false);
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.getByRole('header', { name: 'Sajek' })).toBeTruthy();
    expect(screen.getByText('11 Dec – 14 Dec 2025 · 5 people')).toBeTruthy();
  });

  it('shows what each person paid under their name', async () => {
    const { service, ui } = await setup();
    mockParams = { id: seedBandarban(service).id };
    await render(ui(<Overview />));
    const paid = (name: string) =>
      service
        .tourSummary(mockParams.id)
        .expenses.filter((e) => e.payerId === service.tourSummary(mockParams.id).members.find((m) => m.name === name)!.id)
        .reduce((s, e) => s + e.amount, 0);
    expect(paid('Sagar Da')).toBeGreaterThan(0);
    expect(screen.getByText(new RegExp(`^paid ${formatTaka(paid('Sagar Da'))} · share ৳`))).toBeTruthy();
    expect(screen.getAllByText(/^paid ৳/)).toHaveLength(5);
  });

  it('has a + Expense button that opens the expense form', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    await fireEvent.press(screen.getByRole('button', { name: 'Add expense' }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/tour/${tour.id}/expense-form`);
  });

  it('shows balances and the pot when money came in before any expense', async () => {
    const { service, ui } = await setup();
    const tour = service.startTour('Trip', 'Nirob', '2026-03-01');
    const sagar = service.addMember(tour.id, 'Sagar Da', true);
    const ayon = service.addMember(tour.id, 'Ayon', false);
    service.recordContribution(tour.id, ayon.id, sagar.id, 50000, '2026-03-02');
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.queryByText(/No expenses/)).toBeNull();
    expect(screen.getByText('Total ৳0')).toBeTruthy();
    expect(screen.getByText(/\+৳500/)).toBeTruthy();
    expect(screen.getByText(/−৳500/)).toBeTruthy();
    expect(screen.getByText('Treasurer Sagar Da holds ৳500')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add to tour budget' })).toBeTruthy();
  });

  it('keeps showing balances when every expense is deleted but money in remains', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    for (const e of service.tourSummary(tour.id).expenses) service.deleteExpense(e.id);
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.queryByText(/No expenses/)).toBeNull();
    expect(screen.getByLabelText('Your balance, you get ৳3,560')).toBeTruthy();
    expect(screen.getByText('Treasurer Sagar Da holds ৳13,960')).toBeTruthy();
  });

  it('shows no each figure once a 6th person joins', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    service.addMember(tour.id, 'Snigdha', false);
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.getByText('Total ৳23,080')).toBeTruthy();
    expect(screen.queryByText(/each/)).toBeNull();
  });

  it('shows no pot line once the tour is settled', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    for (const p of service.tourSummary(tour.id).payments) service.recordPayment(tour.id, p.fromId, p.toId, p.amount, '2026-02-02');
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.getByLabelText('Your balance, settled up')).toBeTruthy();
    expect(screen.queryByText(/Treasurer/)).toBeNull();
  });

  it('shows no pot line for a removed pot holder', async () => {
    const { service, ui } = await setup();
    const tour = service.startTour('Trip', 'Nirob', '2026-03-01');
    const owner = service.tourSummary(tour.id).members[0];
    const pot = service.addMember(tour.id, 'Sagar Da', true);
    service.addExpense({ tourId: tour.id, title: 'Tea', category: 'Food', amount: 1000, payerId: owner.id, sharedBy: [owner.id], date: '2026-03-02' });
    service.removeMember(tour.id, pot.id);
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.queryByText(/Treasurer/)).toBeNull();
  });
});

describe('Share bar', () => {
  async function shown() {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    const text = (mode: 'short' | 'full') =>
      formatTourText(service.tourSummary(tour.id), 'Bandarban', formatDateRange(tour.startDate, tour.endDate), mode);
    return { text };
  }

  it('copies the full text and shows Copied, which disappears after a moment', async () => {
    jest.useFakeTimers();
    try {
      const { text } = await shown();
      await fireEvent.press(screen.getByRole('button', { name: 'Copy details' }));
      await act(async () => {}); // flush the awaited copy before reading the label
      expect(Clipboard.setString).toHaveBeenCalledWith(text('full'));
      expect(Clipboard.setString).toHaveBeenCalledWith(expect.stringContaining('Expenses'));
      expect(screen.getByText('Copied')).toBeTruthy();
      await act(async () => { jest.advanceTimersByTime(2100); });
      expect(screen.queryByText('Copied')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('copies the short version', async () => {
    const { text } = await shown();
    await fireEvent.press(screen.getByRole('button', { name: 'Copy short version' }));
    expect(Clipboard.setString).toHaveBeenCalledWith(text('short'));
    expect(text('short')).not.toContain('Expenses');
  });

  it('makes Share the main button and the two copies secondary', async () => {
    await shown();
    const bg = (name: string) => StyleSheet.flatten(screen.getByRole('button', { name }).props.style).backgroundColor;
    expect(bg('Share')).toBe(colors.teal);
    expect(bg('Copy details')).toBe('transparent');
    expect(bg('Copy short version')).toBe('transparent');
  });

  it('shares the full text', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    const { text } = await shown();
    await fireEvent.press(screen.getByRole('button', { name: 'Share' }));
    expect(share).toHaveBeenCalledWith({ message: text('full') });
    share.mockRestore();
  });

  it('shows a readable error when the clipboard rejects', async () => {
    (Clipboard.setString as jest.Mock).mockImplementationOnce(() => { throw new Error('denied'); });
    await shown();
    await fireEvent.press(screen.getByRole('button', { name: 'Copy details' }));
    expect(screen.getByText('Could not copy. Please try again.')).toBeTruthy();
    expect(screen.queryByText('Copied')).toBeNull();
  });
});

describe('Overview sentence', () => {
  async function owned(build: (s: ReturnType<typeof createTourService>, tourId: string, ownerId: string, ayonId: string) => void) {
    const { service, ui } = await setup();
    const tour = service.startTour('Trip', 'Nirob', '2026-03-01');
    const ownerId = service.tourSummary(tour.id).members[0].id;
    const ayon = service.addMember(tour.id, 'Ayon', false);
    build(service, tour.id, ownerId, ayon.id);
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
  }
  const spend = (s: ReturnType<typeof createTourService>, tourId: string, payerId: string, sharedBy: string[]) =>
    s.addExpense({ tourId, title: 'Boat', category: 'Transport', amount: 2000, payerId, sharedBy, date: '2026-03-02' });

  it('says you are owed when the owner is ahead', async () => {
    await owned((s, t, o, a) => spend(s, t, o, [o, a]));
    expect(screen.getByLabelText('Your balance, you get ৳10')).toBeTruthy();
  });

  it('says you are even with a zero balance and no payments', async () => {
    await owned((s, t, o) => spend(s, t, o, [o]));
    expect(screen.getByLabelText('Your balance, even')).toBeTruthy();
  });

  it('says all settled after every payment is recorded', async () => {
    await owned((s, t, o, a) => {
      spend(s, t, o, [o, a]);
      s.recordPayment(t, a, o, 1000, '2026-03-03');
    });
    expect(screen.getByLabelText('Your balance, settled up')).toBeTruthy();
  });

  it('adds up what the owner owes two people', async () => {
    const { service, ui } = await setup();
    const tour = service.startTour('Trip', 'Nirob', '2026-03-01');
    const o = service.tourSummary(tour.id).members[0].id;
    const a = service.addMember(tour.id, 'Ayon', false).id;
    const b = service.addMember(tour.id, 'Bithi', false).id;
    service.addExpense({ tourId: tour.id, title: 'Boat', category: 'Transport', amount: 50000, payerId: a, sharedBy: [o, a], date: '2026-03-02' });
    service.addExpense({ tourId: tour.id, title: 'Tea', category: 'Food', amount: 30000, payerId: b, sharedBy: [o, b], date: '2026-03-02' });
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.getByLabelText('Your balance, you owe ৳400')).toBeTruthy();
  });

  it('says you owe when no payment names a receiver', async () => {
    const { service, repo, ui } = await setup();
    const tour = service.startTour('Trip', 'Nirob', '2026-03-01');
    const owner = service.tourSummary(tour.id).members[0];
    repo.saveExpense({ tourId: tour.id, title: 'Tea', category: 'Food', amount: 1000, payerId: null, shares: { [owner.id]: 1000 }, date: '2026-03-02' });
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.getByLabelText('Your balance, you owe ৳10')).toBeTruthy();
  });
});

describe('Tab items', () => {
  it('marks the active tab with a bold label and a filled pill, not colour alone', async () => {
    await render(
      <>
        <TabLabel title="Overview" focused color={colors.teal} />
        <TabLabel title="Settle" focused={false} color={colors.muted} />
        <TabIcon icon={Wallet} focused color={colors.teal} />
        <TabIcon icon={Wallet} focused={false} color={colors.muted} />
      </>,
    );
    expect(StyleSheet.flatten(screen.getByText('Overview').props.style)).toMatchObject({ fontFamily: fontFamily.bold, fontSize: 12 });
    expect(StyleSheet.flatten(screen.getByText('Settle').props.style).fontFamily).toBe(fontFamily.semibold);
    const [active, inactive] = screen.getAllByTestId('tab-indicator');
    expect(StyleSheet.flatten(active.props.style).backgroundColor).toBe(colors.tealTint);
    expect(StyleSheet.flatten(inactive.props.style).backgroundColor).toBe('transparent');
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

describe('owner position', () => {
  it('shows what you owe as a red minus figure, with the words, larger than the other figures, and opens your own page', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    mockParams = { id: tour.id };
    await render(ui(<Overview />));
    expect(screen.getByLabelText('Your balance, you owe ৳1,056')).toBeTruthy();
    expect(screen.queryByLabelText(/^You owe /)).toBeNull();
    const figure = StyleSheet.flatten(screen.getByText('−৳1,056').props.style);
    expect(figure.color).toBe(colors.owesOnTeal);
    expect(figure.fontSize).toBeGreaterThan(18);
    expect(screen.getByText('you owe')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'See how it adds up' }));
    const owner = service.tourSummary(tour.id).members.find((m) => m.isOwner)!;
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/tour/${tour.id}/person?memberId=${owner.id}`);
  });
});
