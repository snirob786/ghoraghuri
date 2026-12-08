import { fireEvent, render, screen } from '@testing-library/react-native';
import EditTour from '../../src/screens/EditTour';
import Overview from '../../src/screens/Overview';
import Packing from '../../src/screens/Packing';
import { setupApp, type TestApp } from '../helpers/appDb';
import { withSnackbar } from '../helpers/snackbar';

let mockParams: { id: string } = { id: '' };
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('../../src/navigation/router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
  usePreventRemove: () => {},
}));

async function open(seed: (app: TestApp, tourId: string) => void = () => {}, Screen = Packing) {
  const app = await setupApp();
  const tour = app.service.startTour('Sajek', 'Nirob', '2026-01-01');
  seed(app, tour.id);
  mockParams = { id: tour.id };
  await render(withSnackbar(app.ui(<Screen />)));
  const names = () => app.service.packingList(tour.id).map((i) => `${i.name}:${i.packed ? 'y' : 'n'}`);
  return { app, tour, names };
}
const add = async (name: string) => {
  await fireEvent.changeText(screen.getByLabelText('New item'), name);
  await fireEvent.press(screen.getByRole('button', { name: 'Add item' }));
};

describe('Packing screen', () => {
  it('adds an item and clears the box', async () => {
    const { names } = await open();
    await add('Charger');
    expect(names()).toEqual(['Charger:n']);
    expect(screen.getByLabelText('New item').props.value).toBe('');
    expect(screen.getByText('0 of 1 packed')).toBeTruthy();
  });

  it('says why a repeated item was not added and keeps the text', async () => {
    await open((app, id) => app.service.addPackingItem(id, 'Charger'));
    await add('charger');
    expect(screen.getByText('charger is already on the list.')).toBeTruthy();
    expect(screen.getByLabelText('New item').props.value).toBe('charger');
  });

  it('ticks an item with a tap on its row', async () => {
    const { names } = await open((app, id) => app.service.addPackingItem(id, 'Charger'));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Charger' }));
    expect(names()).toEqual(['Charger:y']);
    expect(screen.getByRole('checkbox', { name: 'Charger' }).props.accessibilityState.checked).toBe(true);
    expect(screen.getByText('1 of 1 packed')).toBeTruthy();
  });

  it('removes an item and Undo brings it back', async () => {
    const { names } = await open((app, id) => app.service.addPackingItem(id, 'Charger'));
    await fireEvent.press(screen.getByRole('button', { name: 'Remove Charger' }));
    expect(names()).toEqual([]);
    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));
    expect(names()).toEqual(['Charger:n']);
  });

  it('says why Undo did nothing when the name was added again', async () => {
    await open((app, id) => app.service.addPackingItem(id, 'Towel'));
    await fireEvent.press(screen.getByRole('button', { name: 'Remove Towel' }));
    await fireEvent.changeText(screen.getByLabelText('New item'), 'towel');
    await fireEvent.press(screen.getByRole('button', { name: 'Add item' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByText('Towel is already on the list.')).toBeTruthy();
  });

  it('closes the copy choices without copying', async () => {
    const { names } = await open((app) => {
      app.service.addPackingItem(app.service.startTour('Sylhet', 'Nirob', '2025-01-01').id, 'Torch');
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Copy from another tour' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('Sylhet')).toBeNull();
    expect(names()).toEqual([]);
  });

  it('keeps suggesting what is not on the list yet, whatever its capitals', async () => {
    await open((app, id) => app.service.addPackingItem(id, 'nid CARD'));
    expect(screen.queryByRole('button', { name: 'Add NID card' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add Towel' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Add Towel' }));
    expect(screen.queryByRole('button', { name: 'Add Towel' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Remove Towel' }));
    expect(screen.getByRole('button', { name: 'Add Towel' })).toBeTruthy();
  });

  it('drops the suggestion area once every suggestion is on the list', async () => {
    await open((app, id) => ['NID card', 'Phone charger', 'Power bank', 'Medicine', 'Toothbrush', 'Towel'].forEach((n) => app.service.addPackingItem(id, n)));
    expect(screen.queryByText(/tap to add/i)).toBeNull();
  });

  it('offers starter items on an empty list', async () => {
    const { names } = await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Add NID card' }));
    expect(names()).toEqual(['NID card:n']);
  });

  it('copies the list of another tour', async () => {
    const { names } = await open((app) => {
      const old = app.service.startTour('Sylhet', 'Nirob', '2025-01-01');
      app.service.addPackingItem(old.id, 'Torch');
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Copy from another tour' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Copy from Sylhet, 1 item' }));
    expect(names()).toEqual(['Torch:n']);
  });

  it('keeps the screen and says so when a save fails', async () => {
    const { app, names } = await open((a, id) => a.service.addPackingItem(id, 'Charger'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(app.service, 'setPacked').mockImplementation(() => {
      throw new Error('disk full');
    });
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Charger' }));
    expect(screen.getByText('Could not save that. Nothing was changed. Please try again.')).toBeTruthy();
    expect(names()).toEqual(['Charger:n']);
  });
});

describe('Overview packing row', () => {
  it('shows how much is packed and opens the list, on a new tour too', async () => {
    const { tour } = await open((app, id) => {
      app.service.setPacked(app.service.addPackingItem(id, 'Charger').id, true);
      app.service.addPackingItem(id, 'Torch');
    }, Overview);
    expect(screen.getByText('1 of 2 packed')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Packing list, 1 of 2 packed' }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/tour/${tour.id}/packing`);
  });
});

it('says the packing list goes too when the tour is deleted', async () => {
  await open((app, id) => app.service.addPackingItem(id, 'Charger'), EditTour);
  await fireEvent.press(screen.getByRole('button', { name: 'Delete tour' }));
  expect(screen.getByText(/1 packing item and the activity log/)).toBeTruthy();
});
