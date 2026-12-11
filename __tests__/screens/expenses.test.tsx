import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import { ServiceProvider } from '../../src/providers/providers';
import { createTourService } from '../../src/services/tourService';
import { bandarbanExpenses, bandarbanMembers, bandarbanTransfers, ids } from '../fixtures/bandarban';
import { createTestDb } from '../helpers/testDb';
import { setClock } from '../../src/features/expenses/dates';
import { colors, space } from '../../src/theme/tokens';
import { StyleSheet } from 'react-native';
import { testInsets, withInsets } from '../helpers/safeArea';
import { withSnackbar } from '../helpers/snackbar';
import ExpenseForm from '../../src/screens/ExpenseForm';
import Expenses from '../../src/screens/Expenses';

let mockParams: { id: string; expenseId?: string; category?: string; at?: string } = { id: '' };
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('../../src/navigation/router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
  usePreventRemove: () => () => {},
}));

jest.mock('../../src/platform/photos', () => ({
  pickPhotos: jest.fn(),
  photoUri: (f: string) => `file:///docs/photos/${f}`,
  photoExists: jest.fn(() => Promise.resolve(true)),
}));
const pickPhotos = jest.requireMock('../../src/platform/photos').pickPhotos as jest.Mock;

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
  return { service, ui };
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


async function openForm(expenseTitle?: string) {
  const { service, ui } = await setup();
  const tour = seedBandarban(service);
  const expense = expenseTitle ? service.tourSummary(tour.id).expenses.find((e) => e.title === expenseTitle) : undefined;
  mockParams = { id: tour.id, expenseId: expense?.id };
  const view = await render(ui(<ExpenseForm />));
  return { service, ui, tour, expense, view };
}

async function openList() {
  const { service, ui } = await setup();
  const tour = seedBandarban(service);
  mockParams = { id: tour.id };
  await render(ui(<Expenses />));
  return { service, ui, tour };
}

const saveButton = () => screen.getByRole('button', { name: 'Save expense' });
const saveDisabled = () => saveButton().props.accessibilityState.disabled;
const titles = (svc: Svc, tourId: string) => svc.tourSummary(tourId).expenses.map((e) => e.title);

async function fillBasics(amount: string, title = 'Guide fee') {
  await fireEvent.changeText(screen.getByLabelText('Amount'), amount);
  await fireEvent.changeText(screen.getByLabelText('What for'), title);
  await fireEvent.press(screen.getByRole('button', { name: 'Paid by Sagar Da' }));
}

afterEach(() => setClock());

beforeEach(() => {
  mockRouter.push.mockClear();
  mockRouter.back.mockClear();
});

