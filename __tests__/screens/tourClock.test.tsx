import {act, fireEvent, render, screen} from '@testing-library/react-native';
import type {ReactElement} from 'react';
import {migrate} from '../../src/db/migrations';
import {createRepo} from '../../src/db/repo';
import {setClock} from '../../src/features/expenses/dates';
import {ServiceProvider} from '../../src/providers/providers';
import {SnackbarProvider} from '../../src/providers/snackbar';
import EditTour from '../../src/screens/EditTour';
import ExpenseForm from '../../src/screens/ExpenseForm';
import NewTour from '../../src/screens/NewTour';
import Overview from '../../src/screens/Overview';
import Tours from '../../src/screens/Tours';
import {createTourService} from '../../src/services/tourService';
import {createTestDb} from '../helpers/testDb';

const mockRouter = {push: jest.fn(), replace: jest.fn(), back: jest.fn()};
let mockParams: Record<string, string> = {};
jest.mock('../../src/navigation/router', () => ({
  useRouter: () => mockRouter,
  usePreventRemove: () => {},
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
}));

async function setup() {
  const db = await createTestDb();
  migrate(db);
  let n = 0;
  const service = createTourService(
    createRepo(
      db,
      () => `id-${++n}`,
      () => '2026-12-01T00:00:00.000Z',
    ),
  );
  const ui = (el: ReactElement) => (
    <ServiceProvider value={{db, service}}>
      <SnackbarProvider>{el}</SnackbarProvider>
    </ServiceProvider>
  );
  return {service, ui};
}
const press = (name: string) =>
  fireEvent.press(screen.getByRole('button', {name}));

beforeEach(() => {
  jest.clearAllMocks();
  setClock(() => new Date('2026-12-08T04:40:00'));
});
afterEach(() => setClock());

it('shows the countdown and start time on the tour list', async () => {
  const {service, ui} = await setup();
  service.startTour('Sajek', 'Nirob', '2026-12-11', undefined, false, '09:00');
  await render(ui(<Tours />));
  // Two lines, so a date is never broken in the middle on a narrow row.
  expect(screen.getByText('Starts in 3d 4h 20m 0s')).toBeTruthy();
  expect(screen.getByText('11 Dec 2026, 9:00 AM')).toBeTruthy();
});

it('starts, stops, resumes and un-starts from the tour page, with undo', async () => {
  const {service, ui} = await setup();
  const {id} = service.startTour(
    'Sajek',
    'Nirob',
    '2026-12-11',
    '2026-12-13',
    false,
    '09:00',
  );
  mockParams = {id};
  await render(ui(<Overview />));
  expect(screen.getByText('Starts in 3d 4h 20m 0s')).toBeTruthy();

  await press('Start now');
  expect(screen.getByText('Started 8 Dec 2026, 4:40 AM')).toBeTruthy();
  await press('Stop now');
  expect(service.getTour(id)!.stoppedAt).toBeTruthy();
  // A finished tour offers Resume only; undoing the start of a whole trip would make no sense there.
  expect(screen.queryByRole('button', { name: 'Mark as not started' })).toBeNull();
  await press('Resume tour');
  expect(service.getTour(id)!.stoppedAt).toBeNull();

  await press('Mark as not started');
  expect(screen.getByText('Starts in 3d 4h 20m 0s')).toBeTruthy();
  await press('Undo');
  expect(service.getTour(id)!.startedAt).toBeTruthy();
});

it('saves a new tour with or without a start time', async () => {
  const {service, ui} = await setup();
  await render(ui(<NewTour />));
  await fireEvent.changeText(screen.getByLabelText('Tour name'), 'Sajek');
  await fireEvent.changeText(screen.getByLabelText('Your name'), 'Nirob');
  await press('Start time, not set');
  await press('Hour 9');
  await press('PM');
  await press('Minute 30');
  await press('No time');
  await press('Save');
  expect(service.listTours()[0].startTime).toBeNull();
});

it('uses the departure of a new bus expense as the tour start time', async () => {
  const {service, ui} = await setup();
  const {id} = service.startTour('Sajek', 'Nirob', '2026-12-11');
  mockParams = {id};
  await render(ui(<ExpenseForm />));
  expect(screen.queryByText('Departure (optional)')).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Amount'), '500');
  await fireEvent.changeText(screen.getByLabelText('What for'), 'Bus');
  await press('Category Transport');
  await press('Departure time, not set');
  await press('PM');
  await press('Hour 11');
  await fireEvent.press(screen.getAllByRole('button', {name: /Nirob$/})[0]);
  await press('Save expense');
  expect(service.firstDeparture(id)).toEqual({title: 'Bus', departsAt: '2026-12-11T23:00'});

  await render(ui(<Overview />));
  expect(screen.getByText('11 Dec 2026, 11:00 PM · from Bus')).toBeTruthy();
});

it('counts the seconds down on screen', async () => {
  jest.useFakeTimers();
  const {service, ui} = await setup();
  const {id} = service.startTour('Sajek', 'Nirob', '2026-12-11', undefined, false, '09:00');
  mockParams = {id};
  await render(ui(<Overview />));
  setClock(() => new Date('2026-12-08T04:40:01'));
  await act(async () => {
    jest.advanceTimersByTime(1000);
  });
  expect(screen.getByText('Starts in 3d 4h 19m 59s')).toBeTruthy();
  jest.useRealTimers();
});

it('asks for the departure time instead of dropping a chosen departure date', async () => {
  const {service, ui} = await setup();
  const {id, ownerMemberId} = service.startTour('Sajek', 'Nirob', '2026-12-11');
  mockParams = {id};
  await render(ui(<ExpenseForm />));
  await fireEvent.changeText(screen.getByLabelText('Amount'), '500');
  await fireEvent.changeText(screen.getByLabelText('What for'), 'Bus');
  await press('Category Transport');
  await fireEvent.press(screen.getAllByRole('button', {name: /Nirob$/})[0]);
  await press('Departure date, Friday 11 December 2026');
  await fireEvent.press(screen.getByLabelText('Thursday 10 December 2026'));
  await press('Save expense');
  expect(screen.getByText('Choose the departure time.')).toBeTruthy();
  expect(service.tourSummary(id).expenses).toHaveLength(0);
  expect(ownerMemberId).toBeTruthy();
});

it('shows the start of a started tour as locked on Edit tour', async () => {
  const {service, ui} = await setup();
  const {id} = service.startTour('Sajek', 'Nirob', '2026-12-11', undefined, false, '09:00');
  service.startNow(id);
  mockParams = {id};
  await render(ui(<EditTour />));
  expect(screen.getByText('11 Dec 2026, 9:00 AM')).toBeTruthy();
  expect(screen.getByText(/mark the tour as not started/)).toBeTruthy();
  expect(screen.queryByRole('button', {name: /^(Actual start|Start) (date|time), /})).toBeNull();
});
