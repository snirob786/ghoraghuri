import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import { ServiceProvider } from '../../src/providers/providers';
import { SnackbarProvider } from '../../src/providers/snackbar';
import { createTourService } from '../../src/services/tourService';
import Expenses from '../../src/screens/Expenses';
import ExpenseForm from '../../src/screens/ExpenseForm';
import Overview from '../../src/screens/Overview';
import People from '../../src/screens/People';
import { createTestDb } from '../helpers/testDb';

let mockParams: { id: string; expenseId?: string } = { id: '' };
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('../../src/navigation/router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
  usePreventRemove: () => () => {},
}));

async function setup() {
  const db = await createTestDb();
  migrate(db);
  let n = 0;
  const repo = createRepo(db, () => `id-${++n}`, () => '2026-02-01T00:00:00.000Z');
  const service = createTourService(repo);
  const tour = service.startTour('Cox', 'Nirob', '2026-01-01', undefined, true);
  const nirob = service.tourSummary(tour.id).members[0].id;
  const ayon = service.addMember(tour.id, 'Ayon', false).id;
  mockParams = { id: tour.id };
  const ui = (el: ReactElement) => (
    <ServiceProvider value={{ db, service }}>
      <SnackbarProvider>{el}</SnackbarProvider>
    </ServiceProvider>
  );
  return { service, ui, tour, nirob, ayon };
}

describe('People: edit', () => {
  it('renames a person and sets their personal money, shown as a line under them', async () => {
    const { service, ui, tour, ayon } = await setup();
    await render(ui(<People />));
    await fireEvent.press(screen.getByRole('button', { name: 'Edit Ayon' }));
    await fireEvent.changeText(screen.getByLabelText('Name of Ayon'), 'Ayon Khan');
    await fireEvent.changeText(screen.getByLabelText('Personal money of Ayon'), '2,000');
    await fireEvent.press(screen.getByRole('button', { name: 'Save Ayon' }));
    expect(screen.getByText('Ayon Khan')).toBeTruthy();
    expect(screen.getByText('Personal money: ৳2,000 left of ৳2,000')).toBeTruthy();
    const m = service.tourSummary(tour.id).members.find((x) => x.id === ayon)!;
    expect([m.name, m.personalFund]).toEqual(['Ayon Khan', 200000]);
  });

  it('shows an error for a duplicate name or an unreadable amount, and Cancel changes nothing', async () => {
    const { service, ui, tour, ayon } = await setup();
    await render(ui(<People />));
    await fireEvent.press(screen.getByRole('button', { name: 'Edit Ayon' }));
    await fireEvent.changeText(screen.getByLabelText('Name of Ayon'), 'nirob');
    await fireEvent.press(screen.getByRole('button', { name: 'Save Ayon' }));
    expect(screen.getByText('nirob is already on this tour.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Name of Ayon'), 'Ayon');
    await fireEvent.changeText(screen.getByLabelText('Personal money of Ayon'), 'lots');
    await fireEvent.press(screen.getByRole('button', { name: 'Save Ayon' }));
    expect(screen.getByText('Enter personal money as an amount, like 2000 or 99.50.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel editing Ayon' }));
    expect(screen.queryByLabelText('Name of Ayon')).toBeNull();
    expect(service.tourSummary(tour.id).members.find((x) => x.id === ayon)!.name).toBe('Ayon');
  });

  it('calls the role treasurer, not pot', async () => {
    const { ui } = await setup();
    await render(ui(<People />));
    expect(screen.getByText('This person is the treasurer')).toBeTruthy();
    expect(screen.getByText('Treasurer')).toBeTruthy(); // Nirob's tag
    expect(screen.queryByText(/pot/i)).toBeNull();
  });
});

