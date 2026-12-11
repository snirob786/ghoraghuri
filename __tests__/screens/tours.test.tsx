import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import { setClock } from '../../src/features/expenses/dates';
import { ServiceProvider } from '../../src/providers/providers';
import { createTourService } from '../../src/services/tourService';
import { bandarbanExpenses, bandarbanMembers, bandarbanTransfers, ids } from '../fixtures/bandarban';
import { createTestDb } from '../helpers/testDb';
import Tours from '../../src/screens/Tours';
import NewTour from '../../src/screens/NewTour';
import { StyleSheet } from 'react-native';
import { colors, space } from '../../src/theme/tokens';
import { testInsets, withInsets } from '../helpers/safeArea';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('../../src/navigation/router', () => ({
  useRouter: () => mockRouter,
  // Run the focus callback once on mount, like a screen gaining focus.
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
}));

async function setup() {
  const db = await createTestDb();
  migrate(db);
  let n = 0;
  let t = 0;
  const repo = createRepo(
    db,
    () => `id-${++n}`,
    () => `2026-02-01T00:00:${String(t++).padStart(2, '0')}.000Z`,
  );
  const service = createTourService(repo);
  const ui = (el: ReactElement) => <ServiceProvider value={{ db, service }}>{el}</ServiceProvider>;
  return { service, ui };
}

function seedBandarban(svc: ReturnType<typeof createTourService>) {
  const tour = svc.startTour('Bandarban', 'Nirob', '2026-01-01');
  const idMap: Record<string, string> = { [ids.nirob]: svc.tourSummary(tour.id).members[0].id };
  for (const m of bandarbanMembers.filter((x) => !x.isOwner)) idMap[m.id] = svc.addMember(tour.id, m.name, m.isPotHolder).id;
  for (const t of bandarbanTransfers) svc.recordContribution(tour.id, idMap[t.fromId], idMap[t.toId], t.amount, t.date, t.note);
  for (const e of bandarbanExpenses) {
    svc.addExpense({
      tourId: tour.id, title: e.title, category: e.category, amount: e.amount,
      payerId: e.payerId ? idMap[e.payerId] : '', sharedBy: Object.keys(e.shares).map((k) => idMap[k]),
      customShares: Object.fromEntries(Object.entries(e.shares).map(([k, v]) => [idMap[k], v])), date: e.date,
    });
  }
  // Bandarban was paid as they went: the journey ran from the first day, so Sagar Da's payments come from the treasure.
  svc.restoreJourney(tour.id, new Date(2026, 0, 1, 8, 0).toISOString(), new Date(2026, 0, 3, 20, 0).toISOString());
  return tour;
}

beforeEach(() => jest.clearAllMocks());

/** The usual way a tour is made: with a start time. */
async function pickTime() {
  await fireEvent.press(screen.getByRole('button', { name: /^Start time, / }));
  await fireEvent.press(screen.getByRole('button', { name: 'Hour 9' }));
}

