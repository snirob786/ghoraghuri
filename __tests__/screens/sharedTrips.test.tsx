import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Share } from 'react-native';
import { setCurrentUserId, currentUserId } from '../../src/cloud/client';
import { createSyncRunner } from '../../src/cloud/runner';
import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import AppNavigator, { navigationRef } from '../../src/navigation/AppNavigator';
import { ServiceProvider } from '../../src/providers/providers';
import { createTourService } from '../../src/services/tourService';
import { createTestDb } from '../helpers/testDb';

jest.mock('../../src/cloud/config', () => ({ cloudEnabled: true, supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'anon', googleWebClientId: 'web', webBaseUrl: '' }));

// The server, as the screens see it: rpc answers per function, and the invites table.
const mockRpc = jest.fn(async (fn: string, _args: Record<string, unknown>): Promise<{ data: unknown; error: { message: string } | null }> => ({ data: mockAnswers[fn] ?? null, error: null }));
let mockAnswers: Record<string, unknown> = {};
const mockInserts: unknown[] = [];
jest.mock('../../src/cloud/client', () => {
  const filter = () => {
    const f: Record<string, unknown> = { eq: () => f, is: () => f, then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok) };
    return f;
  };
  // One client object, as in the app (getClient returns the same one every time).
  let client: unknown = null;
  return {
    ...jest.requireActual('../../src/cloud/client'),
    getClient: () => (client ??= {
      rpc: (fn: string, args: Record<string, unknown>) => mockRpc(fn, args),
      from: () => ({ select: filter, update: filter, insert: async (v: unknown) => (mockInserts.push(v), { data: null, error: null }) }),
    }),
  };
});

jest.setTimeout(30000);
const settle = () => act(async () => { jest.runOnlyPendingTimers(); });
const where = () => navigationRef.getCurrentRoute()?.name;

/** A cloud trip owned by u0 with Ayon (u1, member), Sagar (u2, treasurer) and Dip (a name only). */
async function open(opts: { as?: string | null; offline?: boolean; route?: { name: string; params?: object } } = {}) {
  const db = await createTestDb();
  migrate(db);
  let n = 0;
  const repo = createRepo(db, () => `id-${++n}`, () => '2026-02-01T00:00:00.000Z', { userId: currentUserId });
  const service = createTourService(repo);
  setCurrentUserId('u0');
  const tour = service.startTour('Bandarban', 'Nirob', '2026-01-01');
  const owner = service.tourSummary(tour.id).members[0];
  const ayon = service.addMember(tour.id, 'Ayon', false, 'u1');
  const sagar = service.addMember(tour.id, 'Sagar', true, 'u2');
  const dip = service.addMember(tour.id, 'Dip', false);
  setCurrentUserId('u1');
  const waiting = service.addExpense({ tourId: tour.id, title: 'Boat', category: 'Transport', amount: 40000, payerId: ayon.id, sharedBy: [ayon.id, dip.id], date: '2026-01-03' });
  setCurrentUserId(opts.as === undefined ? 'u0' : opts.as);
  const runs = jest.fn(async () => { if (opts.offline) throw new Error('Network request failed'); });
  const runner = createSyncRunner(runs, { debounceMs: 10, pending: () => 0 });
  const route = opts.route ?? { name: 'Tour', params: { id: tour.id } };
  await render(
    <ServiceProvider value={{ db, service, runner }}>
      <AppNavigator initialState={{ routes: route.name === 'Tours' ? [{ name: 'Tours' }] : [{ name: 'Tours' }, route as never] }} />
    </ServiceProvider>,
  );
  await settle();
  return { db, service, tour, owner, ayon, sagar, dip, waiting, runs };
}

