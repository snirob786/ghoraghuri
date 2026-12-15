import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Linking, Platform, StyleSheet } from 'react-native';
import { space } from '../../src/theme/tokens';
import { testInsets, withInsets } from '../helpers/safeArea';
import { withSnackbar } from '../helpers/snackbar';
import Clipboard from '@react-native-clipboard/clipboard';
import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import { setClock } from '../../src/features/expenses/dates';
import { ServiceProvider } from '../../src/providers/providers';
import { createTourService } from '../../src/services/tourService';
import { bandarbanExpenses, bandarbanMembers, bandarbanTransfers, ids } from '../fixtures/bandarban';
import { createTestDb } from '../helpers/testDb';
import MoneyIn from '../../src/screens/MoneyIn';
import Settle from '../../src/screens/Settle';

let mockParams: { id: string } = { id: '' };
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('../../src/navigation/router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
  usePreventRemove: () => () => {},
}));

jest.mock('@react-native-clipboard/clipboard', () => ({ __esModule: true, default: { setString: jest.fn() } }));

const mockOpenBkash = jest.fn(async () => {});
jest.mock('../../src/platform/bkash', () => ({
  ...jest.requireActual('../../src/platform/bkash'),
  openBkash: () => mockOpenBkash(),
}));

type Svc = ReturnType<typeof createTourService>;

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

function seedBandarban(svc: Svc) {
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
  // Bandarban was paid as they went: the journey ran from the first day, so Sagar Da's payments come from the treasure.
  svc.restoreJourney(tour.id, new Date(2026, 0, 1, 8, 0).toISOString(), new Date(2026, 0, 3, 20, 0).toISOString());
  return tour;
}

const idOf = (svc: Svc, tourId: string, name: string) => svc.tourSummary(tourId).members.find((m) => m.name === name)!.id;
const transfers = (svc: Svc, tourId: string) => svc.tourSummary(tourId).transfers;
const payments = (svc: Svc, tourId: string) => transfers(svc, tourId).filter((t) => t.kind === 'payment');

async function openSettle() {
  const { service, repo, ui } = await setup();
  const tour = seedBandarban(service);
  mockParams = { id: tour.id };
  await render(ui(<Settle />));
  return { service, repo, ui, tour };
}

async function openMoneyIn(seed = true) {
  const { service, ui } = await setup();
  const tour = seed ? seedBandarban(service) : service.startTour('Trip', 'Nirob', '2026-01-01');
  mockParams = { id: tour.id };
  await render(ui(<MoneyIn />));
  return { service, tour, ui };
}

const markButtons = () => screen.getAllByRole('button', { name: /^Mark paid,/ });
const saveButton = () => screen.getByRole('button', { name: 'Save to budget' });
const saveDisabled = () => saveButton().props.accessibilityState.disabled;

beforeEach(() => {
  jest.clearAllMocks();
  setClock(() => new Date(2026, 1, 10));
});
afterEach(() => setClock());

