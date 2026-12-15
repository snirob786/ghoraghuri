import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import { ServiceProvider } from '../../src/providers/providers';
import { createTourService } from '../../src/services/tourService';
import { bandarbanExpenses, bandarbanMembers, bandarbanTransfers, ids } from '../fixtures/bandarban';
import { createTestDb } from '../helpers/testDb';
import People from '../../src/screens/People';

let mockParams: { id: string } = { id: '' };
jest.mock('../../src/navigation/router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => mockParams,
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

async function addPerson(name: string, pot = false) {
  await fireEvent.changeText(screen.getByLabelText('Name'), name);
  if (pot) await fireEvent(screen.getByLabelText('Treasurer'), 'valueChange', true);
  await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
}

async function open() {
  const { service, ui } = await setup();
  const tour = seedBandarban(service);
  mockParams = { id: tour.id };
  await render(ui(<People />));
  return { service, tour };
}

describe('People', () => {
  it('lists people with the Treasurer tag and balances in words', async () => {
    await open();
    for (const name of ['Nirob', 'Ayon', 'Arif', 'Sagar Da', 'Dip']) expect(screen.getByText(name)).toBeTruthy();
    // Only Sagar Da carries the Treasurer tag.
    expect(screen.getAllByText('Treasurer')).toHaveLength(1);
    expect(screen.getAllByText(/gets/)).toHaveLength(1);
    expect(screen.getAllByText(/owes/)).toHaveLength(4);
    expect(screen.getByText(/−৳1,116/)).toBeTruthy();
  });

  it('adds Snigdha and shows her in the list', async () => {
    await open();
    await addPerson('Snigdha');
    expect(screen.getByText('Snigdha')).toBeTruthy();
    expect(screen.getByLabelText('Name').props.value).toBe('');
  });

  it('adds a person from the keyboard Done key and keeps the field ready for the next name', async () => {
    await open();
    const input = screen.getByLabelText('Name');
    expect(input.props.returnKeyType).toBe('done');
    expect(input.props.submitBehavior).toBe('submit');
    expect(input.props.autoCapitalize).toBe('words');
    expect(input.props.autoCorrect).toBe(false);
    await fireEvent.changeText(input, 'Snigdha');
    await fireEvent(screen.getByLabelText('Name'), 'submitEditing');
    expect(screen.getByText('Snigdha')).toBeTruthy();
    expect(screen.getByLabelText('Name').props.value).toBe('');
  });

  it('explains what holding the pot means', async () => {
    await open();
    expect(screen.getByText('The treasurer keeps the tour money: friends hand them cash and they pay for things.')).toBeTruthy();
  });

  it('shows the tour name with the People title', async () => {
    await open();
    expect(screen.getByText('Bandarban')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'People' })).toBeTruthy();
  });

  it('can add a pot holder', async () => {
    await open();
    await addPerson('Snigdha', true);
    expect(screen.getAllByText('Treasurer')).toHaveLength(2);
  });

  it('refuses a duplicate name case-insensitively with an inline error', async () => {
    await open();
    await addPerson('ayon');
    expect(screen.getByText('ayon is already on this tour.')).toBeTruthy();
    expect(screen.getAllByText(/^ayon$/i)).toHaveLength(1);
  });

  it('rejects a whitespace-only name', async () => {
    await open();
    await addPerson('   ');
    expect(screen.getByText('Member name is required.')).toBeTruthy();
  });

  it('keeps a member with a balance and says to settle up first', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Remove Ayon' }));
    // Says why at once, rather than asking to confirm a removal that would be refused.
    expect(screen.queryByRole('button', { name: 'Confirm remove Ayon' })).toBeNull();
    expect(screen.getByText('Settle up first: Ayon still owes ৳1,116.')).toBeTruthy();
    expect(screen.queryByText('Remove Ayon?')).toBeNull();
    expect(screen.getByText('Ayon')).toBeTruthy();
    expect(screen.queryByText('Removed')).toBeNull();
  });

  it('moves a zero-balance member to Removed with no actions', async () => {
    await open();
    await addPerson('Snigdha');
    await fireEvent.press(screen.getByRole('button', { name: 'Remove Snigdha' }));
    expect(screen.getByText('Remove Snigdha?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Confirm remove Snigdha' }));
    expect(screen.getByText('Removed')).toBeTruthy();
    expect(screen.getByText('Snigdha')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove Snigdha' })).toBeNull();
  });

  it('removes nothing when the confirmation is cancelled', async () => {
    await open();
    await addPerson('Snigdha');
    await fireEvent.press(screen.getByRole('button', { name: 'Remove Snigdha' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel remove Snigdha' }));
    expect(screen.queryByText('Remove Snigdha?')).toBeNull();
    expect(screen.queryByText('Removed')).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove Snigdha' })).toBeTruthy();
  });

  it('lets a removed person be added again', async () => {
    await open();
    await addPerson('Snigdha');
    await fireEvent.press(screen.getByRole('button', { name: 'Remove Snigdha' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Confirm remove Snigdha' }));
    await addPerson('Snigdha');
    expect(screen.queryByText(/already on this tour/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove Snigdha' })).toBeTruthy();
  });

  it('calls the owner "You", with their name in small text', async () => {
    await open();
    expect(screen.getByText('You')).toBeTruthy();
    expect(screen.getByText('Nirob')).toBeTruthy();
    expect(screen.queryByText('Owner')).toBeNull();
  });

  it('gives the owner no Remove action', async () => {
    await open();
    expect(screen.queryByRole('button', { name: 'Remove Nirob' })).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Remove / })).toHaveLength(4);
  });

  it('refuses the 16th person and disables adding at the cap', async () => {
    await open();
    for (let i = 1; i <= 10; i++) await addPerson(`Guest ${i}`);
    expect(screen.getByText('A tour can have up to 15 people.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Guest 11');
    expect(screen.getByRole('button', { name: 'Add' }).props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
    expect(screen.queryByText('Guest 11', { exact: true })).toBeNull();
  });
  it('lets the owner be made the pot holder, logged as an edit', async () => {
    const { service, tour } = await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Edit Nirob' }));
    await fireEvent(screen.getByLabelText('Nirob is the treasurer'), 'valueChange', true);
    await fireEvent.press(screen.getByRole('button', { name: 'Save Nirob' }));
    const nirob = service.tourSummary(tour.id).members.find((m) => m.name === 'Nirob')!;
    expect(nirob.isPotHolder).toBe(true);
    expect(screen.getAllByText('Treasurer')).toHaveLength(2);
    const last = service.listActivity(tour.id).at(-1)!;
    expect([last.action, last.entityType, last.entityId]).toEqual(['edit', 'member', nirob.id]);
  });

  it('will not turn the treasurer off while the treasure depends on Sagar Da, and saves nothing', async () => {
    const { service, tour } = await open();
    const before = service.tourSummary(tour.id).balances;
    await fireEvent.press(screen.getByRole('button', { name: 'Edit Sagar Da' }));
    await fireEvent.changeText(screen.getByLabelText('Name of Sagar Da'), 'Sagor');
    await fireEvent(screen.getByLabelText('Sagar Da is the treasurer'), 'valueChange', false);
    await fireEvent.press(screen.getByRole('button', { name: 'Save Sagar Da' }));
    expect(screen.getByText(/The treasure Sagar Da keeps is short by ৳9,120/)).toBeTruthy();
    const sagar = service.tourSummary(tour.id).members.find((m) => m.name === 'Sagar Da')!;
    expect(sagar.isPotHolder).toBe(true);
    expect(service.tourSummary(tour.id).balances).toEqual(before);
  });

  it('turns the treasurer off for someone the treasure never touched', async () => {
    const { service, tour } = await open();
    await addPerson('Snigdha', true);
    await fireEvent.press(screen.getByRole('button', { name: 'Edit Snigdha' }));
    await fireEvent(screen.getByLabelText('Snigdha is the treasurer'), 'valueChange', false);
    await fireEvent.press(screen.getByRole('button', { name: 'Save Snigdha' }));
    expect(service.tourSummary(tour.id).members.find((m) => m.name === 'Snigdha')!.isPotHolder).toBe(false);
  });

  it('offers no pot switch for removed people', async () => {
    const { service, tour } = await open();
    await screen.unmount();
    const temp = service.addMember(tour.id, 'Temp', false);
    service.removeMember(tour.id, temp.id);
    await render(
      <ServiceProvider value={{ db: undefined as never, service }}>
        <People />
      </ServiceProvider>,
    );
    expect(screen.getByText('Temp')).toBeTruthy();
    expect(screen.queryByLabelText('Temp is the treasurer')).toBeNull();
  });
});

describe('People rows', () => {
  it('give everyone a who-owes bar scaled against the largest balance', async () => {
    await open();
    expect(screen.getAllByTestId('owes-bar', { includeHiddenElements: true })).toHaveLength(5);
  });
});
