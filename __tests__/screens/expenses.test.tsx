import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import { ServiceProvider } from '../../src/providers/providers';
import { createTourService } from '../../src/services/tourService';
import { bandarbanExpenses, bandarbanMembers, bandarbanTransfers, ids } from '../fixtures/bandarban';
import { createTestDb } from '../helpers/testDb';
import { setClock } from '../../src/features/expenses/dates';
import ExpenseForm from '../../app/tour/[id]/expense-form';
import Expenses from '../../app/tour/[id]/(tabs)/expenses';

let mockParams: { id: string; expenseId?: string } = { id: '' };
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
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

  it('disables Save and shows what is left when custom shares are 100 short', async () => {
    await openForm();
    await fillBasics('1100');
    await fireEvent(screen.getByLabelText('Custom amounts'), 'valueChange', true);
    expect(saveDisabled()).toBe(false);
    await fireEvent.changeText(screen.getByLabelText('Amount for Ayon'), '120');
    expect(screen.getByText('৳100 left to assign')).toBeTruthy();
    expect(saveDisabled()).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('Amount for Ayon'), '220');
    expect(saveDisabled()).toBe(false);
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
    ['amount 0', async () => fireEvent.changeText(screen.getByLabelText('Amount'), '0')],
    ['blank title', async () => fireEvent.changeText(screen.getByLabelText('What for'), '  ')],
    ['no payer', async () => fireEvent.press(screen.getByRole('button', { name: 'Paid by Sagar Da' }))],
  ])('disables Save for %s', async (_name, breakIt) => {
    await openForm();
    await fillBasics('500');
    expect(saveDisabled()).toBe(false);
    await breakIt();
    expect(saveDisabled()).toBe(true);
  });

  it('shows an inline message for an amount of 0', async () => {
    await openForm();
    await fireEvent.changeText(screen.getByLabelText('Amount'), '0');
    expect(screen.getByText('Enter an amount greater than zero.')).toBeTruthy();
  });

  it('keeps Save disabled until a payer is chosen', async () => {
    await openForm();
    await fireEvent.changeText(screen.getByLabelText('Amount'), '500');
    await fireEvent.changeText(screen.getByLabelText('What for'), 'Tea');
    expect(saveDisabled()).toBe(true);
  });

  it('needs at least one person to share', async () => {
    await openForm();
    await fillBasics('500');
    for (const name of ['Nirob', 'Ayon', 'Arif', 'Sagar Da', 'Dip']) {
      await fireEvent.press(screen.getByRole('checkbox', { name: `Split with ${name}` }));
    }
    expect(saveDisabled()).toBe(true);
    expect(screen.getByText('Choose at least one person to share the expense.')).toBeTruthy();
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

describe('Expenses list', () => {
  it('shows rows with payer, split count and amount', async () => {
    await openList();
    expect(screen.getByText('Resort')).toBeTruthy();
    expect(screen.getAllByText('Sagar Da paid · split 5').length).toBeGreaterThan(0);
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

  it('opens the form from the + Expense button and from a row', async () => {
    const { tour } = await openList();
    await fireEvent.press(screen.getByRole('button', { name: 'Add expense' }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/tour/${tour.id}/expense-form`);
    await fireEvent.press(screen.getByText('Resort'));
    expect(mockRouter.push).toHaveBeenLastCalledWith(
      expect.stringMatching(new RegExp(`^/tour/${tour.id}/expense-form\\?expenseId=`)),
    );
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