describe('Settle up screen', () => {
  it('lists four payments for the seeded tour with friendly copy', async () => {
    await openSettle();
    expect(screen.getByText('4 payments left to even everyone out')).toBeTruthy();
    expect(screen.getAllByText(/ pays | pay /)).toHaveLength(4);
    expect(screen.getByText('You pay Sagar Da')).toBeTruthy();
    expect(screen.getByText('৳1,056')).toBeTruthy();
    expect(screen.getByText("Everyone's balances add up to ৳0")).toBeTruthy();
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/fewest/i);
  });

  it('Mark paid records the exact amount once and moves the row to Paid', async () => {
    const { service, tour } = await openSettle();
    const first = markButtons()[0];
    const before = transfers(service, tour.id).length;
    await fireEvent.press(first);
    await fireEvent.press(first);
    const recorded = payments(service, tour.id);
    expect(recorded).toHaveLength(1);
    expect(transfers(service, tour.id)).toHaveLength(before + 1);
    expect(recorded[0].date).toBe('2026-02-10');
    expect(screen.getAllByText(/ pays | pay /)).toHaveLength(3);
    expect(screen.getByText('3 payments left to even everyone out')).toBeTruthy();
    expect(screen.getByText('Paid')).toBeTruthy();
    expect(screen.getAllByText(/ paid .* ৳/)).toHaveLength(1);
  });

  it('does not show the reopened notice after one ordinary partial payment', async () => {
    await openSettle();
    await fireEvent.press(markButtons()[0]);
    expect(screen.queryByText(/balances changed/)).toBeNull();
    expect(screen.getAllByText(/ pays | pay /)).toHaveLength(3);
  });

  it('records Nirob paying Sagar Da ৳1,056 exactly', async () => {
    const { service, tour } = await openSettle();
    await fireEvent.press(screen.getByRole('button', { name: 'Mark paid, You pay Sagar Da' }));
    const [p] = payments(service, tour.id);
    expect([p.fromId, p.toId, p.amount]).toEqual([idOf(service, tour.id, 'Nirob'), idOf(service, tour.id, 'Sagar Da'), 105600]);
    expect(screen.getByText('You paid Sagar Da ৳1,056')).toBeTruthy();
    expect(screen.getByText('Today')).toBeTruthy();
  });

  it('shows the amount larger than the names', async () => {
    await openSettle();
    const amount = StyleSheet.flatten(screen.getByText('৳1,056').props.style);
    const who = StyleSheet.flatten(screen.getByText('You pay Sagar Da').props.style);
    expect(amount.fontSize).toBe(20);
    expect(amount.fontSize).toBeGreaterThan(who.fontSize);
  });

  it('Mark paid confirms with a snackbar whose Undo removes the payment again', async () => {
    const { service, ui, tour } = await setup().then(async (s) => ({ ...s, tour: seedBandarban(s.service) }));
    mockParams = { id: tour.id };
    await render(withSnackbar(ui(<Settle />)));
    await fireEvent.press(screen.getByRole('button', { name: 'Mark paid, You pay Sagar Da' }));
    expect(screen.getByTestId('snackbar')).toBeTruthy();
    expect(screen.getAllByText('You paid Sagar Da ৳1,056')).toHaveLength(2);
    expect(payments(service, tour.id)).toHaveLength(1);
    await fireEvent.press(within(screen.getByTestId('snackbar')).getByRole('button', { name: 'Undo' }));
    expect(payments(service, tour.id)).toHaveLength(0);
    expect(screen.queryByTestId('snackbar')).toBeNull();
    expect(screen.getAllByText(/ pays | pay /)).toHaveLength(4);
  });

  it('Pay with bKash copies the amount first and says so', async () => {
    const { ui, tour } = await setup().then(async (s) => ({ ...s, tour: seedBandarban(s.service) }));
    mockParams = { id: tour.id };
    await render(withSnackbar(ui(<Settle />)));
    await fireEvent.press(screen.getByRole('button', { name: 'Pay with bKash, You pay Sagar Da' }));
    await act(async () => {}); // flush the awaited copy before reading the snackbar
    expect(Clipboard.setString).toHaveBeenCalledWith('1056');
    const copiedAt = (Clipboard.setString as jest.Mock).mock.invocationCallOrder[0];
    expect(copiedAt).toBeLessThan(mockOpenBkash.mock.invocationCallOrder[0]);
    expect(screen.getByText('৳1,056 copied — paste it in bKash')).toBeTruthy();
  });

  it('offers Pay with bKash only on the payments you make', async () => {
    await openSettle();
    // Four payments left; only "You pay Sagar Da" is yours to send.
    expect(screen.getAllByRole('button', { name: /^Mark paid, / })).toHaveLength(4);
    expect(screen.getAllByRole('button', { name: /^Pay with bKash, / }).map((b) => b.props.accessibilityLabel)).toEqual(['Pay with bKash, You pay Sagar Da']);
  });

  it('Pay with bKash opens bKash and records nothing', async () => {
    const { service, tour } = await openSettle();
    const before = transfers(service, tour.id).length;
    await fireEvent.press(screen.getByRole('button', { name: 'Pay with bKash, You pay Sagar Da' }));
    expect(mockOpenBkash).toHaveBeenCalledTimes(1);
    expect(transfers(service, tour.id)).toHaveLength(before);
    expect(screen.getAllByText(/ pays | pay /)).toHaveLength(4);
  });

  it('recording all four leaves Everyone is settled', async () => {
    await openSettle();
    for (let i = 0; i < 4; i++) await fireEvent.press(markButtons()[0]);
    expect(screen.getByText('Everyone is settled')).toBeTruthy();
    expect(screen.queryByText(/payments? left to even everyone out/)).toBeNull();
    expect(screen.getAllByText(/ paid .* ৳/)).toHaveLength(4);
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/fewest/i);
  });

  it('shows the reopened notice when an expense changes after settling', async () => {
    const { service, ui, tour } = await openSettle();
    for (let i = 0; i < 4; i++) await fireEvent.press(markButtons()[0]);
    const lunch = service.tourSummary(tour.id).expenses.find((e) => e.title === 'Lunch')!;
    service.updateExpense(lunch.id, {
      tourId: tour.id, title: lunch.title, category: lunch.category, amount: 300000,
      payerId: lunch.payerId!, sharedBy: Object.keys(lunch.shares), date: lunch.date,
    });
    await screen.unmount();
    await render(ui(<Settle />));
    expect(screen.getByText('Payments were recorded, but balances changed. A few payments are needed again.')).toBeTruthy();
    expect(screen.getAllByText(/ pays | pay /).length).toBeGreaterThan(0);
  });

  it('warns and hides payments when balances do not add up', async () => {
    const { service, repo, ui } = await setup();
    const tour = service.startTour('Trip', 'Nirob', '2026-03-01');
    const ayon = service.addMember(tour.id, 'Ayon', false);
    repo.saveExpense({ tourId: tour.id, title: 'Tea stall', category: 'Food', amount: 1000, payerId: null, shares: { [ayon.id]: 1000 }, date: '2026-03-02' });
    mockParams = { id: tour.id };
    await render(ui(<Settle />));
    expect(screen.getByText('Balances do not add up by ৳10')).toBeTruthy();
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByText(/ pays | pay /)).toBeNull();
    expect(screen.queryByText('A few payments left to even everyone out')).toBeNull();
    expect(screen.queryByText("Everyone's balances add up to ৳0")).toBeNull();
  });

  it('settles money that came in before any expense', async () => {
    const { service, ui } = await setup();
    const tour = service.startTour('Trip', 'Nirob', '2026-03-01');
    const sagar = service.addMember(tour.id, 'Sagar Da', true);
    const ayon = service.addMember(tour.id, 'Ayon', false);
    service.recordContribution(tour.id, ayon.id, sagar.id, 50000, '2026-03-02');
    mockParams = { id: tour.id };
    await render(ui(<Settle />));
    expect(screen.queryByText('Nothing to settle yet')).toBeNull();
    expect(screen.getByText('1 payment left to even everyone out')).toBeTruthy();
    expect(screen.getByText('Sagar Da pays Ayon')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Mark paid, Sagar Da pays Ayon' }));
    expect(screen.getByText('Everyone is settled')).toBeTruthy();
  });

  it('shows a friendly empty state for a tour with no expenses', async () => {
    const { service, ui } = await setup();
    mockParams = { id: service.startTour('Trip', 'Nirob', '2026-03-01').id };
    await render(ui(<Settle />));
    expect(screen.getByText('Nothing to settle yet')).toBeTruthy();
  });

  it('offers Add expense from the empty state', async () => {
    const { service, ui } = await setup();
    const tour = service.startTour('Trip', 'Nirob', '2026-03-01');
    mockParams = { id: tour.id };
    await render(ui(<Settle />));
    await fireEvent.press(screen.getByRole('button', { name: 'Add expense' }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/tour/${tour.id}/expense-form`);
  });

  it('shows the tour name above the Settle up title', async () => {
    await openSettle();
    expect(screen.getByText('Bandarban')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Settle up' })).toBeTruthy();
  });
});

describe('Forms sit inside the safe area', () => {
  it('pads the money in footer above the gesture bar and the header below the status bar', async () => {
    const { service, ui } = await setup();
    mockParams = { id: seedBandarban(service).id };
    await render(withInsets(ui(<MoneyIn />)));
    expect(StyleSheet.flatten(screen.getByTestId('form-footer').props.style).paddingBottom).toBe(testInsets.bottom + space.lg);
    expect(StyleSheet.flatten(screen.getByTestId('screen-header').props.style).paddingTop).toBe(testInsets.top + space.md);
    expect(screen.getByRole('header', { name: 'Add to treasure' })).toBeTruthy();
    expect(screen.getByText('Cash handed to the treasurer, who pays from it during the tour.')).toBeTruthy();
  });

  it('keeps the 40px amount readable at large text sizes', async () => {
    const { service, ui } = await setup();
    mockParams = { id: seedBandarban(service).id };
    await render(ui(<MoneyIn />));
    expect(screen.getByLabelText('Amount').props.maxFontSizeMultiplier).toBe(1.3);
  });

  it('confirms saved money in with a snackbar', async () => {
    const { service, ui } = await setup();
    mockParams = { id: seedBandarban(service).id };
    await render(withSnackbar(ui(<MoneyIn />)));
    await fireEvent.press(screen.getByRole('button', { name: 'Given by Nirob' }));
    await fireEvent.changeText(screen.getByLabelText('Amount'), '3,560');
    await fireEvent.press(saveButton());
    expect(screen.getByText('Added to treasure · ৳3,560')).toBeTruthy();
    expect(screen.getByTestId('snackbar').props.accessibilityLiveRegion).toBe('polite');
  });
});

describe('Settle up: undo a payment', () => {
  it('asks before undoing, and Cancel keeps the payment', async () => {
    const { service, tour } = await openSettle();
    await fireEvent.press(screen.getByRole('button', { name: 'Mark paid, You pay Sagar Da' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Undo payment, You paid Sagar Da ৳1,056' }));
    expect(screen.getByText('Undo this payment?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('Undo this payment?')).toBeNull();
    expect(payments(service, tour.id)).toHaveLength(1);
  });

  it('Yes, undo deletes the payment once, logs it and the payment is needed again', async () => {
    const { service, repo, tour } = await openSettle();
    await fireEvent.press(screen.getByRole('button', { name: 'Mark paid, You pay Sagar Da' }));
    expect(screen.getAllByText(/ pays | pay /)).toHaveLength(3);
    const [paid] = payments(service, tour.id);
    await fireEvent.press(screen.getByRole('button', { name: 'Undo payment, You paid Sagar Da ৳1,056' }));
    const yes = screen.getByRole('button', { name: 'Yes, undo' });
    await fireEvent.press(yes);
    await fireEvent.press(yes);
    expect(payments(service, tour.id)).toHaveLength(0);
    expect(screen.queryByText('Paid')).toBeNull();
    expect(screen.getAllByText(/ pays | pay /)).toHaveLength(4);
    expect(screen.getByText('You pay Sagar Da')).toBeTruthy();
    const deletes = repo.listActivity(tour.id).filter((a) => a.action === 'delete' && a.entityType === 'transfer');
    expect(deletes.map((a) => a.entityId)).toEqual([paid.id]);
  });
});

describe('Money in form', () => {
  it('records ৳3,560 from Nirob to Sagar Da, updating the balance and the pot line', async () => {
    const { service, tour } = await openMoneyIn();
    const nirob = idOf(service, tour.id, 'Nirob');
    const sagar = idOf(service, tour.id, 'Sagar Da');
    const before = service.tourSummary(tour.id);
    expect(saveDisabled()).toBe(false);
    await fireEvent.press(saveButton());
    expect(screen.getByText('Enter an amount greater than zero.')).toBeTruthy();
    expect(service.tourSummary(tour.id).transfers).toHaveLength(before.transfers.length);
    expect(mockRouter.back).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Given by Nirob' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Held by Sagar Da' }));
    await fireEvent.changeText(screen.getByLabelText('Amount'), '3,560');
    await fireEvent.changeText(screen.getByLabelText('Note'), 'Second trip fund');
    expect(screen.queryByText('Enter an amount greater than zero.')).toBeNull();
    await fireEvent.press(saveButton());
    const after = service.tourSummary(tour.id);
    expect(after.balances[nirob] - before.balances[nirob]).toBe(356000);
    expect(after.pots[sagar] - before.pots[sagar]).toBe(356000);
    const added = after.transfers.filter((t) => t.kind === 'contribution' && t.note === 'Second trip fund');
    expect(added).toHaveLength(1);
    expect(added[0].date).toBe('2026-02-10');
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('records once on a double tap of Save', async () => {
    const { service, tour } = await openMoneyIn();
    const before = transfers(service, tour.id).length;
    await fireEvent.press(screen.getByRole('button', { name: 'Given by Nirob' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Held by Sagar Da' }));
    await fireEvent.changeText(screen.getByLabelText('Amount'), '500');
    const save = saveButton();
    await fireEvent.press(save);
    await fireEvent.press(save);
    expect(transfers(service, tour.id)).toHaveLength(before + 1);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('rejects an amount of zero', async () => {
    const { service, tour } = await openMoneyIn();
    const before = transfers(service, tour.id).length;
    await fireEvent.press(screen.getByRole('button', { name: 'Given by Nirob' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Held by Sagar Da' }));
    await fireEvent.changeText(screen.getByLabelText('Amount'), '0');
    await fireEvent(screen.getByLabelText('Amount'), 'blur');
    expect(screen.getByText('Enter an amount greater than zero.')).toBeTruthy();
    await fireEvent.press(saveButton());
    expect(transfers(service, tour.id)).toHaveLength(before);
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('preselects the only treasurer, who can also add their own money', async () => {
    await openMoneyIn();
    expect(screen.getByRole('button', { name: 'Held by Sagar Da' }).props.accessibilityState.selected).toBe(true);
    expect(screen.getByRole('button', { name: 'Given by Sagar Da' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Given by Nirob' })).toBeTruthy();
  });

  it('records the treasurer adding their own money to the budget', async () => {
    const { service, tour } = await openMoneyIn();
    await fireEvent.press(screen.getByRole('button', { name: 'Given by Sagar Da' }));
    await fireEvent.changeText(screen.getByLabelText('Amount'), '5,000');
    await fireEvent.press(saveButton());
    const own = service.tourSummary(tour.id).transfers.filter((t) => t.kind === 'contribution' && t.amount === 500000);
    expect(own).toHaveLength(1);
    expect(own[0].fromId).toBe(own[0].toId);
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('with two treasurers, a giver who is also the chosen treasurer stays selected', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    service.setPotHolder(tour.id, idOf(service, tour.id, 'Ayon'), true);
    mockParams = { id: tour.id };
    await render(ui(<MoneyIn />));
    expect(screen.getByRole('button', { name: 'Held by Sagar Da' }).props.accessibilityState.selected).toBe(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Given by Ayon' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Held by Ayon' }));
    expect(screen.getByRole('button', { name: 'Given by Ayon' }).props.accessibilityState.selected).toBe(true);
  });

  it('asks who keeps the money when there are two treasurers and none is chosen', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    service.setPotHolder(tour.id, idOf(service, tour.id, 'Ayon'), true);
    mockParams = { id: tour.id };
    await render(ui(<MoneyIn />));
    await fireEvent.changeText(screen.getByLabelText('Amount'), '500');
    await fireEvent.press(saveButton());
    expect(screen.getByText('Choose who keeps the money.')).toBeTruthy();
  });

  it('asks before throwing away typed input', async () => {
    await openMoneyIn();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    await fireEvent.changeText(screen.getByLabelText('Amount'), '500');
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('Discard changes?')).toBeTruthy();
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Discard' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(2);
  });

  it('records the date picked from the calendar', async () => {
    const { service, tour } = await openMoneyIn();
    await fireEvent.press(screen.getByRole('button', { name: 'Given by Nirob' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Held by Sagar Da' }));
    await fireEvent.changeText(screen.getByLabelText('Amount'), '500');
    await fireEvent.press(screen.getByRole('button', { name: /^Date, / }));
    await fireEvent.press(screen.getByLabelText('Sunday 8 February 2026'));
    await fireEvent.press(saveButton());
    const added = service.tourSummary(tour.id).transfers.filter((t) => t.kind === 'contribution' && t.amount === 50000);
    expect(added[added.length - 1].date).toBe('2026-02-08');
  });

  it('explains when nobody is the treasurer, records nothing, and offers a way to People', async () => {
    const { service, tour } = await openMoneyIn(false);
    expect(screen.getByText('Choose a treasurer on the People tab first.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Amount'), '500');
    await fireEvent.press(saveButton());
    expect(transfers(service, tour.id)).toHaveLength(0);
    expect(mockRouter.back).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Go to People' }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/tour/${tour.id}/people`);
  });
});

