import { act, fireEvent, render, screen } from '@testing-library/react-native';
import AppNavigator, { navigationRef } from '../../src/navigation/AppNavigator';
import { ServiceProvider } from '../../src/providers/providers';
import { seedBandarban, setupApp } from '../helpers/appDb';

jest.setTimeout(30000);

// Node's URLSearchParams parses strings; React Native's does not. Test with the one the phone uses.
const nodeParams = (global as any).URLSearchParams;
beforeAll(() => {
  (global as any).URLSearchParams = require('react-native/Libraries/Blob/URLSearchParams').URLSearchParams;
});
afterAll(() => {
  (global as any).URLSearchParams = nodeParams;
});

const settle = () =>
  act(async () => {
    jest.runOnlyPendingTimers();
  });
const names = () => navigationRef.getRootState()!.routes.map((r) => r.name);

async function start(tab: string, holder = true) {
  const app = await setupApp();
  const tour = holder ? seedBandarban(app.service) : app.service.startTour('Sajek', 'Nirob', '2026-01-01');
  const initialState = {
    routes: [{ name: 'Tours' }, { name: 'Tour', params: { id: tour.id }, state: { routes: [{ name: tab, params: { id: tour.id } }] } }],
  };
  await render(
    <ServiceProvider value={{ db: app.db, service: app.service }}>
      <AppNavigator initialState={initialState} />
    </ServiceProvider>,
  );
  await settle();
  return { ...app, tour };
}

describe('routing as it runs on a phone', () => {
  it('editing an expense changes it and does not add a copy', async () => {
    const { service, tour } = await start('Expenses');
    const before = service.tourSummary(tour.id).expenses;
    await fireEvent.press(screen.getByText(before[0].title));
    await settle();
    expect(screen.getByText('Edit expense')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('What for'), 'Corrected');
    await fireEvent.press(screen.getByRole('button', { name: 'Save expense' }));
    await settle();
    const after = service.tourSummary(tour.id).expenses;
    expect(after).toHaveLength(before.length);
    expect(after.find((e) => e.id === before[0].id)!.title).toBe('Corrected');
  });

  it('Back to tours returns to the one Tours screen, so system back then leaves the app', async () => {
    await start('Overview');
    await fireEvent.press(screen.getByRole('button', { name: 'Back to tours' }));
    await settle();
    expect(names()).toEqual(['Tours']);
  });

  it('Go to People returns to the tour instead of stacking a second copy of it', async () => {
    const { tour } = await start('Overview', false);
    await act(async () => navigationRef.navigate('MoneyIn', { id: tour.id }));
    await settle();
    await fireEvent.press(screen.getByRole('button', { name: 'Go to People' }));
    await settle();
    expect(names()).toEqual(['Tours', 'Tour']);
    expect(navigationRef.getCurrentRoute()?.name).toBe('People');
  });
});
