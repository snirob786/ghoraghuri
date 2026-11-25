import { fireEvent, render, screen } from '@testing-library/react-native';
import { setClock } from '../../src/features/expenses/dates';
import ExpenseForm from '../../src/screens/ExpenseForm';
import { setupApp } from '../helpers/appDb';
import { withInsets } from '../helpers/safeArea';
import { withSnackbar } from '../helpers/snackbar';

let mockParams: { id: string; expenseId?: string } = { id: '' };
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('../../src/navigation/router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
  usePreventRemove: () => () => {},
}));

async function openForm(withExisting = false) {
  const app = await setupApp();
  const tour = app.service.startTour('Cox', 'Nirob', '2026-01-01');
  const owner = app.service.tourSummary(tour.id).members[0].id;
  const treasurer = app.service.addMember(tour.id, 'Sagar Da', true).id;
  app.service.addMember(tour.id, 'Ayon', false);
  let expenseId: string | undefined;
  if (withExisting) {
    expenseId = app.service.addExpense({
      tourId: tour.id, title: 'Hotel', category: 'Stay', amount: 400000, sharedBy: [owner, treasurer], date: '2026-01-02',
      payments: [{ payerId: treasurer, amount: 100000, date: '2026-01-02', kind: 'advance' }],
    }).id;
  }
  mockParams = { id: tour.id, expenseId };
  await render(withInsets(withSnackbar(app.ui(<ExpenseForm />))));
  return { ...app, tour, treasurer };
}

afterEach(() => setClock());
beforeEach(() => {
  mockRouter.back.mockClear();
});

const save = () => fireEvent.press(screen.getByRole('button', { name: 'Save expense' }));

describe('Paid in parts on the expense form', () => {
  it('saves an advance, shows what is still due, and keeps the whole cost shared', async () => {
    const { service, tour, treasurer } = await openForm();
    await fireEvent.changeText(screen.getByLabelText('Amount'), '4000');
    await fireEvent.changeText(screen.getByLabelText('What for'), 'Hotel');
    await fireEvent(screen.getByLabelText('Paid in parts'), 'valueChange', true);
    await fireEvent.press(screen.getByRole('button', { name: 'Add a payment' }));
    // The first payment starts with the only treasurer, for what is due.
    expect(screen.getByLabelText('Payment 1 amount').props.value).toBe('4000');
    await fireEvent.changeText(screen.getByLabelText('Payment 1 amount'), '1000');
    expect(screen.getByText('Still due to the seller: ৳3,000')).toBeTruthy();
    await save();
    const [saved] = service.tourSummary(tour.id).expenses;
    expect(saved.payments).toEqual([{ payerId: treasurer, amount: 100000, date: expect.any(String), kind: 'advance' }]);
    expect(service.tourSummary(tour.id).due).toBe(300000);
    expect(Object.values(saved.shares).reduce((a, b) => a + b, 0)).toBe(400000);
  });

  it('will not save payments above the cost, and says by how much', async () => {
    const { service, tour } = await openForm();
    await fireEvent.changeText(screen.getByLabelText('Amount'), '4000');
    await fireEvent.changeText(screen.getByLabelText('What for'), 'Hotel');
    await fireEvent(screen.getByLabelText('Paid in parts'), 'valueChange', true);
    await fireEvent.press(screen.getByRole('button', { name: 'Add a payment' }));
    await fireEvent.changeText(screen.getByLabelText('Payment 1 amount'), '4500');
    expect(screen.getByText('৳500 more than the cost')).toBeTruthy();
    await save();
    expect(screen.getByText('The payments are ৳500 more than the cost.')).toBeTruthy();
    expect(service.tourSummary(tour.id).expenses).toHaveLength(0);
  });

  it('can be saved as booked with nothing paid yet', async () => {
    const { service, tour } = await openForm();
    await fireEvent.changeText(screen.getByLabelText('Amount'), '4000');
    await fireEvent.changeText(screen.getByLabelText('What for'), 'Hotel');
    await fireEvent(screen.getByLabelText('Paid in parts'), 'valueChange', true);
    expect(screen.getByText('Still due to the seller: ৳4,000')).toBeTruthy();
    await save();
    expect(service.tourSummary(tour.id).expenses[0].payments).toEqual([]);
    expect(service.tourSummary(tour.id).due).toBe(400000);
  });

  it('opens a part-paid expense with the switch on and its payments filled in', async () => {
    await openForm(true);
    expect(screen.getByLabelText('Paid in parts').props.value).toBe(true);
    expect(screen.getByLabelText('Payment 1 amount').props.value).toBe('1000');
    expect(screen.getByText('Still due to the seller: ৳3,000')).toBeTruthy();
  });
});