const press = async (name: string | RegExp) => {
  await fireEvent.press(screen.getByRole('button', { name }));
  await settle();
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockAnswers = {};
  mockInserts.length = 0;
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('waiting for treasurer', () => {
  it('the treasurer opens the list from Overview and approves; it then counts', async () => {
    const { service, tour, waiting, ayon, runs } = await open({ as: 'u2' });
    await press('Waiting for treasurer');
    expect(where()).toBe('Waiting');
    expect(screen.getByText('Boat')).toBeTruthy();
    await press('Approve Boat');
    expect(service.tourSummary(tour.id).expenses.map((e) => e.id)).toContain(waiting.id);
    expect(service.tourSummary(tour.id).balances[ayon.id]).toBe(20000);
    expect(runs).toHaveBeenCalled();
    expect(screen.getByText('Nothing is waiting')).toBeTruthy();
  });

  it('approving offline says "Needs internet" and changes nothing', async () => {
    const { service, tour } = await open({ as: 'u2', offline: true });
    await press('Waiting for treasurer');
    await press('Approve Boat');
    expect(screen.getByText('Needs internet. Try again when you are online.')).toBeTruthy();
    expect(service.tourSummary(tour.id).waiting.expenses).toHaveLength(1);
  });

  it('the owner rejects after confirming: the entry is deleted', async () => {
    const { service, tour } = await open();
    await press('Waiting for treasurer');
    await press('Reject Boat');
    await press('Yes, reject Boat');
    expect(service.tourSummary(tour.id).waiting.expenses).toHaveLength(0);
    expect(service.listActivity(tour.id).at(-1)).toMatchObject({ action: 'delete', entityType: 'expense' });
  });

  it('the member who logged it sees it labelled, with no approve button', async () => {
    await open({ as: 'u1' });
    await press('Waiting for treasurer');
    expect(screen.getAllByText('Waiting for treasurer').length).toBeGreaterThan(1);
    expect(screen.queryByRole('button', { name: 'Approve Boat' })).toBeNull();
  });

  it('a phone-only trip shows none of it', async () => {
    await open({ as: null });
    expect(screen.queryByRole('button', { name: 'Waiting for treasurer' })).toBeNull();
  });
});

async function openPeople(opts: Parameters<typeof open>[0] = {}) {
  const app = await open(opts);
  await act(async () => navigationRef.navigate('Tour', { id: app.tour.id, screen: 'People', params: { id: app.tour.id } }));
  await settle();
  return app;
}

describe('invites and claims on People', () => {
  it('the owner shares the general link and a personal link', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
    const { tour, dip } = await openPeople();
    await press('Invite link');
    expect(share).toHaveBeenLastCalledWith({ message: expect.stringMatching(/ghoraghuri:\/\/j\/[0-9a-f]{32}$/) });
    expect(mockInserts.at(-1)).toMatchObject({ tour_id: tour.id, member_id: null });
    expect(screen.queryByRole('button', { name: 'Invite Ayon' })).toBeNull(); // already has an account
    await press('Invite Dip');
    expect(mockInserts.at(-1)).toMatchObject({ tour_id: tour.id, member_id: dip.id });
  });

  it('the owner approves a pending claim, then syncs', async () => {
    const { dip, runs } = await (async () => {
      mockAnswers.pending_claims = [{ id: 'c1', member_id: 'id-9', username: 'rumi', display_name: 'Rumi Khan' }];
      return openPeople();
    })();
    expect(dip.id).toBe('id-9'); // ids are made in order, so the claim can name Dip before the screen opens
    expect(screen.getByText('@rumi says they are Dip')).toBeTruthy();
    await press('Approve @rumi as Dip');
    expect(mockRpc).toHaveBeenCalledWith('approve_claim', { p_claim: 'c1', p_approve: true });
    expect(runs).toHaveBeenCalled();
  });

  it('a member sees no invite or claim controls', async () => {
    await openPeople({ as: 'u1' });
    expect(screen.queryByRole('button', { name: 'Invite link' })).toBeNull();
    expect(mockRpc).not.toHaveBeenCalledWith('pending_claims', expect.anything());
  });
});