describe('Expense form: personal expense', () => {
  it('hides the split, asks whose money, and saves it against that person only', async () => {
    const { service, ui, tour, ayon } = await setup();
    service.setPersonalFund(tour.id, ayon, 200000);
    await render(ui(<ExpenseForm />));
    expect(screen.getByText('Who paid?')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Split with Ayon' })).toBeTruthy();
    await fireEvent(screen.getByLabelText('Personal expense'), 'valueChange', true);
    expect(screen.getByText('Whose personal money?')).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'Split with Ayon' })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Amount'), '450');
    await fireEvent.changeText(screen.getByLabelText('What for'), 'Gift');
    await fireEvent.press(screen.getByRole('button', { name: 'Paid by Ayon' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save expense' }));
    const s = service.tourSummary(tour.id);
    expect(s.expenses).toHaveLength(0);
    expect(s.personalExpenses.map((e) => [e.title, e.personalOf])).toEqual([['Gift', ayon]]);
    expect(s.personal[ayon].left).toBe(155000);
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('an existing personal expense opens with the switch on', async () => {
    const { service, ui, tour, ayon } = await setup();
    const e = service.addExpense({ tourId: tour.id, title: 'Gift', category: 'Other', amount: 45000, payerId: ayon, sharedBy: [], personal: true, date: '2026-01-02' });
    mockParams = { id: tour.id, expenseId: e.id };
    await render(ui(<ExpenseForm />));
    expect(screen.getByLabelText('Personal expense').props.value).toBe(true);
    expect(screen.getByText('Whose personal money?')).toBeTruthy();
  });
});

describe('Overview and list', () => {
  it('shows balance, paid and total cost, keeps the budget in the tour money card; the list tags personal expenses', async () => {
    const { service, ui, tour, nirob, ayon } = await setup();
    service.recordContribution(tour.id, nirob, nirob, 500000, '2026-01-02');
    service.addExpense({ tourId: tour.id, title: 'Boat', category: 'Activities', amount: 120000, payerId: nirob, sharedBy: [nirob, ayon], date: '2026-01-02' });
    service.setPersonalFund(tour.id, ayon, 200000);
    service.addExpense({ tourId: tour.id, title: 'Gift', category: 'Other', amount: 45000, payerId: ayon, sharedBy: [], personal: true, date: '2026-01-03' });

    const view = await render(ui(<Overview />));
    expect(screen.getByLabelText('Tour cost')).toBeTruthy();
    expect(screen.getByLabelText('Total cost ৳1,200')).toBeTruthy();
    expect(screen.getByLabelText('Paid ৳1,200')).toBeTruthy();
    expect(screen.getByLabelText('Balance ৳0')).toBeTruthy();
    expect(screen.getByText(/৳5,000 in/)).toBeTruthy();
    // Put-in and personal money are details: they live on the person page, not the Overview.
    expect(screen.queryByText('You put in')).toBeNull();
    expect(screen.queryByText(/Personal money/)).toBeNull();
    expect(screen.getByText('Total ৳1,200 · ৳600 each')).toBeTruthy();
    view.unmount();

    await render(ui(<Expenses />));
    expect(screen.getByText('Gift')).toBeTruthy();
    expect(screen.getByText('Personal · Ayon')).toBeTruthy();
  });
});

describe('Individual tour-budget figure vs personal money', () => {
  it('keeps what each person put into the tour budget apart from their personal money', async () => {
    const { service, ui, tour, nirob, ayon } = await setup();
    service.recordContribution(tour.id, ayon, nirob, 200000, '2026-01-02');
    service.recordContribution(tour.id, ayon, nirob, 50000, '2026-01-03');
    service.recordContribution(tour.id, nirob, nirob, 100000, '2026-01-03');
    service.setPersonalFund(tour.id, ayon, 70000);
    const s = service.tourSummary(tour.id);
    expect(s.contributed).toEqual({ [ayon]: 250000, [nirob]: 100000 });
    expect(s.budget.total).toBe(350000);
    expect(s.personal[ayon].fund).toBe(70000); // untouched by budget contributions

    await render(ui(<People />));
    expect(screen.getByText('Put into tour budget: ৳2,500')).toBeTruthy();
    expect(screen.getByText('Put into tour budget: ৳1,000')).toBeTruthy();
    expect(screen.getByText('Personal money: ৳700 left of ৳700')).toBeTruthy();
  });
});

describe('Overview puts the summary before the details', () => {
  it('reads the owner position first, then balance, paid and total cost, before the expense summary and balances', async () => {
    const { service, ui, tour, nirob, ayon } = await setup();
    service.recordContribution(tour.id, ayon, nirob, 100000, '2026-01-02');
    service.addExpense({ tourId: tour.id, title: 'Jeep', category: 'Transport', amount: 150000, payerId: nirob, sharedBy: [nirob, ayon], date: '2026-01-02' });
    await render(ui(<Overview />));
    const order = screen.getAllByText(/./).map((n) => [n.props.children].flat().join(''));
    const at = ['Balance', 'Paid', 'Total cost', 'Expense summary', 'Balances'].map((s) => order.indexOf(s));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    const you = order.findIndex((s) => s.startsWith('You '));
    expect(you).toBeGreaterThanOrEqual(0);
    expect(you).toBeLessThan(at[0]);
  });

  it('shows the summary even before anything is recorded', async () => {
    const { ui } = await setup();
    await render(ui(<Overview />));
    expect(screen.getByLabelText('Tour cost')).toBeTruthy();
    expect(screen.getByLabelText('Total cost ৳0')).toBeTruthy();
  });
});

it("People shows a person's money before the buttons that act on them", async () => {
  const { service, ui, tour, nirob } = await setup();
  service.recordContribution(tour.id, nirob, nirob, 100000, '2026-01-02');
  await render(ui(<People />));
  const order = screen.getAllByText(/^(Put into tour budget|Edit$)/).map((n) => String(n.props.children));
  expect(order[0]).toMatch(/^Put into tour budget/);
});