describe('Money in list', () => {
  it('lists contributions newest first with who, amount and date', async () => {
    const { service, tour, ui } = await openMoneyIn();
    await screen.unmount();
    const nirob = idOf(service, tour.id, 'Nirob');
    const sagar = idOf(service, tour.id, 'Sagar Da');
    service.recordContribution(tour.id, nirob, sagar, 20000, '2026-02-09');
    await render(ui(<MoneyIn />));
    expect(screen.getByText('Added to the budget so far')).toBeTruthy();
    const rows = screen.getAllByText(/ → Sagar Da ৳/).map((n) => n.props.children);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toBe('Nirob → Sagar Da ৳200');
    expect(screen.getByText('Ayon → Sagar Da ৳3,500')).toBeTruthy();
    // One in the list row, one on the date field's Yesterday shortcut chip.
    expect(screen.getAllByText('Yesterday')).toHaveLength(2);
  });

  it('asks before deleting, and Cancel keeps the money in', async () => {
    const { service, tour } = await openMoneyIn();
    const before = transfers(service, tour.id).length;
    await fireEvent.press(screen.getByRole('button', { name: 'Remove from budget, Ayon → Sagar Da ৳3,500' }));
    expect(screen.getByText('Remove this from the budget?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('Remove this from the budget?')).toBeNull();
    expect(transfers(service, tour.id)).toHaveLength(before);
  });

  it('Yes, delete removes it once, logs it and balances recompute', async () => {
    const { service, tour } = await openMoneyIn();
    const ayon = idOf(service, tour.id, 'Ayon');
    const sagar = idOf(service, tour.id, 'Sagar Da');
    const before = service.tourSummary(tour.id);
    await fireEvent.press(screen.getByRole('button', { name: 'Remove from budget, Ayon → Sagar Da ৳3,500' }));
    const yes = screen.getByRole('button', { name: 'Yes, delete' });
    await fireEvent.press(yes);
    await fireEvent.press(yes);
    const after = service.tourSummary(tour.id);
    expect(after.transfers).toHaveLength(before.transfers.length - 1);
    expect(after.balances[ayon]).toBe(before.balances[ayon] - 350000);
    expect(after.pots[sagar]).toBe(before.pots[sagar] - 350000);
    expect(screen.queryByText('Ayon → Sagar Da ৳3,500')).toBeNull();
    expect(screen.getAllByText(/ → Sagar Da ৳/)).toHaveLength(3);
    const log = service.listActivity(tour.id).at(-1)!;
    expect([log.action, log.entityType]).toEqual(['delete', 'transfer']);
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('shows no list when no money has come in yet', async () => {
    await openMoneyIn(false);
    expect(screen.queryByText('Added to the budget so far')).toBeNull();
  });
});

describe('openBkash', () => {
  const { openBkash } = jest.requireActual('../../src/platform/bkash') as typeof import('../../src/platform/bkash');
  const asPlatform = (os: 'android' | 'ios') =>
    jest.spyOn(Platform, 'select').mockImplementation((spec) => {
      const s = spec as Record<string, unknown>;
      return (s[os] ?? s.default) as never;
    });
  afterEach(() => jest.restoreAllMocks());

  it('opens the bKash app directly when it is installed', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await openBkash();
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith('bkash://');
  });

  it('opens the Android store listing when bKash cannot be opened', async () => {
    asPlatform('android');
    const open = jest.spyOn(Linking, 'openURL').mockRejectedValueOnce(new Error('no app')).mockResolvedValue(true);
    await openBkash();
    expect(open.mock.calls.map((c) => c[0])).toEqual(['bkash://', 'market://details?id=com.bkash.customerapp']);
  });

  it('falls back to the Play Store web page on Android', async () => {
    asPlatform('android');
    const open = jest
      .spyOn(Linking, 'openURL')
      .mockRejectedValueOnce(new Error('no app'))
      .mockRejectedValueOnce(new Error('no market'))
      .mockResolvedValue(true);
    await openBkash();
    expect(open.mock.calls.map((c) => c[0])).toEqual([
      'bkash://',
      'market://details?id=com.bkash.customerapp',
      'https://play.google.com/store/apps/details?id=com.bkash.customerapp',
    ]);
  });

  it('uses the App Store listing on iOS', async () => {
    asPlatform('ios');
    const open = jest.spyOn(Linking, 'openURL').mockRejectedValueOnce(new Error('no app')).mockResolvedValue(true);
    await openBkash();
    expect(open.mock.calls.map((c) => c[0])).toEqual(['bkash://', 'https://apps.apple.com/app/id1051331043']);
  });

  it('resolves without throwing when every open fails', async () => {
    asPlatform('android');
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('nope'));
    await expect(openBkash()).resolves.toBeUndefined();
  });
});