describe('search in Add person', () => {
  it('waits for 2 characters and a pause, then adds the account as a new person', async () => {
    mockAnswers.search_profiles = [{ id: 'u9', username: 'rumi', display_name: 'Rumi Khan', avatar_url: null }];
    const { service, tour } = await openPeople();
    expect(screen.getByText('Phone numbers are not verified — check with the person first.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Find someone with the app'), 'r');
    await settle();
    expect(mockRpc).not.toHaveBeenCalledWith('search_profiles', expect.anything());
    await fireEvent.changeText(screen.getByLabelText('Find someone with the app'), 'ru');
    expect(mockRpc).not.toHaveBeenCalledWith('search_profiles', expect.anything());
    await settle();
    expect(mockRpc).toHaveBeenCalledWith('search_profiles', { q: 'ru' });
    expect(mockRpc).toHaveBeenCalledTimes(2); // pending_claims, then one search
    expect(screen.getByText('@rumi')).toBeTruthy();
    await press('Add Rumi Khan');
    const rumi = service.tourSummary(tour.id).members.find((m) => m.name === 'Rumi Khan')!;
    expect(service.access(tour.id).accounts[rumi.id]).toBe('u9');
  });

  it('links an account straight to a name, with no extra person on the way', async () => {
    mockAnswers.search_profiles = [{ id: 'u9', username: 'rumi', display_name: 'Rumi Khan', avatar_url: null }];
    const { dip, runs, service, tour } = await openPeople();
    const before = service.tourSummary(tour.id).members.length;
    await fireEvent.changeText(screen.getByLabelText('Find someone with the app'), 'rumi');
    await settle();
    await press('Link Rumi Khan to a name');
    await press('Link Rumi Khan to Dip');
    expect(mockRpc.mock.calls.find(([fn]) => fn === 'link_member')![1]).toEqual({ p_member: dip.id, p_user: 'u9' });
    expect(mockRpc.mock.calls.some(([fn]) => fn === 'merge_members')).toBe(false);
    expect(service.tourSummary(tour.id).members.length).toBe(before);
    expect(runs.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('an account already in the trip offers Merge into one instead of a second row', async () => {
    mockAnswers.search_profiles = [{ id: 'u1', username: 'ayon', display_name: 'Ayon Vai', avatar_url: null }];
    const { ayon, dip } = await openPeople();
    await fireEvent.changeText(screen.getByLabelText('Find someone with the app'), 'ayon');
    await settle();
    expect(screen.getByText('Already in this trip as Ayon')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add Ayon Vai' })).toBeNull();
    await press('Link Ayon Vai to a name');
    await press('Link Ayon Vai to Dip');
    expect(screen.getByText(/Dip becomes part of Ayon/)).toBeTruthy();
    await press('Yes, merge');
    expect(mockRpc).toHaveBeenCalledWith('merge_members', { p_keep: ayon.id, p_drop: dip.id });
  });
});

describe('Merge into one on a person', () => {
  it('picks the other row, says what will happen, merges online and syncs', async () => {
    const app = await open();
    await act(async () => navigationRef.navigate('Person', { id: app.tour.id, memberId: app.dip.id }));
    await settle();
    await press('Merge into one');
    await press('Same person as Ayon');
    expect(screen.getByText(/Ayon becomes part of Dip/)).toBeTruthy();
    expect(mockRpc).not.toHaveBeenCalledWith('merge_members', expect.anything());
    await press('Yes, merge');
    expect(mockRpc).toHaveBeenCalledWith('merge_members', { p_keep: app.dip.id, p_drop: app.ayon.id });
    expect(app.runs.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('offline it says "Needs internet" and merges nothing', async () => {
    const app = await open({ offline: true });
    await act(async () => navigationRef.navigate('Person', { id: app.tour.id, memberId: app.dip.id }));
    await settle();
    await press('Merge into one');
    await press('Same person as Ayon');
    await press('Yes, merge');
    expect(screen.getByText('Needs internet. Try again when you are online.')).toBeTruthy();
    expect(mockRpc).not.toHaveBeenCalledWith('merge_members', expect.anything());
  });

  it('is not offered to a member', async () => {
    const app = await open({ as: 'u1' });
    await act(async () => navigationRef.navigate('Person', { id: app.tour.id, memberId: app.dip.id }));
    await settle();
    expect(screen.queryByRole('button', { name: 'Merge into one' })).toBeNull();
  });
});

describe('opening an invite link', () => {
  const token = 'b'.repeat(32);
  it('asks "Which one is you?" and asks the owner for the picked name', async () => {
    mockAnswers.invite_view = { kind: 'general', tour: { name: 'Cox' }, unlinked: [{ id: 'm7', name: 'Dip' }] };
    mockAnswers.join_tour = 'claimed';
    await open({ as: 'u5', route: { name: 'Join', params: { token } } });
    expect(screen.getByText('Which one is you?')).toBeTruthy();
    expect(screen.getByRole('button', { name: "I'm not on the list" })).toBeTruthy();
    await press('I am Dip');
    expect(mockRpc).toHaveBeenCalledWith('join_tour', { p_token: token, p_member: 'm7' });
    expect(screen.getByText('Asked the owner of Cox. You will see the trip once they say yes.')).toBeTruthy();
  });

  it('"I\'m not on the list" joins at once and syncs', async () => {
    mockAnswers.invite_view = { kind: 'general', tour: { name: 'Cox' }, unlinked: [] };
    mockAnswers.join_tour = 'joined';
    const { runs } = await open({ as: 'u5', route: { name: 'Join', params: { token } } });
    await press("I'm not on the list");
    expect(mockRpc).toHaveBeenCalledWith('join_tour', { p_token: token, p_member: null });
    expect(screen.getByText('You are in Cox. It is on your phone now.')).toBeTruthy();
    expect(runs).toHaveBeenCalled();
    await press('Go to my trips');
    expect(where()).toBe('Tours');
  });

  it('a malformed token never reaches the server', async () => {
    await open({ as: 'u5', route: { name: 'Join', params: { token: 'short' } } });
    expect(screen.getByText('This link does not look right. Ask for a new one.')).toBeTruthy();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('signed out, it asks to sign in first', async () => {
    await open({ as: null, route: { name: 'Join', params: { token } } });
    await press('Sign in');
    expect(where()).toBe('Account');
  });
});

it('How it works opens from Tours', async () => {
  await open({ route: { name: 'Tours' } });
  await press('How it works');
  expect(where()).toBe('HowItWorks');
  expect(screen.getByText('Who can edit what?')).toBeTruthy();
});
