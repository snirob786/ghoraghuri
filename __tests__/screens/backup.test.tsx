import { fireEvent, render, screen } from '@testing-library/react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { Share } from 'react-native';
import { exportAll } from '../../src/backup/backup';
import { seedBandarban, setupApp } from '../helpers/appDb';
import Backup from '../../src/screens/Backup';
import Overview from '../../src/screens/Overview';
import Tours from '../../src/screens/Tours';

let mockParams: { id: string } = { id: '' };
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('../../src/navigation/router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
}));
jest.mock('@react-native-clipboard/clipboard', () => {
  let held = '';
  return {
    __esModule: true,
    default: { setString: jest.fn((s: string) => void (held = s)), getString: jest.fn(() => Promise.resolve(held)) },
  };
});

beforeEach(() => jest.clearAllMocks());

const restoreButton = () => screen.getByRole('button', { name: 'Restore' });
const pasteBox = () => screen.getByLabelText('Backup text');

async function sourceJson() {
  const source = await setupApp();
  seedBandarban(source.service);
  return exportAll(source.db);
}

describe('Backup screen', () => {
  it('explains that trips live only on this phone', async () => {
    const { ui } = await setupApp();
    await render(ui(<Backup />));
    expect(screen.getByText(/stored only on this phone/)).toBeTruthy();
  });

  it('says notes are in the backup and photos are not', async () => {
    const { ui } = await setupApp();
    await render(ui(<Backup />));
    expect(screen.getByText('Notes and packing lists are saved in the backup. Photos are not: they stay on this phone only.')).toBeTruthy();
  });

  it('has a Backup header and a Back arrow', async () => {
    const { ui } = await setupApp();
    await render(ui(<Backup />));
    expect(screen.getByRole('header', { name: 'Backup' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Restore from backup' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('copies the exported JSON and shows Copied', async () => {
    const app = await setupApp();
    seedBandarban(app.service);
    await render(app.ui(<Backup />));
    await fireEvent.press(screen.getByRole('button', { name: 'Copy backup' }));
    expect(Clipboard.setString).toHaveBeenCalledTimes(1);
    const copied = (Clipboard.setString as jest.Mock).mock.calls[0][0] as string;
    expect(JSON.parse(copied).version).toBe(6);
    expect(JSON.parse(copied).tours).toHaveLength(1);
    expect(await screen.findByText('Copied')).toBeTruthy();
  });

  it('does not say Copied when the clipboard silently dropped the backup', async () => {
    (Clipboard.setString as jest.Mock).mockImplementationOnce(() => {}); // what Android does with text that is too large
    const app = await setupApp();
    seedBandarban(app.service);
    await render(app.ui(<Backup />));
    await fireEvent.press(screen.getByRole('button', { name: 'Copy backup' }));
    expect(await screen.findByText('Could not copy the backup. Use Export backup instead.')).toBeTruthy();
    expect(screen.queryByText('Copied')).toBeNull();
  });

  it('opens the share sheet with the exported JSON', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    const app = await setupApp();
    seedBandarban(app.service);
    await render(app.ui(<Backup />));
    await fireEvent.press(screen.getByRole('button', { name: 'Export backup' }));
    expect(share).toHaveBeenCalledTimes(1);
    expect(JSON.parse((share.mock.calls[0][0] as { message: string }).message).version).toBe(6);
    share.mockRestore();
  });

  it('disables Restore while the box is blank', async () => {
    const { ui } = await setupApp();
    await render(ui(<Backup />));
    expect(restoreButton().props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(pasteBox(), '   ');
    expect(restoreButton().props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(pasteBox(), 'x');
    expect(restoreButton().props.accessibilityState.disabled).toBe(false);
  });

  it('restores valid backup text', async () => {
    const json = await sourceJson();
    const target = await setupApp();
    await render(target.ui(<Backup />));
    await fireEvent.changeText(pasteBox(), json);
    await fireEvent.press(restoreButton());
    expect(screen.getByText('Restored 1 tour')).toBeTruthy();
    expect(target.service.listTours()).toHaveLength(1);
  });

  it('reports tours that were already on the phone', async () => {
    const json = await sourceJson();
    const target = await setupApp();
    await render(target.ui(<Backup />));
    await fireEvent.changeText(pasteBox(), json);
    await fireEvent.press(restoreButton());
    expect(pasteBox().props.value).toBe('');
    await fireEvent.changeText(pasteBox(), json);
    await fireEvent.press(restoreButton());
    expect(screen.getByText('Restored 0 tours')).toBeTruthy();
    expect(screen.getByText('1 already on this phone were skipped')).toBeTruthy();
    expect(target.service.listTours()).toHaveLength(1);
  });

  it('shows a readable error for invalid text and writes nothing', async () => {
    const target = await setupApp();
    await render(target.ui(<Backup />));
    await fireEvent.changeText(pasteBox(), 'hello');
    await fireEvent.press(restoreButton());
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText(/not a valid backup/i)).toBeTruthy();
    expect(target.service.listTours()).toHaveLength(0);
  });
});

describe('Backup and Activity entry points', () => {
  it('the Tours list has a Backup row, also when empty, that opens /backup', async () => {
    const { ui } = await setupApp();
    await render(ui(<Tours />));
    await fireEvent.press(screen.getByRole('button', { name: 'Backup' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/backup');
  });

  it('the Tours list has the Backup row when tours exist', async () => {
    const app = await setupApp();
    seedBandarban(app.service);
    await render(app.ui(<Tours />));
    await fireEvent.press(screen.getByRole('button', { name: 'Backup' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/backup');
  });

  it('the Overview has an Activity log row that opens the tour activity route', async () => {
    const app = await setupApp();
    const tour = seedBandarban(app.service);
    mockParams = { id: tour.id };
    await render(app.ui(<Overview />));
    await fireEvent.press(screen.getByRole('button', { name: 'Activity log' }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/tour/${tour.id}/activity`);
  });
});

it('says how many history entries could not be read', async () => {
  const source = await setupApp();
  seedBandarban(source.service);
  const doc = JSON.parse(exportAll(source.db));
  doc.activity[0].newValue = 'oops';
  const { ui } = await setupApp();
  await render(ui(<Backup />));
  await fireEvent.changeText(screen.getByLabelText('Backup text'), JSON.stringify(doc));
  await fireEvent.press(screen.getByRole('button', { name: 'Restore' }));
  expect(screen.getByText('Restored 1 tour')).toBeTruthy();
  expect(screen.getByText('1 history entry could not be read. Balances are not affected.')).toBeTruthy();
});
