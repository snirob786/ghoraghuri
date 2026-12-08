import { act, fireEvent, render, screen } from '@testing-library/react-native';
import AppNavigator, { navigationRef } from '../../src/navigation/AppNavigator';
import { ServiceProvider } from '../../src/providers/providers';
import { setupApp, seedBandarban } from '../helpers/appDb';

jest.setTimeout(30000);
jest.useFakeTimers();

const settle = () =>
  act(async () => {
    jest.runOnlyPendingTimers();
  });

it('opens the packing list from the Overview, and Back returns with the new count', async () => {
  const app = await setupApp();
  const tour = seedBandarban(app.service);
  const initialState = {
    routes: [{ name: 'Tours' }, { name: 'Tour', params: { id: tour.id }, state: { routes: [{ name: 'Overview', params: { id: tour.id } }] } }],
  };
  await render(
    <ServiceProvider value={{ db: app.db, service: app.service }}>
      <AppNavigator initialState={initialState} />
    </ServiceProvider>,
  );
  await settle();
  await fireEvent.press(screen.getByRole('button', { name: /^Packing list/ }));
  await settle();
  expect(navigationRef.getCurrentRoute()?.name).toBe('Packing');
  await fireEvent.press(screen.getByRole('button', { name: 'Add NID card' }));
  await act(async () => navigationRef.goBack());
  await settle();
  expect(navigationRef.getCurrentRoute()?.name).toBe('Overview');
  expect(screen.getByText('0 of 1 packed')).toBeTruthy();
});
