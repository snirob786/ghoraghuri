import {exportAll, importAll} from '../../src/backup/backup';
import {migrate} from '../../src/db/migrations';
import {createRepo} from '../../src/db/repo';
import {setClock} from '../../src/features/expenses/dates';
import {createTourService} from '../../src/services/tourService';
import {createTestDb} from '../helpers/testDb';

async function setup() {
  const db = await createTestDb();
  migrate(db);
  let n = 0;
  const repo = createRepo(
    db,
    () => `id-${++n}`,
    () => '2026-12-01T00:00:00.000Z',
  );
  return {db, service: createTourService(repo)};
}
const clockAt = (iso: string) => setClock(() => new Date(iso));
afterEach(() => setClock());

it('keeps the start time given for a new tour and lets it be changed', async () => {
  const {service} = await setup();
  const tour = service.startTour(
    'Sajek',
    'Nirob',
    '2026-12-11',
    undefined,
    false,
    '09:00',
  );
  expect(service.getTour(tour.id)!.startTime).toBe('09:00');
  service.updateTour(tour.id, {
    name: 'Sajek',
    startDate: '2026-12-11',
    endDate: null,
    startTime: '17:30',
  });
  expect(service.getTour(tour.id)!.startTime).toBe('17:30');
});

it('refuses a time that is not a time', async () => {
  const {service} = await setup();
  expect(() =>
    service.startTour(
      'Sajek',
      'Nirob',
      '2026-12-11',
      undefined,
      false,
      '25:00',
    ),
  ).toThrow('Choose a real time.');
});

it('starts, stops, resumes and marks a tour as not started', async () => {
  const {service} = await setup();
  const {id} = service.startTour(
    'Sajek',
    'Nirob',
    '2026-12-11',
    undefined,
    false,
    '09:00',
  );
  const at = (v: string) => new Date(v).toISOString();

  clockAt('2026-12-11T09:07:00Z');
  service.startNow(id);
  expect(service.getTour(id)!.startedAt).toBe(at('2026-12-11T09:07:00Z'));

  clockAt('2026-12-13T18:00:00Z');
  service.stopTour(id);
  expect(service.getTour(id)!.stoppedAt).toBe(at('2026-12-13T18:00:00Z'));

  service.resumeTour(id);
  expect(service.getTour(id)).toMatchObject({
    startedAt: at('2026-12-11T09:07:00Z'),
    stoppedAt: null,
  });

  service.markNotStarted(id);
  expect(service.getTour(id)).toMatchObject({
    startedAt: null,
    stoppedAt: null,
    startDate: '2026-12-11',
    startTime: '09:00',
  });
});

it('does not restart a running tour or stop one that never started', async () => {
  const {service} = await setup();
  const {id} = service.startTour('Sajek', 'Nirob', '2026-12-11');
  expect(() => service.stopTour(id)).toThrow('This tour has not started.');
  clockAt('2026-12-11T09:00:00Z');
  service.startNow(id);
  clockAt('2026-12-12T09:00:00Z');
  service.startNow(id);
  expect(service.getTour(id)!.startedAt).toBe('2026-12-11T09:00:00.000Z');
});

it('locks the start date and time once the tour has started', async () => {
  const {service} = await setup();
  const {id} = service.startTour('Sajek', 'Nirob', '2026-12-11', undefined, false, '09:00');
  const change = (startDate: string, startTime: string | null, name = 'Sajek') => () =>
    service.updateTour(id, {name, startDate, endDate: null, startTime});
  clockAt('2026-12-11T09:00:00Z');
  service.startNow(id);
  expect(change('2026-12-12', '09:00')).toThrow('This tour has started');
  expect(change('2026-12-11', '10:00')).toThrow('This tour has started');
  expect(change('2026-12-11', null)).toThrow('This tour has started');
  // Everything else stays editable.
  change('2026-12-11', '09:00', 'Sajek Valley')();
  expect(service.getTour(id)!.name).toBe('Sajek Valley');
  service.markNotStarted(id);
  change('2026-12-12', '10:00')();
  expect(service.getTour(id)!.startTime).toBe('10:00');
});

it('carries start time and start/stop through backup and restore', async () => {
  const a = await setup();
  const {id} = a.service.startTour(
    'Sajek',
    'Nirob',
    '2026-12-11',
    undefined,
    false,
    '09:00',
  );
  clockAt('2026-12-11T09:00:00Z');
  a.service.startNow(id);
  clockAt('2026-12-12T09:00:00Z');
  a.service.stopTour(id);
  const b = await setup();
  importAll(b.db, exportAll(a.db));
  expect(b.service.getTour(id)).toMatchObject({
    startTime: '09:00',
    startedAt: '2026-12-11T09:00:00.000Z',
    stoppedAt: '2026-12-12T09:00:00.000Z',
  });
});

it('takes the earliest transport departure, and follows edits and deletes', async () => {
  const {service} = await setup();
  const {id, ownerMemberId} = service.startTour('Sajek', 'Nirob', '2026-12-11');
  const bus = (title: string, departsAt: string | null, category = 'Transport') => ({
    tourId: id, title, category, amount: 1000, payerId: ownerMemberId,
    sharedBy: [ownerMemberId], date: '2026-12-01', departsAt,
  });
  expect(service.firstDeparture(id)).toBeNull();
  service.addExpense(bus('Bus back', '2026-12-13T20:00'));
  const out = service.addExpense(bus('Bus', '2026-12-10T23:00'));
  service.addExpense(bus('Lunch', '2026-12-01T10:00', 'Food'));
  expect(service.firstDeparture(id)).toEqual({title: 'Bus', departsAt: '2026-12-10T23:00'});

  // An edit that does not mention the departure keeps it.
  service.updateExpense(out.id, {...bus('AC bus', null), departsAt: undefined});
  expect(service.firstDeparture(id)!.title).toBe('AC bus');
  service.updateExpense(out.id, bus('AC bus', null));
  // The way home is not the start of the tour.
  expect(service.firstDeparture(id)).toBeNull();
  expect(() => service.addExpense(bus('Boat', '2026-02-30T10:00'))).toThrow('Choose a real departure time.');
});

it('carries a departure through backup and restore', async () => {
  const a = await setup();
  const {id, ownerMemberId} = a.service.startTour('Sajek', 'Nirob', '2026-12-11');
  a.service.addExpense({
    tourId: id, title: 'Bus', category: 'Transport', amount: 1000, payerId: ownerMemberId,
    sharedBy: [ownerMemberId], date: '2026-12-01', departsAt: '2026-12-10T23:00',
  });
  const b = await setup();
  importAll(b.db, exportAll(a.db));
  expect(b.service.firstDeparture(id)).toEqual({title: 'Bus', departsAt: '2026-12-10T23:00'});
});

it('refuses a backup with an unreadable time', async () => {
  const a = await setup();
  a.service.startTour('Sajek', 'Nirob', '2026-12-11', undefined, false, '09:00');
  for (const [key, bad] of [['startTime', 'soon'], ['startedAt', 'x']]) {
    const doc = JSON.parse(exportAll(a.db));
    doc.tours[0][key] = bad;
    const b = await setup();
    expect(() => importAll(b.db, JSON.stringify(doc))).toThrow(key);
    expect(b.service.listTours()).toHaveLength(0);
  }
});
