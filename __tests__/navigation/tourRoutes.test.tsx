import { act, fireEvent, render, screen } from '@testing-library/react-native';
import AppNavigator, { navigationRef } from '../../src/navigation/AppNavigator';
import { ServiceProvider } from '../../src/providers/providers';
import { setupApp, seedBandarban } from '../helpers/appDb';

jest.setTimeout(30000);

const where = () => navigationRef.getCurrentRoute()?.name;
const settle = () =>
  act(async () => {
    jest.runOnlyPendingTimers();
  });

/** The real navigators and screens, opened on the Expenses tab (or Overview) of the seeded tour. */
async function start(tab: 'Overview' | 'Expenses' = 'Expenses') {
  const app = await setupApp();
  const tour = seedBandarban(app.service);
  const initialState = {
    routes: [{ name: 'Tours' }, { name: 'Tour', params: { id: tour.id }, state: { routes: [{ name: tab, params: { id: tour.id } }] } }],
  };
  await render(
    <ServiceProvider value={{ db: app.db, service: app.service }}>
      <AppNavigator initialState={initialState} />
    </ServiceProvider>,
  );
  await settle();
  return { app, tour };
}

const back = async () => {
  await act(async () => navigationRef.goBack());
  await settle();
};

describe('tour routes', () => {
  it('opens the expense form (not the Overview) and back returns to Expenses', async () => {
    await start();
    expect(screen.getByRole('button', { name: 'Add menu' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Add menu' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Shared expense' }));
    await settle();
    expect(where()).toBe('ExpenseForm');
    expect(screen.getByRole('button', { name: 'Save expense' })).toBeTruthy();
    expect(screen.queryByText('Record money in')).toBeNull();
    await back();
    expect(where()).toBe('Expenses');
  });

  it('opens Expenses already filtered when a category is tapped on the Overview, and all again from View all expenses', async () => {
    await start('Overview');
    await fireEvent.press(screen.getByRole('button', { name: 'Show Food expenses' }));
    await settle();
    expect(where()).toBe('Expenses');
    expect(screen.getByText('Lunch')).toBeTruthy();
    expect(screen.queryByText('Resort')).toBeNull();
    await act(async () => (navigationRef as any).navigate('Overview', { id: (navigationRef.getCurrentRoute()?.params as any).id }));
    await settle();
    await fireEvent.press(screen.getByRole('button', { name: 'By category, see all' }));
    await settle();
    expect(where()).toBe('Expenses');
    expect(screen.getByText('Resort')).toBeTruthy();
  });

  it('opens Record money in and back returns', async () => {
    await start('Overview');
    await fireEvent.press(screen.getByRole('button', { name: 'Add menu' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Add to treasure' }));
    await settle();
    expect(where()).toBe('MoneyIn');
    expect(screen.getByRole('button', { name: 'Save to budget' })).toBeTruthy();
    await back();
    expect(where()).toBe('Overview');
  });

  it('opens the Activity log and back returns', async () => {
    await start('Overview');
    await fireEvent.press(screen.getByRole('button', { name: /Activity/ }));
    await settle();
    expect(where()).toBe('Activity');
    expect(screen.getByText('Activity log')).toBeTruthy();
    await back();
    expect(where()).toBe('Overview');
  });

  it('switches to the Settle tab', async () => {
    await start('Overview');
    await fireEvent.press(screen.getByRole('button', { name: 'Settle up' }));
    await settle();
    expect(where()).toBe('Settle');
  });

  it('starts the expense form empty each time it is opened', async () => {
    const { app, tour } = await start();
    const before = app.service.tourSummary(tour.id).expenses.length;
    const fillAndSave = async (title: string) => {
      await fireEvent.press(screen.getByRole('button', { name: 'Add menu' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Shared expense' }));
      await settle();
      expect(screen.getByLabelText('Amount').props.value).toBe('');
      expect(screen.getByLabelText('What for').props.value).toBe('');
      await fireEvent.changeText(screen.getByLabelText('Amount'), '500');
      await fireEvent.changeText(screen.getByLabelText('What for'), title);
      await fireEvent.press(screen.getByRole('button', { name: 'Paid by Sagar Da' }));
      const save = screen.getByRole('button', { name: 'Save expense' });
      expect(save.props.accessibilityState.disabled).toBe(false);
      await fireEvent.press(save);
      await settle();
      expect(where()).toBe('Expenses');
    };
    await fillAndSave('Boat');
    await fillAndSave('Jeep');
    const titles = app.service.tourSummary(tour.id).expenses.map((e) => e.title);
    expect(titles.length).toBe(before + 2);
    expect(titles).toEqual(expect.arrayContaining(['Boat', 'Jeep']));
  });

  it('system back on a form with typed input asks first, and Discard then leaves', async () => {
    await start();
    await fireEvent.press(screen.getByRole('button', { name: 'Add menu' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Shared expense' }));
    await settle();
    await fireEvent.changeText(screen.getByLabelText('What for'), 'Boat');
    await back();
    expect(where()).toBe('ExpenseForm');
    expect(screen.getByText('Discard changes?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Discard' }));
    await settle();
    expect(where()).toBe('Expenses');
  });

  it('system back on an untouched money in form leaves at once', async () => {
    await start('Overview');
    await fireEvent.press(screen.getByRole('button', { name: 'Add menu' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Add to treasure' }));
    await settle();
    await back();
    expect(where()).toBe('Overview');
  });

  it('Overview has a Back to tours control that leaves the tour', async () => {
    await start('Overview');
    await fireEvent.press(screen.getByRole('button', { name: 'Back to tours' }));
    await settle();
    expect(where()).toBe('Tours');
  });
});