describe('Tours list', () => {
  it('shows the empty state with a New tour button', async () => {
    const { ui } = await setup();
    await render(ui(<Tours />));
    expect(screen.getByText('No tours yet')).toBeTruthy();
    await fireEvent.press(screen.getByText('New tour'));
    expect(mockRouter.push).toHaveBeenCalledWith('/new-tour');
  });

  it('shows the owner balance in words for the Bandarban tour', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    await render(ui(<Tours />));
    expect(screen.getByText('Bandarban')).toBeTruthy();
    expect(screen.getByText('You owe Sagar Da · 1 Jan 2026')).toBeTruthy();
    // The heading is the tour's cash book; where the owner stands is the smaller line under the name.
    expect(screen.getByLabelText('Total cost ৳23,080')).toBeTruthy();
    expect(screen.queryByLabelText(/^Budget/)).toBeNull();
    expect(screen.getByText(/Across tours, you owe ৳1,056/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Bandarban'));
    expect(mockRouter.push).toHaveBeenCalledWith(`/tour/${tour.id}`);
  });

  it('keeps the header below the status bar and + New tour above the gesture bar', async () => {
    const { service, ui } = await setup();
    service.startTour('Trip', 'Nirob', '2026-03-01');
    await render(withInsets(ui(<Tours />)));
    expect(StyleSheet.flatten(screen.getByTestId('tours-header').props.style).paddingTop).toBe(testInsets.top + space.md);
    expect(StyleSheet.flatten(screen.getByTestId('tours-fab').props.style).bottom).toBe(testInsets.bottom + space.lg);
    expect(screen.getByRole('header', { name: 'Ghoraghuri' })).toBeTruthy();
  });

  it('says even, not settled, when nothing was paid, and offers + New tour', async () => {
    const { service, ui } = await setup();
    service.startTour('Empty trip', 'Nirob', '2026-03-01');
    await render(ui(<Tours />));
    expect(screen.getByText('You are even')).toBeTruthy();
    expect(screen.queryByText(/settled/)).toBeNull();
    await fireEvent.press(screen.getByText('+ New tour'));
    expect(mockRouter.push).toHaveBeenCalledWith('/new-tour');
  });

  it('says all settled once every tour was paid up', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    for (const p of service.tourSummary(tour.id).payments) service.recordPayment(tour.id, p.fromId, p.toId, p.amount, '2026-02-02');
    await render(ui(<Tours />));
    expect(screen.getByText('You are all settled')).toBeTruthy();
  });

  it('warns when an expense needs a payer', async () => {
    const { service, ui } = await setup();
    const tour = service.startTour('Trip', 'Nirob', '2026-03-01');
    const ayon = service.addMember(tour.id, 'Ayon', false);
    service.addExpense({ tourId: tour.id, title: 'Tea', category: 'Food', amount: 1000, payerId: ayon.id, sharedBy: [ayon.id], date: '2026-03-02' });
    service.removeMember(tour.id, ayon.id);
    await render(ui(<Tours />));
    expect(screen.getByText('Needs a payer')).toBeTruthy();
    expect(screen.queryByText('Treasurer is short')).toBeNull();
  });

  it('shows what is still due in red, not the calm teal', async () => {
    const { service, ui } = await setup();
    const tour = service.startTour('Trip', 'Nirob', '2026-03-01');
    const pot = service.addMember(tour.id, 'Sagar Da', true);
    const owner = service.tourSummary(tour.id).members[0];
    // Nothing in the treasure, so the row shows what is still due.
    service.addExpense({
      tourId: tour.id, title: 'Boat', category: 'Transport', amount: 150000, sharedBy: [owner.id, pot.id], date: '2026-03-02',
      payments: [{ payerId: pot.id, amount: 100000, date: '2026-03-02', kind: 'advance' }],
    });
    await render(ui(<Tours />));
    expect(StyleSheet.flatten(screen.getByText('Due ৳500').props.style).color).toBe(colors.owes);
    expect(screen.getByText('Paid ৳1,000 of ৳1,500')).toBeTruthy();
  });

  it('notes when the treasurer paid more than the treasure held', async () => {
    const { service, ui } = await setup();
    const tour = service.startTour('Trip', 'Nirob', '2026-03-01');
    const pot = service.addMember(tour.id, 'Sagar Da', true);
    const owner = service.tourSummary(tour.id).members[0];
    service.recordContribution(tour.id, owner.id, pot.id, 1000, '2026-03-02');
    // Paid during the tour, so it comes out of the treasure.
    service.restoreJourney(tour.id, new Date(2026, 2, 1, 9, 0).toISOString(), null);
    service.addExpense({ tourId: tour.id, title: 'Boat', category: 'Transport', amount: 5000, payerId: pot.id, sharedBy: [owner.id, pot.id], date: '2026-03-02' });
    await render(ui(<Tours />));
    expect(screen.getByText('Treasurer paid ৳40 extra')).toBeTruthy();
  });
});

describe('Tours list: owner sentence and pot warnings', () => {
  it('does not warn that the pot is short once the tour is settled', async () => {
    const { service, ui } = await setup();
    const tour = seedBandarban(service);
    for (const p of service.tourSummary(tour.id).payments) service.recordPayment(tour.id, p.fromId, p.toId, p.amount, '2026-02-02');
    await render(ui(<Tours />));
    expect(screen.getByText('Bandarban')).toBeTruthy();
    expect(screen.queryByText(/^Treasurer paid/)).toBeNull();
  });

  it('still warns before settling', async () => {
    const { service, ui } = await setup();
    seedBandarban(service);
    await render(ui(<Tours />));
    expect(screen.getByText('Treasurer paid ৳9,120 extra')).toBeTruthy();
  });

  it('names nobody when the owner owes two people', async () => {
    const { service, ui } = await setup();
    const tour = service.startTour('Trip', 'Nirob', '2026-03-01');
    const o = service.tourSummary(tour.id).members[0].id;
    const a = service.addMember(tour.id, 'Ayon', false).id;
    const b = service.addMember(tour.id, 'Bithi', false).id;
    service.addExpense({ tourId: tour.id, title: 'Boat', category: 'Transport', amount: 50000, payerId: a, sharedBy: [o, a], date: '2026-03-02' });
    service.addExpense({ tourId: tour.id, title: 'Tea', category: 'Food', amount: 30000, payerId: b, sharedBy: [o, b], date: '2026-03-02' });
    await render(ui(<Tours />));
    // Says what the owner owes without naming one person, since two are owed.
    expect(screen.getByText('You owe ৳400 · 1 Mar 2026')).toBeTruthy();
    expect(screen.queryByText(/You owe Ayon|You owe Bithi/)).toBeNull();
  });
});

