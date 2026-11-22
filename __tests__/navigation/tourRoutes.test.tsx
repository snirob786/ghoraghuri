import fs from 'fs';
import path from 'path';
import { Stack, router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, type RenderRouterResult } from 'expo-router/testing-library';
import { Text } from 'react-native';
import { ServiceProvider } from '../../src/providers/providers';
import { setupApp, seedBandarban, type TestApp } from '../helpers/appDb';
import TourStackLayout from '../../app/tour/[id]/_layout';
import TourTabsLayout from '../../app/tour/[id]/(tabs)/_layout';
import Overview from '../../app/tour/[id]/(tabs)/index';
import Expenses from '../../app/tour/[id]/(tabs)/expenses';
import ExpenseForm from '../../app/tour/[id]/expense-form';
import MoneyIn from '../../app/tour/[id]/money-in';
import Activity from '../../app/tour/[id]/activity';

// expo-linking's native module is not available in jest.
jest.mock('../../node_modules/expo-linking/build/ExpoLinking.js', () => ({
  __esModule: true,
  default: { getLinkingURL: () => null, addListener: () => ({ remove() {} }), removeListeners() {} },
}));

jest.setTimeout(30000);

const appDir = path.join(__dirname, '../../app');
let view: RenderRouterResult;
const stub = (label: string) => () => <Text>{label}</Text>;

/** The real tour layouts and screens, in the same folders the app uses. */
function tree(app: TestApp) {
  return {
    _layout: () => (
      <ServiceProvider value={{ db: app.db, service: app.service }}>
        <Stack screenOptions={{ headerShown: false }} />
      </ServiceProvider>
    ),
    index: stub('TOURS LIST'),
    'tour/[id]/_layout': TourStackLayout,
    'tour/[id]/(tabs)/_layout': TourTabsLayout,
    'tour/[id]/(tabs)/index': Overview,
    'tour/[id]/(tabs)/expenses': Expenses,
    'tour/[id]/(tabs)/settle': stub('SETTLE SCREEN'),
    'tour/[id]/(tabs)/people': stub('PEOPLE SCREEN'),
    'tour/[id]/expense-form': ExpenseForm,
    'tour/[id]/money-in': MoneyIn,
    'tour/[id]/activity': Activity,
  };
}

async function settle() {
  await act(async () => {
    jest.runOnlyPendingTimers();
  });
}

async function go(fn: () => void) {
  await act(async () => fn());
  await settle();
}

async function start(url: (tourId: string) => string) {
  const app = await setupApp();
  const tour = seedBandarban(app.service);
  view = await renderRouter(tree(app), { initialUrl: url(tour.id) });
  await settle();
  return { app, tour };
}

describe('tour routes', () => {
  it('match the files in app/tour/[id]', () => {
    for (const file of Object.keys(tree({} as TestApp)).filter((k) => k.startsWith('tour/'))) {
      expect(fs.existsSync(path.join(appDir, `${file}.tsx`))).toBe(true);
    }
    for (const gone of ['index', 'expenses', 'settle', 'people']) {
      expect(fs.existsSync(path.join(appDir, `tour/[id]/${gone}.tsx`))).toBe(false);
    }
  });

  it('opens the expense form (not the Overview) and back returns to Expenses', async () => {
    const { tour } = await start((t) => `/tour/${t}/expenses`);
    expect(screen.getByRole('button', { name: 'Add expense' })).toBeTruthy();
    await go(() => router.push(`/tour/${tour.id}/expense-form`));
    expect(view.getPathname()).toBe(`/tour/${tour.id}/expense-form`);
    expect(screen.getByRole('button', { name: 'Save expense' })).toBeTruthy();
    expect(screen.queryByText('Record money in')).toBeNull();
    await go(() => router.back());
    expect(view.getPathname()).toBe(`/tour/${tour.id}/expenses`);
  });

  it('opens Record money in and back returns', async () => {
    const { tour } = await start((t) => `/tour/${t}/expenses`);
    await go(() => router.push(`/tour/${tour.id}/money-in`));
    expect(view.getPathname()).toBe(`/tour/${tour.id}/money-in`);
    expect(screen.getByRole('button', { name: 'Save money in' })).toBeTruthy();
    await go(() => router.back());
    expect(view.getPathname()).toBe(`/tour/${tour.id}/expenses`);
  });

  it('opens the Activity log and back returns', async () => {
    const { tour } = await start((t) => `/tour/${t}/expenses`);
    await go(() => router.push(`/tour/${tour.id}/activity`));
    expect(view.getPathname()).toBe(`/tour/${tour.id}/activity`);
    expect(screen.getByText('Activity log')).toBeTruthy();
    await go(() => router.back());
    expect(view.getPathname()).toBe(`/tour/${tour.id}/expenses`);
  });

  it('still switches to the Settle tab', async () => {
    const { tour } = await start((t) => `/tour/${t}/expenses`);
    await go(() => router.push(`/tour/${tour.id}/settle`));
    expect(view.getPathname()).toBe(`/tour/${tour.id}/settle`);
    expect(screen.getByText('SETTLE SCREEN')).toBeTruthy();
  });

  it('starts the expense form empty each time it is opened', async () => {
    const { app, tour } = await start((t) => `/tour/${t}/expenses`);
    const before = app.service.tourSummary(tour.id).expenses.length;
    const fillAndSave = async (title: string) => {
      await go(() => router.push(`/tour/${tour.id}/expense-form`));
      expect(screen.getByLabelText('Amount').props.value).toBe('');
      expect(screen.getByLabelText('What for').props.value).toBe('');
      await fireEvent.changeText(screen.getByLabelText('Amount'), '500');
      await fireEvent.changeText(screen.getByLabelText('What for'), title);
      await fireEvent.press(screen.getByRole('button', { name: 'Paid by Sagar Da' }));
      const save = screen.getByRole('button', { name: 'Save expense' });
      expect(save.props.accessibilityState.disabled).toBe(false);
      await fireEvent.press(save);
      await settle();
      expect(view.getPathname()).toBe(`/tour/${tour.id}/expenses`);
    };
    await fillAndSave('Boat');
    await fillAndSave('Jeep');
    const titles = app.service.tourSummary(tour.id).expenses.map((e) => e.title);
    expect(titles.length).toBe(before + 2);
    expect(titles).toEqual(expect.arrayContaining(['Boat', 'Jeep']));
  });

  it('system back on a form with typed input asks first, and Discard then leaves', async () => {
    const { tour } = await start((t) => `/tour/${t}/expenses`);
    await go(() => router.push(`/tour/${tour.id}/expense-form`));
    await fireEvent.changeText(screen.getByLabelText('What for'), 'Boat');
    await go(() => router.back());
    expect(view.getPathname()).toBe(`/tour/${tour.id}/expense-form`);
    expect(screen.getByText('Discard changes?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Discard' }));
    await settle();
    expect(view.getPathname()).toBe(`/tour/${tour.id}/expenses`);
  });

  it('system back on an untouched money in form leaves at once', async () => {
    const { tour } = await start((t) => `/tour/${t}/expenses`);
    await go(() => router.push(`/tour/${tour.id}/money-in`));
    await go(() => router.back());
    expect(view.getPathname()).toBe(`/tour/${tour.id}/expenses`);
  });

  it('Overview has a Back to tours control that leaves the tour', async () => {
    await start((t) => `/tour/${t}`);
    await fireEvent.press(screen.getByRole('button', { name: 'Back to tours' }));
    await settle();
    expect(view.getPathname()).toBe('/');
    expect(screen.getByText('TOURS LIST')).toBeTruthy();
  });
});