describe('Expense form', () => {
  it('splits 1,100 across 5 people as five rows of 220 that add up', async () => {
    await openForm();
    await fillBasics('1,100');
    expect(screen.getAllByText('৳220')).toHaveLength(5);
    expect(screen.getByText('Shares add up to ৳1,100')).toBeTruthy();
    expect(saveDisabled()).toBe(false);
  });

  it('splits 1,000 across 3 as 333.34 / 333.33 / 333.33 and still adds up', async () => {
    await openForm();
    await fillBasics('1000');
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Split with Arif' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Split with Dip' }));
    expect(screen.getAllByText('৳333.34')).toHaveLength(1);
    expect(screen.getAllByText('৳333.33')).toHaveLength(2);
    expect(screen.getByText('Shares add up to ৳1,000')).toBeTruthy();
  });

  it('shows what is left when custom shares are 100 short and will not save until they add up', async () => {
    const { service, tour } = await openForm();
    await fillBasics('1100');
    await fireEvent(screen.getByLabelText('Custom amounts'), 'valueChange', true);
    expect(saveDisabled()).toBe(false);
    await fireEvent.changeText(screen.getByLabelText('Amount for Ayon'), '120');
    expect(screen.getByText('৳100 left to assign')).toBeTruthy();
    await fireEvent.press(saveButton());
    expect(screen.getByText('The shares must add up to ৳1,100.')).toBeTruthy();
    expect(titles(service, tour.id)).not.toContain('Guide fee');
    expect(mockRouter.back).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Amount for Ayon'), '220');
    expect(screen.queryByText('The shares must add up to ৳1,100.')).toBeNull();
    await fireEvent.press(saveButton());
    expect(titles(service, tour.id)).toContain('Guide fee');
  });

  it('saves custom shares that add up', async () => {
    const { service, tour } = await openForm();
    await fillBasics('1100');
    await fireEvent(screen.getByLabelText('Custom amounts'), 'valueChange', true);
    await fireEvent.changeText(screen.getByLabelText('Amount for Ayon'), '120');
    await fireEvent.changeText(screen.getByLabelText('Amount for Dip'), '320');
    await fireEvent.press(saveButton());
    const saved = service.tourSummary(tour.id).expenses.find((e) => e.title === 'Guide fee')!;
    expect(Object.values(saved.shares).sort((a, b) => a - b)).toEqual([12000, 22000, 22000, 22000, 32000]);
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it.each([
    ['amount 0', async () => fireEvent.changeText(screen.getByLabelText('Amount'), '0'), 'Enter an amount greater than zero.'],
    ['blank title', async () => fireEvent.changeText(screen.getByLabelText('What for'), '  '), 'Add what this was for.'],
  ])('keeps Save enabled but asks for the missing field instead of saving (%s)', async (_name, breakIt, message) => {
    const { service, tour } = await openForm();
    const before = titles(service, tour.id).length;
    await fillBasics('500');
    await breakIt();
    expect(saveDisabled()).toBe(false);
    expect(screen.queryByText(message)).toBeNull();
    await fireEvent.press(saveButton());
    expect(screen.getByText(message)).toBeTruthy();
    expect(titles(service, tour.id)).toHaveLength(before);
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('shows only the first missing field when several are missing', async () => {
    await openForm();
    await fireEvent.press(saveButton());
    expect(screen.getByText('Enter an amount greater than zero.')).toBeTruthy();
    expect(screen.queryByText('Add what this was for.')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Amount'), '500');
    expect(screen.queryByText('Enter an amount greater than zero.')).toBeNull();
    await fireEvent.press(saveButton());
    expect(screen.getByText('Add what this was for.')).toBeTruthy();
  });

  it('shows the amount message only after leaving the field, never while typing', async () => {
    await openForm();
    const amount = () => screen.getByLabelText('Amount');
    await fireEvent.changeText(amount(), '12.');
    expect(screen.queryByText('Enter an amount greater than zero.')).toBeNull();
    await fireEvent.changeText(amount(), '0');
    expect(screen.queryByText('Enter an amount greater than zero.')).toBeNull();
    await fireEvent(amount(), 'blur');
    expect(screen.getByText('Enter an amount greater than zero.')).toBeTruthy();
    await fireEvent.changeText(amount(), '12.5');
    expect(screen.queryByText('Enter an amount greater than zero.')).toBeNull();
  });

  it('reads an amount typed in Bangla digits', async () => {
    const { service, tour } = await openForm();
    await fillBasics('১,১০০');
    expect(screen.getAllByText('৳220')).toHaveLength(5);
    await fireEvent.press(saveButton());
    expect(service.tourSummary(tour.id).expenses.find((e) => e.title === 'Guide fee')!.amount).toBe(110000);
  });

  it('starts a new expense with the only pot holder as the payer', async () => {
    await openForm();
    expect(screen.getByRole('button', { name: 'Paid by Sagar Da' }).props.accessibilityState.selected).toBe(true);
  });

  it('keeps the payer chosen when it is tapped again (one payer, like a radio button)', async () => {
    await openForm();
    await fireEvent.press(screen.getByRole('button', { name: 'Paid by Dip' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Paid by Dip' }));
    expect(screen.getByRole('button', { name: 'Paid by Dip' }).props.accessibilityState.selected).toBe(true);
    expect(screen.getByRole('button', { name: 'Paid by Sagar Da' }).props.accessibilityState.selected).toBe(false);
  });

  it('asks who paid when nobody holds the pot and no payer is chosen', async () => {
    const { service, ui } = await setup();
    // A tour with no treasurer at all.
    const tour = service.startTour('Sajek', 'Nirob', '2026-01-01', '2026-01-03', false);
    service.addMember(tour.id, 'Sagar Da', false);
    service.addMember(tour.id, 'Arif', false);
    mockParams = { id: tour.id };
    await render(ui(<ExpenseForm />));
    expect(screen.getByRole('button', { name: 'Paid by Sagar Da' }).props.accessibilityState.selected).toBe(false);
    await fireEvent.changeText(screen.getByLabelText('Amount'), '500');
    await fireEvent.changeText(screen.getByLabelText('What for'), 'Tea');
    await fireEvent.press(saveButton());
    expect(screen.getByText('Choose who paid.')).toBeTruthy();
    expect(titles(service, tour.id)).not.toContain('Tea');
    await fireEvent.press(screen.getByRole('button', { name: 'Paid by Arif' }));
    expect(screen.queryByText('Choose who paid.')).toBeNull();
    await fireEvent.press(saveButton());
    expect(titles(service, tour.id)).toContain('Tea');
  });

  it('needs at least one person to share', async () => {
    const { service, tour } = await openForm();
    await fillBasics('500');
    for (const name of ['Nirob', 'Ayon', 'Arif', 'Sagar Da', 'Dip']) {
      await fireEvent.press(screen.getByRole('checkbox', { name: `Split with ${name}` }));
    }
    expect(screen.getByText('Choose at least one person to share the expense.')).toBeTruthy();
    await fireEvent.press(saveButton());
    expect(titles(service, tour.id)).not.toContain('Guide fee');
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('focuses the amount for a new expense only, and selects it on focus', async () => {
    const { view } = await openForm();
    expect(screen.getByLabelText('Amount').props.autoFocus).toBe(true);
    expect(screen.getByLabelText('Amount').props.selectTextOnFocus).toBe(true);
    await view.unmount();
    await openForm('Lunch');
    expect(screen.getByLabelText('Amount').props.autoFocus).toBeFalsy();
  });

  it('gives the custom share boxes a visible border and selects their text on focus', async () => {
    await openForm();
    await fillBasics('1100');
    await fireEvent(screen.getByLabelText('Custom amounts'), 'valueChange', true);
    const box = screen.getByLabelText('Amount for Ayon');
    expect(box.props.selectTextOnFocus).toBe(true);
    expect(box).toHaveStyle({ borderColor: colors.line });
  });

  it('uses the light grey for placeholders so an empty amount does not look like a value', async () => {
    await openForm();
    expect(screen.getByLabelText('Amount').props.placeholderTextColor).toBe(colors.grey);
    expect(screen.getByLabelText('What for').props.placeholderTextColor).toBe(colors.grey);
  });

  it('does not offer a removed member as payer or sharer', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    service.addMember(tour.id, 'Snigdha', false);
    const snigdha = service.tourSummary(tour.id).members.find((m) => m.name === 'Snigdha')!;
    service.removeMember(tour.id, snigdha.id);
    mockParams = { id: tour.id };
    await render(ui(<ExpenseForm />));
    expect(screen.queryByRole('button', { name: 'Paid by Snigdha' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Split with Snigdha' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Paid by Dip' })).toBeTruthy();
  });

  it('adds a category from the keyboard, can cancel, and stays open on an empty name', async () => {
    await openForm();
    await fireEvent.press(screen.getByRole('button', { name: '+ Add category' }));
    const input = screen.getByLabelText('New category');
    expect(input.props.autoFocus).toBe(true);
    expect(input.props.autoCapitalize).toBe('words');
    expect(input.props.returnKeyType).toBe('done');
    await fireEvent(input, 'submitEditing');
    expect(screen.getByLabelText('New category')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel new category' }));
    expect(screen.queryByLabelText('New category')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: '+ Add category' }));
    await fireEvent.changeText(screen.getByLabelText('New category'), 'Snacks');
    await fireEvent(screen.getByLabelText('New category'), 'submitEditing');
    expect(screen.queryByLabelText('New category')).toBeNull();
    expect(screen.getByRole('button', { name: 'Category Snacks' }).props.accessibilityState.selected).toBe(true);
  });

  it('adds a custom category and saves with it', async () => {
    const { service, tour } = await openForm();
    await fillBasics('300');
    await fireEvent.press(screen.getByRole('button', { name: '+ Add category' }));
    await fireEvent.changeText(screen.getByLabelText('New category'), 'Souvenirs');
    await fireEvent.press(screen.getByRole('button', { name: 'Add category' }));
    await fireEvent.press(saveButton());
    expect(service.tourSummary(tour.id).expenses.find((e) => e.title === 'Guide fee')!.category).toBe('Souvenirs');
  });

  it('picks the date from the calendar and cannot enter an impossible one', async () => {
    setClock(() => new Date(2026, 0, 20, 12));
    const { service, tour } = await openForm();
    await fillBasics('300');
    await fireEvent.press(screen.getByRole('button', { name: /^Date, / }));
    expect(screen.queryByLabelText('Saturday 31 January 2026')).toBeTruthy();
    expect(screen.queryByLabelText('Sunday 31 February 2026')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Saturday 31 January 2026'));
    expect(saveDisabled()).toBe(false);
    await fireEvent.press(saveButton());
    expect(service.tourSummary(tour.id).expenses.find((e) => e.title === 'Guide fee')!.date).toBe('2026-01-31');
  });

  it('shows a service error inline instead of leaving', async () => {
    const { service } = await openForm();
    await fillBasics('300');
    jest.spyOn(service, 'addExpense').mockImplementation(() => {
      throw new Error('Nope.');
    });
    await fireEvent.press(saveButton());
    expect(screen.getByText('Nope.')).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('pre-fills an expense for editing', async () => {
    await openForm('Lunch');
    expect(screen.getByText('Edit expense')).toBeTruthy();
    expect(screen.getByLabelText('Amount').props.value).toBe('2100');
    expect(screen.getByLabelText('What for').props.value).toBe('Lunch');
    expect(screen.getByRole('button', { name: 'Paid by Sagar Da' }).props.accessibilityState.selected).toBe(true);
    expect(screen.getAllByText('৳420')).toHaveLength(5);
  });

  it('asks before deleting, and Cancel keeps the expense', async () => {
    const { service, tour } = await openForm('Lunch');
    await fireEvent.press(screen.getByRole('button', { name: 'Delete expense' }));
    expect(screen.getByText('Delete this expense?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel delete' }));
    expect(screen.queryByText('Delete this expense?')).toBeNull();
    expect(service.tourSummary(tour.id).expenses.some((e) => e.title === 'Lunch')).toBe(true);
  });

  it('deletes after confirmation and the row is gone from the list', async () => {
    const { service, ui, tour, view } = await openForm('Lunch');
    await fireEvent.press(screen.getByRole('button', { name: 'Delete expense' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Confirm delete' }));
    expect(mockRouter.back).toHaveBeenCalled();
    expect(service.tourSummary(tour.id).expenses.some((e) => e.title === 'Lunch')).toBe(false);
    await view.unmount();
    mockParams = { id: tour.id };
    await render(ui(<Expenses />));
    expect(screen.queryByText('Lunch')).toBeNull();
  });

  it('shows the edited label in the list after an edit', async () => {
    const { ui, tour, view } = await openForm('Lunch');
    await fireEvent.changeText(screen.getByLabelText('What for'), 'Late lunch');
    await fireEvent.press(saveButton());
    expect(mockRouter.back).toHaveBeenCalled();
    await view.unmount();
    mockParams = { id: tour.id };
    await render(ui(<Expenses />));
    expect(screen.getByText('Late lunch')).toBeTruthy();
    expect(screen.getAllByText('edited')).toHaveLength(1);
  });
});

describe('Expense form: confirmations', () => {
  it('says Expense saved with the amount after saving', async () => {
    const { service, ui } = await setup();
    mockParams = { id: seedBandarban(service).id };
    await render(withSnackbar(ui(<ExpenseForm />)));
    await fillBasics('1,100');
    await fireEvent.press(saveButton());
    expect(screen.getByText('Expense saved · ৳1,100')).toBeTruthy();
  });

  it('says Expense deleted after deleting', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    mockParams = { id: tour.id, expenseId: service.tourSummary(tour.id).expenses.find((e) => e.title === 'Lunch')!.id };
    await render(withSnackbar(ui(<ExpenseForm />)));
    await fireEvent.press(screen.getByRole('button', { name: 'Delete expense' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Confirm delete' }));
    expect(screen.getByText('Expense deleted · Lunch')).toBeTruthy();
  });

  it('keeps the 40px amount readable at large text sizes', async () => {
    await openForm();
    expect(screen.getByLabelText('Amount').props.maxFontSizeMultiplier).toBe(1.3);
  });

  it('wraps the confirm-delete row in a polite live region', async () => {
    await openForm('Lunch');
    await fireEvent.press(screen.getByRole('button', { name: 'Delete expense' }));
    expect(screen.getByTestId('confirm-delete').props.accessibilityLiveRegion).toBe('polite');
  });
});

describe('Expense form: leaving with unsaved input', () => {
  it('goes straight back when nothing was typed', async () => {
    await openForm();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Discard changes?')).toBeNull();
  });

  it('asks before throwing away typed input: Keep editing stays, Discard leaves', async () => {
    await openForm();
    await fireEvent.changeText(screen.getByLabelText('Amount'), '300');
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('Discard changes?')).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByText('Discard changes?')).toBeNull();
    expect(screen.getByLabelText('Amount').props.value).toBe('300');
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Discard' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('does not ask after a successful save', async () => {
    await openForm();
    await fillBasics('300');
    await fireEvent.press(saveButton());
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Discard changes?')).toBeNull();
  });

  it('does not ask when an opened expense was not changed', async () => {
    await openForm('Lunch');
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });
});

describe('Expenses list', () => {
  it('shows rows with payer, split count and amount', async () => {
    await openList();
    expect(screen.getByText('Resort')).toBeTruthy();
    // Sagar Da is the treasurer and paid during the tour, so each row says it came from the treasure.
    expect(screen.getAllByText('Sagar Da paid from treasure · shared by 5').length).toBeGreaterThan(0);
    expect(screen.queryByText(/split \d/)).toBeNull();
    expect(screen.getByText('৳7,000')).toBeTruthy();
    expect(screen.queryByText('edited')).toBeNull();
  });

  it('shows only Food expenses when the Food chip is chosen', async () => {
    await openList();
    await fireEvent.press(screen.getByRole('button', { name: 'Show Food' }));
    expect(screen.getByText('Lunch')).toBeTruthy();
    expect(screen.queryByText('Resort')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Show all expenses' }));
    expect(screen.getByText('Resort')).toBeTruthy();
  });

  it('opens already filtered when a category is passed from the Overview', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    mockParams = { id: tour.id, category: 'Food', at: '1' };
    await render(ui(<Expenses />));
    expect(screen.getByText('Lunch')).toBeTruthy();
    expect(screen.queryByText('Resort')).toBeNull();
  });

  it('shows everything again when the Overview passes an empty category', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    mockParams = { id: tour.id, category: 'Food', at: '1' };
    const view = await render(ui(<Expenses />));
    expect(screen.queryByText('Resort')).toBeNull();
    mockParams = { id: tour.id, category: '', at: '2' };
    await view.rerender(ui(<Expenses />));
    expect(screen.getByText('Resort')).toBeTruthy();
  });

  it('shows at most 4 chips then a More chip that reveals the rest', async () => {
    await openList();
    expect(screen.getByRole('button', { name: 'Show all expenses' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Show Stay' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show Activities' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'More categories' }));
    expect(screen.getByRole('button', { name: 'Show Activities' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Show Other' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'More categories' })).toBeNull();
  });

  it('groups by day with Today and Yesterday headers, newest first', async () => {
    setClock(() => new Date(2026, 0, 5, 12));
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    const m = service.tourSummary(tour.id).members;
    const base = { tourId: tour.id, category: 'Food', amount: 10000, payerId: m[0].id, sharedBy: [m[0].id] };
    service.addExpense({ ...base, title: 'Tea today', date: '2026-01-05' });
    service.addExpense({ ...base, title: 'Tea yesterday', date: '2026-01-04' });
    mockParams = { id: tour.id };
    await render(ui(<Expenses />));
    expect(screen.getByText('Today')).toBeTruthy();
    expect(screen.getByText('Yesterday')).toBeTruthy();
    expect(screen.getByText('2 Jan 2026')).toBeTruthy();
    const order = screen.getAllByText(/^(Today|Yesterday|2 Jan 2026)$/).map((n) => n.props.children);
    expect(order).toEqual(['Today', 'Yesterday', '2 Jan 2026']);
  });

  it('opens the form from the + button and from a row', async () => {
    const { tour } = await openList();
    await fireEvent.press(screen.getByRole('button', { name: 'Add menu' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Shared expense' }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/tour/${tour.id}/expense-form`);
    await fireEvent.press(screen.getByText('Resort'));
    expect(mockRouter.push).toHaveBeenLastCalledWith(
      expect.stringMatching(new RegExp(`^/tour/${tour.id}/expense-form\\?expenseId=`)),
    );
  });

  it('shows the tour name above the Expenses title', async () => {
    await openList();
    expect(screen.getByText('Bandarban')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Expenses' })).toBeTruthy();
  });

  it('pads the expense form footer above the gesture bar', async () => {
    const { service, ui } = await setup();
    mockParams = { id: seedBandarban(service).id };
    await render(withInsets(ui(<ExpenseForm />)));
    expect(StyleSheet.flatten(screen.getByTestId('form-footer').props.style).paddingBottom).toBe(testInsets.bottom + space.lg);
    expect(screen.getByRole('header', { name: 'New expense' })).toBeTruthy();
  });

  it('shows the empty state for a tour with no expenses', async () => {
    const { service, ui } = await setup();
    const tour = service.startTour('Empty', 'Nirob', '2026-01-01');
    mockParams = { id: tour.id };
    await render(ui(<Expenses />));
    expect(screen.getByText('No expenses yet')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Add first expense' }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/tour/${tour.id}/expense-form`);
  });
});

describe('Expense form: money-path safety', () => {
  const members = (svc: Svc, tourId: string) => svc.tourSummary(tourId).members;

  it('creates exactly one expense when Save is pressed twice quickly', async () => {
    const { service, tour } = await openForm();
    await fillBasics('300');
    const button = saveButton();
    const press = () => button.props.onClick({ stopPropagation() {}, nativeEvent: {} });
    await act(async () => {
      press();
      press();
    });
    expect(service.tourSummary(tour.id).expenses.filter((e) => e.title === 'Guide fee')).toHaveLength(1);
  });

  it('re-enables Save after a failed save and clears the error on any edit', async () => {
    const { service } = await openForm();
    await fillBasics('300');
    const spy = jest.spyOn(service, 'addExpense').mockImplementationOnce(() => {
      throw new Error('Nope.');
    });
    await fireEvent.press(saveButton());
    expect(screen.getByText('Nope.')).toBeTruthy();
    expect(saveDisabled()).toBe(false);
    await fireEvent.changeText(screen.getByLabelText('What for'), 'Guide fee 2');
    expect(screen.queryByText('Nope.')).toBeNull();
    await fireEvent.press(saveButton());
    expect(spy).toHaveBeenCalledTimes(2);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('keeps a non-canonical near-equal split byte-identical when only the title changes', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    const [nirob, ayon, arif] = members(service, tour.id);
    const stored = { [nirob.id]: 33333, [ayon.id]: 33333, [arif.id]: 33334 };
    const e = service.addExpense({
      tourId: tour.id, title: 'Odd paisa', category: 'Food', amount: 100000, payerId: nirob.id,
      sharedBy: [nirob.id, ayon.id, arif.id], customShares: stored, date: '2026-01-03',
    });
    mockParams = { id: tour.id, expenseId: e.id };
    await render(ui(<ExpenseForm />));
    expect(screen.getByLabelText('Custom amounts').props.value).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('What for'), 'Odd paisa renamed');
    await fireEvent.press(saveButton());
    const saved = service.tourSummary(tour.id).expenses.find((x) => x.id === e.id)!;
    expect(saved.title).toBe('Odd paisa renamed');
    expect(saved.shares).toEqual(stored);
  });

  it('keeps an equal split equal when editing it', async () => {
    const { service, tour, expense } = await openForm('Lunch');
    expect(screen.getByLabelText('Custom amounts').props.value).toBe(false);
    await fireEvent.changeText(screen.getByLabelText('What for'), 'Lunch again');
    await fireEvent.press(saveButton());
    const saved = service.tourSummary(tour.id).expenses.find((x) => x.id === expense!.id)!;
    expect(saved.shares).toEqual(expense!.shares);
  });

  describe('a removed member on an existing expense', () => {
    async function openWithRemoved(editTitle: string) {
      const { service, ui } = await setup();
      const tour = seedBandarban(service);
      const snigdha = service.addMember(tour.id, 'Snigdha', false);
      const e = service.addExpense({
        tourId: tour.id, title: 'Snigdha solo', category: 'Food', amount: 10000, payerId: snigdha.id,
        sharedBy: [snigdha.id], date: '2026-01-03',
      });
      service.removeMember(tour.id, snigdha.id);
      const target = editTitle === 'Snigdha solo' ? e : service.tourSummary(tour.id).expenses.find((x) => x.title === editTitle)!;
      mockParams = { id: tour.id, expenseId: target.id };
      await render(ui(<ExpenseForm />));
      return { service, tour, snigdha };
    }

    it('stays listed as removed, and saving keeps their share', async () => {
      const { service, tour, snigdha } = await openWithRemoved('Snigdha solo');
      expect(screen.getByRole('button', { name: 'Paid by Snigdha (removed)' }).props.accessibilityState.selected).toBe(true);
      expect(screen.getByRole('checkbox', { name: 'Split with Snigdha (removed)' }).props.accessibilityState.checked).toBe(true);
      await fireEvent.changeText(screen.getByLabelText('What for'), 'Snigdha solo renamed');
      await fireEvent.press(saveButton());
      const saved = service.tourSummary(tour.id).expenses.find((x) => x.title === 'Snigdha solo renamed')!;
      expect(saved.payerId).toBe(snigdha.id);
      expect(saved.shares).toEqual({ [snigdha.id]: 10000 });
    });

    it('is not offered on other expenses', async () => {
      await openWithRemoved('Lunch');
      expect(screen.queryByRole('button', { name: /Snigdha/ })).toBeNull();
      expect(screen.queryByRole('checkbox', { name: /Snigdha/ })).toBeNull();
    });
  });
});

describe('note and photos on an expense', () => {
  async function addPhotos(...files: string[]) {
    pickPhotos.mockResolvedValueOnce({ files });
    await fireEvent.press(screen.getByRole('button', { name: 'From gallery' }));
    await act(async () => {});
  }

  it('a new expense saves its note and photos', async () => {
    const { service, tour } = await openForm();
    await fillBasics('500');
    await fireEvent.changeText(screen.getByLabelText('Note'), 'receipt in the bag');
    await addPhotos('a.jpg', 'b.jpg');
    await fireEvent.press(saveButton());
    const saved = service.tourSummary(tour.id).expenses.find((e) => e.title === 'Guide fee')!;
    expect(saved.note).toBe('receipt in the bag');
    expect(service.photos('expense', saved.id).map((p) => p.file)).toEqual(['a.jpg', 'b.jpg']);
  });

  async function openEdit() {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    const e = service.tourSummary(tour.id).expenses.find((x) => x.title === 'Lunch')!;
    service.updateExpense(e.id, {
      tourId: tour.id, title: e.title, category: e.category, amount: e.amount, payerId: e.payerId!, sharedBy: Object.keys(e.shares),
      customShares: e.shares, date: e.date, note: 'set menu',
    });
    service.setPhotos(tour.id, 'expense', e.id, ['x.jpg', 'y.jpg']);
    mockParams = { id: tour.id, expenseId: e.id };
    await render(ui(<ExpenseForm />));
    await act(async () => {});
    return { service, tour, e };
  }

  it('editing shows the saved note and photos, and removing one saves the rest', async () => {
    const { service, e } = await openEdit();
    expect(screen.getByLabelText('Note').props.value).toBe('set menu');
    expect(screen.getByText('2 of 10')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Remove photo 1' }));
    await fireEvent.press(saveButton());
    expect(service.photos('expense', e.id).map((p) => p.file)).toEqual(['y.jpg']);
    expect(service.tourSummary(e.tourId).expenses.find((x) => x.id === e.id)?.note).toBe('set menu');
  });

  it('changing only the note makes Back ask before throwing it away', async () => {
    const { expense } = await openForm('Lunch');
    expect(expense).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Note'), 'a note typed and not saved');
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(screen.getByText('Discard changes?')).toBeTruthy();
  });

  it('a pick that fails still lets the expense save', async () => {
    const { service, tour } = await openForm();
    await fillBasics('500');
    pickPhotos.mockResolvedValueOnce({ files: [], error: 'The photos could not be saved on this phone.' });
    await fireEvent.press(screen.getByRole('button', { name: 'From gallery' }));
    await act(async () => {});
    expect(screen.getByText('The photos could not be saved on this phone.')).toBeTruthy();
    await fireEvent.press(saveButton());
    expect(titles(service, tour.id)).toContain('Guide fee');
  });
});

describe('expense list shows that an entry has a note or photos', () => {
  it('shows the note and the photo count on the row, and nothing on a plain row', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    const [first, second] = service.tourSummary(tour.id).expenses;
    const redo = (e: typeof first, note: string) => service.updateExpense(e.id, {
      tourId: tour.id, title: e.title, category: e.category, amount: e.amount, payerId: e.payerId!, sharedBy: Object.keys(e.shares), customShares: e.shares, date: e.date, note,
    });
    redo(first, 'receipt in the bag');
    service.setPhotos(tour.id, 'expense', first.id, ['a.jpg', 'b.jpg']);
    service.setPhotos(tour.id, 'expense', second.id, ['c.jpg']);
    mockParams = { id: tour.id };
    await render(ui(<Expenses />));
    expect(screen.getByText('receipt in the bag · 2 photos')).toBeTruthy();
    expect(screen.getByText('1 photo')).toBeTruthy();
  });
});
