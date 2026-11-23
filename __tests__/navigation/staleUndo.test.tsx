import { act, fireEvent, render, screen } from '@testing-library/react-native';
import AppNavigator, { navigationRef } from '../../src/navigation/AppNavigator';
import { ServiceProvider } from '../../src/providers/providers';
import { SnackbarProvider } from '../../src/providers/snackbar';
import { seedBandarban, setupApp } from '../helpers/appDb';

jest.setTimeout(30000);

const settle = () =>
  act(async () => {
    jest.runOnlyPendingTimers();
  });

async function paidOne() {
  const app = await setupApp();
  const tour = seedBandarban(app.service);
  const initialState = {
    routes: [{ name: 'Tours' }, { name: 'Tour', params: { id: tour.id }, state: { routes: [{ name: 'Settle', params: { id: tour.id } }] } }],
  };
  await render(
    <ServiceProvider value={{ db: app.db, service: app.service }}>
      <SnackbarProvider>
        <AppNavigator initialState={initialState} />
      </SnackbarProvider>
    </ServiceProvider>,
  );
  await settle();
  await fireEvent.press(screen.getByRole('button', { name: 'Mark paid, Nirob to Sagar Da' }));
  expect(screen.getByTestId('snackbar')).toBeTruthy();
  const payments = () => app.service.tourSummary(tour.id).transfers.filter((t) => t.kind === 'payment');
  return { ...app, tour, payments };
}

it('leaving Settle takes the snackbar Undo with it, so no other screen can be left stale', async () => {
  const { tour, payments } = await paidOne();
  await act(async () => (navigationRef as any).navigate('Tour', { id: tour.id, screen: 'Overview', params: { id: tour.id } }));
  expect(screen.queryByTestId('snackbar')).toBeNull();
  expect(payments()).toHaveLength(1);
});

it('Undo works while still on Settle', async () => {
  const { payments } = await paidOne();
  const { within } = require('@testing-library/react-native');
  await fireEvent.press(within(screen.getByTestId('snackbar')).getByRole('button', { name: 'Undo' }));
  expect(payments()).toHaveLength(0);
});