describe('Tours list extras', () => {
  it('shows nothing, not the empty state, until the first load has run', async () => {
    const { ui } = await setup();
    // A focus effect that never fires models the moment before data is read.
    jest.spyOn(require('react'), 'useEffect').mockImplementationOnce(() => {});
    await render(ui(<Tours />));
    expect(screen.queryByText('No tours yet')).toBeNull();
    expect(screen.queryByText('You are even')).toBeNull();
    jest.restoreAllMocks();
  });

  it('warns when balances do not add up', async () => {
    const { service, ui } = await setup();
    service.startTour('Trip', 'Nirob', '2026-03-01');
    const real = service.tourSummary;
    jest.spyOn(service, 'tourSummary').mockImplementation((id: string) => ({ ...real(id), addsUp: false }));
    await render(ui(<Tours />));
    expect(screen.getByText('Balances do not add up')).toBeTruthy();
    jest.restoreAllMocks();
  });
});

describe('New tour', () => {
  it('asks for the names instead of saving while they are blank', async () => {
    const { service, ui } = await setup();
    await render(ui(<NewTour />));
    const save = () => screen.getByRole('button', { name: 'Save' });
    expect(save().props.accessibilityState.disabled).toBe(false);
    await fireEvent.press(save());
    expect(screen.getByText('Give the tour a name.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Tour name'), '   ');
    await fireEvent.press(save());
    expect(screen.getByText('Give the tour a name.')).toBeTruthy();
    expect(service.listTours()).toHaveLength(0);
    await fireEvent.changeText(screen.getByLabelText('Tour name'), 'Trip');
    expect(screen.queryByText('Give the tour a name.')).toBeNull();
    await fireEvent.press(save());
    expect(screen.getByText('Add your name.')).toBeTruthy();
    expect(service.listTours()).toHaveLength(0);
    expect(mockRouter.replace).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Your name'), 'Nirob');
    await pickTime();
    await fireEvent.press(save());
    expect(service.listTours()).toHaveLength(1);
  });

  it('focuses the tour name, then Next moves to Your name; names start with capitals', async () => {
    const { ui } = await setup();
    await render(ui(<NewTour />));
    const tourName = screen.getByLabelText('Tour name');
    expect(tourName.props.autoFocus).toBe(true);
    expect(tourName.props.returnKeyType).toBe('next');
    for (const label of ['Tour name', 'Your name']) {
      expect(screen.getByLabelText(label).props.autoCapitalize).toBe('words');
      expect(screen.getByLabelText(label).props.autoCorrect).toBe(false);
    }
    expect(tourName.props.submitBehavior).toBe('submit');
    expect(typeof tourName.props.onSubmitEditing).toBe('function');
    await fireEvent(tourName, 'submitEditing');
  });

  it('fills Your name from the most recent tour', async () => {
    const { service, ui } = await setup();
    service.startTour('Old trip', 'Rafi', '2025-01-01');
    service.startTour('Bandarban', 'Nirob', '2026-01-01');
    await render(ui(<NewTour />));
    expect(screen.getByLabelText('Your name').props.value).toBe('Nirob');
  });

  it('Cancel and the Back arrow go back', async () => {
    const { ui } = await setup();
    await render(withInsets(ui(<NewTour />)));
    expect(screen.getByRole('header', { name: 'New tour' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(2);
    expect(StyleSheet.flatten(screen.getByTestId('form-footer').props.style).paddingBottom).toBe(testInsets.bottom + space.lg);
  });

  it('creates the tour and opens its overview', async () => {
    const { service, ui } = await setup();
    await render(ui(<NewTour />));
    await fireEvent.changeText(screen.getByLabelText('Tour name'), "Cox's Bazar Trip");
    await fireEvent.changeText(screen.getByLabelText('Your name'), 'Nirob');
    await pickTime();
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    const tours = service.listTours();
    expect(tours.map((t) => t.name)).toEqual(["Cox's Bazar Trip"]);
    expect(mockRouter.replace).toHaveBeenCalledWith(`/tour/${tours[0].id}`);
  });

  it('saves the start and end dates picked from the calendar', async () => {
    setClock(() => new Date(2026, 4, 20, 12));
    const { service, ui } = await setup();
    await render(ui(<NewTour />));
    await fireEvent.changeText(screen.getByLabelText('Tour name'), 'Trip');
    await fireEvent.changeText(screen.getByLabelText('Your name'), 'Nirob');
    await fireEvent.press(screen.getByRole('button', { name: /^Start date, / }));
    await fireEvent.press(screen.getByLabelText('Sunday 10 May 2026'));
    await fireEvent.press(screen.getByRole('button', { name: /^End date, / }));
    await fireEvent.press(screen.getByLabelText('Thursday 14 May 2026'));
    await pickTime();
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    const [tour] = service.listTours();
    expect([tour.startDate, tour.endDate]).toEqual(['2026-05-10', '2026-05-14']);
    setClock();
  });

  it('cannot pick an end date before the start date', async () => {
    setClock(() => new Date(2026, 4, 20, 12));
    const { service, ui } = await setup();
    await render(ui(<NewTour />));
    await fireEvent.changeText(screen.getByLabelText('Tour name'), 'Trip');
    await fireEvent.changeText(screen.getByLabelText('Your name'), 'Nirob');
    await fireEvent.press(screen.getByRole('button', { name: /^End date, / }));
    const early = screen.getByLabelText('Friday 15 May 2026');
    expect(early.props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(early);
    await pickTime();
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(service.listTours()[0].endDate).toBeNull();
    setClock();
  });

  it('keeps only one date field open at a time', async () => {
    const { ui } = await setup();
    await render(ui(<NewTour />));
    await fireEvent.press(screen.getByRole('button', { name: /^Start date, / }));
    await fireEvent.press(screen.getByRole('button', { name: /^End date, / }));
    expect(screen.getByRole('button', { name: /^Start date, / }).props.accessibilityState.expanded).toBe(false);
    expect(screen.getByRole('button', { name: /^End date, / }).props.accessibilityState.expanded).toBe(true);
  });

  it('creates one tour when Save is tapped twice quickly', async () => {
    const { service, ui } = await setup();
    await render(ui(<NewTour />));
    await fireEvent.changeText(screen.getByLabelText('Tour name'), 'Trip');
    await fireEvent.changeText(screen.getByLabelText('Your name'), 'Nirob');
    await pickTime();
    const save = screen.getByRole('button', { name: 'Save' });
    await fireEvent.press(save);
    await fireEvent.press(save);
    expect(service.listTours()).toHaveLength(1);
    expect(mockRouter.replace).toHaveBeenCalledTimes(1);
  });

  it('can make the owner the pot holder', async () => {
    const { service, ui } = await setup();
    await render(ui(<NewTour />));
    expect(screen.getByText('I am the treasurer')).toBeTruthy();
    expect(screen.getByLabelText('I am the treasurer').props.value).toBe(false);
    await fireEvent.changeText(screen.getByLabelText('Tour name'), 'Trip');
    await fireEvent.changeText(screen.getByLabelText('Your name'), 'Nirob');
    await fireEvent(screen.getByLabelText('I am the treasurer'), 'valueChange', true);
    await pickTime();
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    const [tour] = service.listTours();
    expect(service.tourSummary(tour.id).members[0].isPotHolder).toBe(true);
  });

  it('explains what holding the pot means', async () => {
    const { ui } = await setup();
    await render(ui(<NewTour />));
    expect(screen.getByText('The treasurer keeps the tour money: friends hand them cash and they pay for things.')).toBeTruthy();
  });

  it('leaves the owner without the pot by default', async () => {
    const { service, ui } = await setup();
    await render(ui(<NewTour />));
    await fireEvent.changeText(screen.getByLabelText('Tour name'), 'Trip');
    await fireEvent.changeText(screen.getByLabelText('Your name'), 'Nirob');
    await pickTime();
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    const [tour] = service.listTours();
    expect(service.tourSummary(tour.id).members[0].isPotHolder).toBe(false);
  });
});
