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
const where = () => navigationRef.getCurrentRoute()?.name;

async function press(name: string) {
  await fireEvent.press(screen.getByRole('button', { name }));
  await settle();
}

async function openEdit({ empty = false } = {}) {
  const app = await setupApp();
  const tour = empty ? app.service.startTour('Bandarban', 'Nirob', '2026-01-01') : seedBandarban(app.service);
  // Most saved tours have a start time.
  app.db.run("UPDATE tours SET startTime = '09:00' WHERE id = ?", [tour.id]);
  const initialState = {
    routes: [{ name: 'Tours' }, { name: 'Tour', params: { id: tour.id }, state: { routes: [{ name: 'Overview', params: { id: tour.id } }] } }],
  };
  await render(
    <ServiceProvider value={{ db: app.db, service: app.service }}>
      <SnackbarProvider>
        <AppNavigator initialState={initialState} />
      </SnackbarProvider>
    </ServiceProvider>,
  );
  await settle();
  await press('Edit tour');
  expect(where()).toBe('EditTour');
  return { ...app, tour };
}

describe('edit tour screen', () => {
  it('saves a new name, returns to the tour and shows it there', async () => {
    const { service, tour } = await openEdit();
    await fireEvent.changeText(screen.getByLabelText('Tour name'), 'Sajek');
    await press('Save changes');
    expect(where()).toBe('Overview');
    expect(service.getTour(tour.id)!.name).toBe('Sajek');
    expect(screen.getByRole('header', { name: 'Sajek' })).toBeTruthy();
  });

  it('can be reached on a tour with nothing in it', async () => {
    await openEdit({ empty: true });
    expect(screen.getByLabelText('Tour name').props.value).toBe('Bandarban');
  });

  it('asks for a name instead of saving a blank one', async () => {
    const { service, tour } = await openEdit();
    await fireEvent.changeText(screen.getByLabelText('Tour name'), ' ');
    await press('Save changes');
    expect(screen.getByText('Give the tour a name.')).toBeTruthy();
    expect(service.getTour(tour.id)!.name).toBe('Bandarban');
  });

  it('system back with changes asks before discarding', async () => {
    await openEdit();
    await fireEvent.changeText(screen.getByLabelText('Tour name'), 'Sajek');
    await act(async () => navigationRef.goBack());
    await settle();
    expect(where()).toBe('EditTour');
    expect(screen.getByText('Discard changes?')).toBeTruthy();
  });

  it('first tap on Delete only asks, spelling out what will be lost', async () => {
    const { service, tour } = await openEdit();
    await press('Delete tour');
    expect(service.getTour(tour.id)).toBeDefined();
    expect(screen.getByText('Delete Bandarban?')).toBeTruthy();
    expect(screen.getByText(/5 people, 22 expenses, 4 budget or payment entries/)).toBeTruthy();
    // Delete hides the tour; its records stay in the app's storage, and a backup brings it back. Say so, as the privacy page does.
    expect(screen.getByText(/Only a backup file can bring it back/)).toBeTruthy();
    expect(screen.getByText(/stay in the app's private storage until you clear its storage or uninstall it/)).toBeTruthy();
    expect(screen.queryByText(/permanently|can't be undone/)).toBeNull();
  });

  it('Cancel keeps the tour', async () => {
    const { service, tour } = await openEdit();
    await press('Delete tour');
    await press('Cancel delete');
    expect(screen.queryByText('Delete Bandarban?')).toBeNull();
    expect(service.getTour(tour.id)).toBeDefined();
  });

  it('Back up first opens Backup and deletes nothing', async () => {
    const { service, tour } = await openEdit();
    await press('Delete tour');
    await press('Back up first');
    expect(where()).toBe('Backup');
    expect(service.getTour(tour.id)).toBeDefined();
  });

  it('confirming deletes, returns to the one Tours screen and says so, even with unsaved edits', async () => {
    const { service, tour } = await openEdit();
    await fireEvent.changeText(screen.getByLabelText('Tour name'), 'Half typed');
    await press('Delete tour');
    await press('Confirm delete tour');
    expect(service.getTour(tour.id)).toBeUndefined();
    expect(navigationRef.getRootState()!.routes.map((r) => r.name)).toEqual(['Tours']);
    expect(screen.getByText('Tour deleted · Bandarban')).toBeTruthy();
    expect(screen.getByText('No tours yet')).toBeTruthy();
  });

  it('a failed delete says nothing was deleted and stays put', async () => {
    const { service, tour } = await openEdit();
    jest.spyOn(service, 'deleteTour').mockImplementation(() => {
      throw new Error('SQLITE_IOERR');
    });
    await press('Delete tour');
    await press('Confirm delete tour');
    expect(where()).toBe('EditTour');
    expect(screen.getByText('Could not delete the tour. Nothing was deleted. Please try again.')).toBeTruthy();
    expect(service.getTour(tour.id)).toBeDefined();
  });
});

it('a double tap on Edit opens one screen, so a saved name cannot be reverted by a hidden copy', async () => {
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
  const edit = screen.getByRole('button', { name: 'Edit tour' });
  await act(async () => {
    fireEvent.press(edit);
    fireEvent.press(edit);
  });
  await settle();
  expect(navigationRef.getRootState()!.routes.map((r) => r.name)).toEqual(['Tours', 'Tour', 'EditTour']);
});
