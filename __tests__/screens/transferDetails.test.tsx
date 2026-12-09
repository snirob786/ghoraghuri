import { act, fireEvent, render, screen } from '@testing-library/react-native';
import MoneyIn from '../../src/screens/MoneyIn';
import Settle from '../../src/screens/Settle';
import TransferDetails from '../../src/screens/TransferDetails';
import { withInsets } from '../helpers/safeArea';
import { withSnackbar } from '../helpers/snackbar';
import { setupApp } from '../helpers/appDb';

let mockParams: { id: string; transferId?: string } = { id: '' };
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

beforeEach(() => jest.clearAllMocks());

async function trip() {
  const app = await setupApp();
  const { service } = app;
  const tour = service.startTour('Sajek', 'Nirob', '2026-01-01');
  const nirob = service.tourSummary(tour.id).members[0].id;
  const ayon = service.addMember(tour.id, 'Ayon', false).id;
  service.setPotHolder(tour.id, nirob, true);
  mockParams = { id: tour.id };
  return { ...app, tour, nirob, ayon };
}

describe('payment details', () => {
  it('shows who paid whom, edits the note and photos, and keeps the amount and people', async () => {
    const { service, ui, tour, nirob, ayon } = await trip();
    service.addExpense({ tourId: tour.id, title: 'Jeep', category: 'Transport', amount: 1000, payerId: nirob, sharedBy: [nirob, ayon], date: '2026-01-02' });
    const t = service.recordPayment(tour.id, ayon, nirob, 500, '2026-01-03');
    mockParams = { id: tour.id, transferId: t.id };
    await render(withInsets(withSnackbar(ui(<TransferDetails />))));
    expect(screen.getByText(/Ayon paid Nirob/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Note'), 'bKash 01711');
    pickPhotos.mockResolvedValueOnce({ files: ['proof.jpg'] });
    await fireEvent.press(screen.getByRole('button', { name: 'From gallery' }));
    await act(async () => {});
    await fireEvent.press(screen.getByRole('button', { name: 'Save details' }));
    const saved = service.tourSummary(tour.id).transfers.find((x) => x.id === t.id)!;
    expect(saved).toMatchObject({ note: 'bKash 01711', amount: 500, fromId: ayon, toId: nirob });
    expect(service.photos('transfer', t.id).map((p) => p.file)).toEqual(['proof.jpg']);
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('Settle opens the details from a paid row', async () => {
    const { service, ui, tour, nirob, ayon } = await trip();
    service.addExpense({ tourId: tour.id, title: 'Jeep', category: 'Transport', amount: 1000, payerId: nirob, sharedBy: [nirob, ayon], date: '2026-01-02' });
    const t = service.recordPayment(tour.id, ayon, nirob, 500, '2026-01-03');
    await render(withInsets(withSnackbar(ui(<Settle />))));
    await fireEvent.press(screen.getByRole('button', { name: /^Details, Ayon paid Nirob/ }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/tour/${tour.id}/transfer?transferId=${t.id}`);
  });
});

describe('money in', () => {
  it('saves a note and photos with the contribution', async () => {
    const { service, ui, tour, nirob, ayon } = await trip();
    await render(withInsets(withSnackbar(ui(<MoneyIn />))));
    await fireEvent.changeText(screen.getByLabelText('Amount'), '2000');
    await fireEvent.press(screen.getByRole('button', { name: 'Given by Ayon' }));
    await fireEvent.changeText(screen.getByLabelText('Note'), 'First instalment');
    pickPhotos.mockResolvedValueOnce({ files: ['slip.jpg'] });
    await fireEvent.press(screen.getByRole('button', { name: 'From gallery' }));
    await act(async () => {});
    await fireEvent.press(screen.getByRole('button', { name: 'Save to budget' }));
    const t = service.tourSummary(tour.id).transfers.find((x) => x.kind === 'contribution')!;
    expect(t).toMatchObject({ note: 'First instalment', fromId: ayon, toId: nirob });
    expect(service.photos('transfer', t.id).map((p) => p.file)).toEqual(['slip.jpg']);
  });
});

describe('advance details', () => {
  async function advance() {
    const app = await trip();
    const t = app.service.recordContribution(app.tour.id, app.ayon, app.nirob, 300000, '2026-01-02');
    mockParams = { id: app.tour.id, transferId: t.id };
    await render(withInsets(withSnackbar(app.ui(<TransferDetails />))));
    return { ...app, t };
  }

  it('lets the amount and date of an advance be changed along with the note', async () => {
    const { service, tour, t } = await advance();
    expect(screen.getByLabelText('Amount').props.value).toBe('3000');
    await fireEvent.changeText(screen.getByLabelText('Amount'), '2500');
    await fireEvent.changeText(screen.getByLabelText('Note'), 'second try');
    await fireEvent.press(screen.getByRole('button', { name: 'Save details' }));
    const saved = service.tourSummary(tour.id).transfers.find((x) => x.id === t.id)!;
    expect(saved).toMatchObject({ amount: 250000, note: 'second try' });
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('says what is wrong with the amount and saves nothing', async () => {
    const { service, tour, t } = await advance();
    await fireEvent.changeText(screen.getByLabelText('Amount'), '0');
    await fireEvent.press(screen.getByRole('button', { name: 'Save details' }));
    expect(screen.getByText('Enter an amount greater than zero.')).toBeTruthy();
    expect(service.tourSummary(tour.id).transfers.find((x) => x.id === t.id)!.amount).toBe(300000);
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('does not offer an amount on a payment between people', async () => {
    const { service, ui, tour, nirob, ayon } = await trip();
    service.addExpense({ tourId: tour.id, title: 'Jeep', category: 'Transport', amount: 1000, payerId: nirob, sharedBy: [nirob, ayon], date: '2026-01-02' });
    const p = service.recordPayment(tour.id, ayon, nirob, 500, '2026-01-03');
    mockParams = { id: tour.id, transferId: p.id };
    await render(withInsets(withSnackbar(ui(<TransferDetails />))));
    expect(screen.queryByLabelText('Amount')).toBeNull();
  });
});
