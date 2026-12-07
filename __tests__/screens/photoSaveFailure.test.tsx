import { act, fireEvent, render, screen } from '@testing-library/react-native';
import ExpenseForm from '../../src/screens/ExpenseForm';
import MoneyIn from '../../src/screens/MoneyIn';
import { withInsets } from '../helpers/safeArea';
import { withSnackbar } from '../helpers/snackbar';
import { setupApp } from '../helpers/appDb';

let mockParams: { id: string } = { id: '' };
const mockFocus: (() => void)[] = [];
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('../../src/navigation/router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => { require('react').useEffect(() => { mockFocus.push(cb); return cb(); }, []); },
  usePreventRemove: () => () => {},
}));
jest.mock('../../src/platform/photos', () => ({
  pickPhotos: jest.fn(),
  photoUri: (f: string) => `file:///docs/photos/${f}`,
  photoExists: jest.fn(() => Promise.resolve(true)),
}));
const pickPhotos = jest.requireMock('../../src/platform/photos').pickPhotos as jest.Mock;

beforeEach(() => { jest.clearAllMocks(); mockFocus.length = 0; });

async function trip() {
  const app = await setupApp();
  const tour = app.service.startTour('Sajek', 'Nirob', '2026-01-01');
  const nirob = app.service.tourSummary(tour.id).members[0].id;
  app.service.setPotHolder(tour.id, nirob, true);
  const ayon = app.service.addMember(tour.id, 'Ayon', false).id;
  mockParams = { id: tour.id };
  jest.spyOn(app.repo, 'addAttachment').mockImplementation(() => { throw new Error('disk full'); });
  return { ...app, tour, nirob, ayon };
}

async function pickOne() {
  pickPhotos.mockResolvedValueOnce({ files: ['a.jpg'] });
  await fireEvent.press(screen.getByRole('button', { name: 'From gallery' }));
  await act(async () => {});
}

it('an expense is saved once and the screen closes when its photos cannot be stored', async () => {
  const { service, ui, tour } = await trip();
  await render(withInsets(withSnackbar(ui(<ExpenseForm />))));
  await fireEvent.changeText(screen.getByLabelText('Amount'), '500');
  await fireEvent.changeText(screen.getByLabelText('What for'), 'Boat');
  await pickOne();
  await fireEvent.press(screen.getByRole('button', { name: 'Save expense' }));
  expect(service.tourSummary(tour.id).expenses.filter((e) => e.title === 'Boat')).toHaveLength(1);
  expect(mockRouter.back).toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('money in is recorded once and the screen closes when its photos cannot be stored', async () => {
  const { service, ui, tour } = await trip();
  await render(withInsets(withSnackbar(ui(<MoneyIn />))));
  await fireEvent.changeText(screen.getByLabelText('Amount'), '2000');
  await fireEvent.press(screen.getByRole('button', { name: 'Given by Ayon' }));
  await pickOne();
  await fireEvent.press(screen.getByRole('button', { name: 'Save to budget' }));
  expect(service.tourSummary(tour.id).transfers.filter((t) => t.kind === 'contribution')).toHaveLength(1);
  expect(mockRouter.back).toHaveBeenCalled();
});

it('trySetPhotos says false and keeps what was stored before', async () => {
  const { service, tour, ayon } = await trip();
  expect(service.trySetPhotos(tour.id, 'member', ayon, ['a.jpg'])).toBe(false);
  expect(service.photos('member', ayon)).toEqual([]);
});

it('Money in shows the new note and photo count after Details is saved', async () => {
  const { service, repo, ui, tour, nirob, ayon } = await trip();
  (repo.addAttachment as jest.Mock).mockRestore();
  const c = service.recordContribution(tour.id, ayon, nirob, 5000, '2026-01-01');
  await render(withInsets(withSnackbar(ui(<MoneyIn />))));
  expect(screen.queryByText(/2 photos/)).toBeNull();
  service.setTransferNote(c.id, 'first instalment');
  service.setPhotos(tour.id, 'transfer', c.id, ['a.jpg', 'b.jpg']);
  await act(async () => { mockFocus.forEach((cb) => cb()); });
  expect(screen.getByText(/first instalment/)).toBeTruthy();
  expect(screen.getByText('2 photos')).toBeTruthy();
});
