import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import { pendingCount, syncNow, type SyncClient } from '../../src/cloud/sync';
import { createTourService } from '../../src/services/tourService';
import { createTestDb } from '../helpers/testDb';

type Row = Record<string, unknown>;
type PushItem = { t: string; base: string | null; row: Row };

/** A scripted server: records what the phone sends, answers pushes with `onPush` and pulls with `pulls`. */
function fakeServer() {
  const pushes: PushItem[][] = [];
  const pullArgs: Row[] = [];
  let onPush = (items: PushItem[]): { t: string; id: string; ok: boolean; row: Row | null }[] => items.map((i) => ({ t: i.t, id: (i.row.id ?? i.row.member_id) as string, ok: true, row: { ...i.row, server_updated_at: 'v1' } }));
  const pulls: Row[] = [];
  const client: SyncClient = {
    rpc: async (fn, args) => {
      if (fn === 'sync_push') {
        pushes.push(args.p_rows as PushItem[]);
        return { data: onPush(args.p_rows as PushItem[]), error: null };
      }
      pullArgs.push(args.p_cursors as Row);
      const empty = { tours: [], members: [], personal_funds: [], expenses: [], transfers: [], activity: [], cursors: {} };
      return { data: { ...empty, ...(pulls.shift() ?? {}) }, error: null };
    },
  };
  return { client, pushes, pullArgs, pulls, answer: (f: typeof onPush) => { onPush = f; } };
}

async function phone() {
  const db = await createTestDb();
  migrate(db);
  let n = 0;
  const repo = createRepo(db, () => `id-${++n}`, () => '2026-01-01T00:00:00.000Z', { userId: () => 'u1' });
  const service = createTourService(repo);
  const tour = service.startTour('Sajek', 'Nirob', '2026-01-01');
  const owner = service.tourSummary(tour.id).members[0];
  const ayon = service.addMember(tour.id, 'Ayon', false);
  return { db, repo, service, tour, owner, ayon };
}
const expenseInput = (tourId: string, payerId: string, sharedBy: string[], extra = {}) => ({
  tourId, title: 'Jeep', category: 'Transport', amount: 1000, payerId, sharedBy, date: '2026-01-02', ...extra,
});
const NOW = Date.parse('2026-11-24T00:00:00Z');
const cloudExpense = (over: Row) => ({
  id: 'e9', tour_id: 'id-1', title: 'Boat', category: 'Transport', amount: 4000, payer_id: 'id-2', shares: { 'id-2': 4000 },
  personal_of: null, date: '2026-01-03', status: 'approved', created_by: 'u2', updated_by: 'u2', updated_at: 'x', deleted_at: null,
  server_updated_at: '2026-11-23T10:00:00.000001+00:00', ...over,
});

describe('push', () => {
  it('sends the dirty rows of cloud trips in snake_case, parents first, and nothing from phone-only trips', async () => {
    const { db, service, tour, owner } = await phone();
    const local = service.startTour('Old trip', 'Nirob', '2025-01-01');
    db.run('UPDATE tours SET cloud = 0 WHERE id = ?', [local.id]);
    service.addExpense(expenseInput(tour.id, owner.id, [owner.id]));
    const server = fakeServer();
    await syncNow(db, server.client, () => NOW);
    const sent = server.pushes[0];
    expect(sent.map((i) => i.t)).toEqual(['tours', 'members', 'members', 'expenses', 'activity', 'activity', 'activity', 'activity']);
    expect(sent.every((i) => i.row.tour_id === tour.id || i.row.id === tour.id)).toBe(true);
    expect(sent[0]).toEqual({ t: 'tours', base: null, row: expect.objectContaining({ id: tour.id, start_date: '2026-01-01', owner_member_id: owner.id, deleted_at: null }) });
    expect(sent[1].row).toEqual(expect.objectContaining({ is_owner: true, is_pot_holder: false, user_id: 'u1' }));
    expect(sent[3].row).toEqual(expect.objectContaining({ payer_id: owner.id, shares: { [owner.id]: 1000 }, status: 'approved' }));
  });

  it('accepted rows are clean and remember the server version they are now based on', async () => {
    const { db, service, tour, owner } = await phone();
    const e = service.addExpense(expenseInput(tour.id, owner.id, [owner.id]));
    const server = fakeServer();
    await syncNow(db, server.client, () => NOW);
    expect(pendingCount(db)).toBe(0);
    service.updateExpense(e.id, expenseInput(tour.id, owner.id, [owner.id], { title: 'Jeep ride' }));
    expect(pendingCount(db)).toBe(2); // the expense and its log entry
    await syncNow(db, server.client, () => NOW);
    expect(server.pushes[1].find((i) => i.t === 'expenses')).toEqual(expect.objectContaining({ base: 'v1' }));
  });

  it('a refused row is replaced by the server copy', async () => {
    const { db, service, tour, owner } = await phone();
    const e = service.addExpense(expenseInput(tour.id, owner.id, [owner.id]));
    const server = fakeServer();
    server.answer((items) => items.map((i) => (i.t === 'expenses'
      ? { t: i.t, id: e.id, ok: false, row: { ...i.row, title: 'Jeep (server)', amount: 999, shares: { [owner.id]: 999 }, server_updated_at: 'v7' } }
      : { t: i.t, id: (i.row.id ?? i.row.member_id) as string, ok: true, row: { ...i.row, server_updated_at: 'v1' } })));
    await syncNow(db, server.client, () => NOW);
    expect(service.tourSummary(tour.id).expenses.map((x) => [x.title, x.amount])).toEqual([['Jeep (server)', 999]]);
    expect(pendingCount(db)).toBe(0);
  });

  it('a refused new row the server does not have is taken off the phone', async () => {
    const { db, service, tour, owner } = await phone();
    service.addExpense(expenseInput(tour.id, owner.id, [owner.id]));
    const server = fakeServer();
    server.answer((items) => items.map((i) => ({ t: i.t, id: (i.row.id ?? i.row.member_id) as string, ok: i.t !== 'expenses', row: i.t === 'expenses' ? null : { ...i.row, server_updated_at: 'v1' } })));
    await syncNow(db, server.client, () => NOW);
    expect(service.tourSummary(tour.id).expenses).toEqual([]);
    expect(pendingCount(db)).toBe(0);
  });

  it('a failed upload keeps every change waiting', async () => {
    const { db } = await phone();
    const before = pendingCount(db);
    const client: SyncClient = { rpc: async () => ({ data: null, error: { message: 'offline' } }) };
    await expect(syncNow(db, client, () => NOW)).rejects.toThrow('offline');
    expect(pendingCount(db)).toBe(before);
  });

  it('personal money goes up as its own row', async () => {
    const { db, service, tour, ayon } = await phone();
    const server = fakeServer();
    await syncNow(db, server.client, () => NOW);
    service.setPersonalFund(tour.id, ayon.id, 5000);
    await syncNow(db, server.client, () => NOW);
    expect(server.pushes[1].map((i) => i.t)).toEqual(['personal_funds', 'activity']);
    expect(server.pushes[1][0].row).toEqual(expect.objectContaining({ member_id: ayon.id, tour_id: tour.id, amount: 5000 }));
  });

  it('log entries about personal money are marked private, and others do not carry anyone’s personal money', async () => {
    const { db, service, tour, owner, ayon } = await phone();
    const server = fakeServer();
    await syncNow(db, server.client, () => NOW);
    service.setPersonalFund(tour.id, ayon.id, 5000);
    service.addExpense(expenseInput(tour.id, ayon.id, [], { personal: true }));
    service.renameMember(tour.id, ayon.id, 'Ayon vai');
    service.addExpense(expenseInput(tour.id, owner.id, [owner.id]));
    await syncNow(db, server.client, () => NOW);
    const logs = server.pushes[1].filter((i) => i.t === 'activity').map((i) => i.row);
    expect(logs.map((l) => l.personal_of)).toEqual([ayon.id, ayon.id, null, null]);
    expect(JSON.parse(logs[2].new_value as string).personalFund).toBe(0);
    expect(JSON.parse(logs[2].old_value as string).personalFund).toBe(0);
  });
});

describe('pull', () => {
  it('applies new and deleted rows from the server, keeps local edits that wait to upload', async () => {
    const { db, service, tour, owner } = await phone();
    const mine = service.addExpense(expenseInput(tour.id, owner.id, [owner.id]));
    const server = fakeServer();
    await syncNow(db, server.client, () => NOW);
    service.updateExpense(mine.id, expenseInput(tour.id, owner.id, [owner.id], { title: 'Mine, not yet sent' }));
    server.pulls.push({
      expenses: [
        cloudExpense({ id: 'e9', payer_id: owner.id, shares: { [owner.id]: 4000 } }),
        cloudExpense({ id: mine.id, title: 'Older server copy', payer_id: owner.id, shares: { [owner.id]: 1000 } }),
      ],
    });
    await syncNow(db, server.client, () => NOW);
    expect(service.tourSummary(tour.id).expenses.map((e) => e.title).sort()).toEqual(['Boat', 'Mine, not yet sent']);
    expect(server.pushes[1].find((i) => i.t === 'expenses')!.row.title).toBe('Mine, not yet sent');
    server.pulls.push({ expenses: [cloudExpense({ id: 'e9', payer_id: owner.id, shares: { [owner.id]: 4000 }, deleted_at: '2026-11-23' })] });
    await syncNow(db, server.client, () => NOW);
    expect(service.tourSummary(tour.id).expenses.map((e) => e.title)).toEqual(['Mine, not yet sent']);
  });

  it('an edit made while the upload is on its way stays waiting', async () => {
    const { db, service, tour, owner } = await phone();
    const e = service.addExpense(expenseInput(tour.id, owner.id, [owner.id]));
    const server = fakeServer();
    server.answer((items) => {
      service.updateExpense(e.id, expenseInput(tour.id, owner.id, [owner.id], { title: 'Typed during upload' }));
      return items.map((i) => ({ t: i.t, id: (i.row.id ?? i.row.member_id) as string, ok: true, row: { ...i.row, server_updated_at: 'v1' } }));
    });
    await syncNow(db, server.client, () => NOW);
    expect(service.tourSummary(tour.id).expenses[0].title).toBe('Typed during upload');
    expect(db.all('SELECT dirty, serverVersion FROM expenses')).toEqual([{ dirty: 1, serverVersion: 'v1' }]);
  });

  it('a wrong phone clock still pulls: the cursor is the server’s time, never the phone’s', async () => {
    const { db, tour } = await phone();
    const server = fakeServer();
    server.pulls.push({ cursors: { [tour.id]: '2026-11-23T10:00:00.000001+00:00' } });
    const year2001 = () => Date.parse('2001-01-01T00:00:00Z');
    await syncNow(db, server.client, year2001);
    await syncNow(db, server.client, year2001);
    expect(server.pullArgs[1]).toEqual({ [tour.id]: '2026-11-23T10:00:00.000001+00:00' });
  });

  it('a trip I was added to on another phone comes down whole and counts as a cloud trip', async () => {
    const { db, service } = await phone();
    const server = fakeServer();
    server.pulls.push({
      tours: [{ id: 'T2', name: 'Sylhet', start_date: '2026-02-01', end_date: null, owner_member_id: 'M1', updated_at: 'x', deleted_at: null, created_by: 'u2', updated_by: 'u2', server_updated_at: 's' }],
      members: [
        { id: 'M1', tour_id: 'T2', name: 'Rafi', is_pot_holder: true, is_owner: true, removed: false, user_id: 'u2', merged_into: null, updated_at: 'x', deleted_at: null, server_updated_at: 's' },
        { id: 'M2', tour_id: 'T2', name: 'Nirob', is_pot_holder: false, is_owner: false, removed: false, user_id: 'u1', merged_into: null, updated_at: 'x', deleted_at: null, server_updated_at: 's' },
      ],
      personal_funds: [{ member_id: 'M2', tour_id: 'T2', amount: 7000, updated_at: 'x', server_updated_at: 's' }],
      expenses: [cloudExpense({ id: 'E1', tour_id: 'T2', payer_id: 'M1', shares: { M1: 2000, M2: 2000 } })],
      activity: [{ id: 'A1', tour_id: 'T2', action: 'create', entity_type: 'expense', entity_id: 'E1', old_value: null, new_value: '{}', at: 'x', personal_of: null, actor_user_id: 'u2', server_updated_at: 's' }],
    });
    await syncNow(db, server.client, () => NOW);
    const s = service.tourSummary('T2');
    expect(s.balances).toEqual({ M1: 2000, M2: -2000 });
    expect(s.personal.M2.fund).toBe(7000);
    expect(service.listActivity('T2')).toHaveLength(1);
    expect(db.all('SELECT cloud, dirty FROM tours WHERE id = ?', ['T2'])).toEqual([{ cloud: 1, dirty: 0 }]);
    expect(pendingCount(db)).toBe(0);
  });

  it('a person merged on the server: changes waiting on the phone move to the kept person', async () => {
    const { db, service, tour, owner, ayon } = await phone();
    const server = fakeServer();
    await syncNow(db, server.client, () => NOW);
    const e = service.addExpense(expenseInput(tour.id, ayon.id, [owner.id, ayon.id]));
    server.pulls.push({
      members: [
        { id: 'K', tour_id: tour.id, name: 'Ayon vai', is_pot_holder: false, is_owner: false, removed: false, user_id: 'u3', merged_into: null, updated_at: 'x', deleted_at: null, server_updated_at: 's' },
        { id: ayon.id, tour_id: tour.id, name: 'Ayon', is_pot_holder: false, is_owner: false, removed: false, user_id: null, merged_into: 'K', updated_at: 'x', deleted_at: 'x', server_updated_at: 's' },
      ],
    });
    await syncNow(db, server.client, () => NOW);
    const saved = service.tourSummary(tour.id).expenses.find((x) => x.id === e.id)!;
    expect(saved.payerId).toBe('K');
    expect(saved.shares).toEqual({ [owner.id]: 500, K: 500 });
    expect(server.pushes.at(-1)!.find((i) => i.t === 'expenses')!.row).toEqual(expect.objectContaining({ payer_id: 'K' }));
  });

  it('a person merged on the server: their advance payments move to the kept person', async () => {
    const { db, service, tour, owner, ayon } = await phone();
    const server = fakeServer();
    await syncNow(db, server.client, () => NOW);
    const e = service.addExpense({
      tourId: tour.id, title: 'Hotel', category: 'Stay', amount: 1000, sharedBy: [owner.id, ayon.id], date: '2026-01-02',
      payments: [{ payerId: ayon.id, amount: 400, date: '2026-01-02', kind: 'advance' }],
    });
    server.pulls.push({
      members: [
        { id: 'K', tour_id: tour.id, name: 'Ayon vai', is_pot_holder: false, is_owner: false, removed: false, user_id: 'u3', merged_into: null, updated_at: 'x', deleted_at: null, server_updated_at: 's' },
        { id: ayon.id, tour_id: tour.id, name: 'Ayon', is_pot_holder: false, is_owner: false, removed: false, user_id: null, merged_into: 'K', updated_at: 'x', deleted_at: 'x', server_updated_at: 's' },
      ],
    });
    await syncNow(db, server.client, () => NOW);
    const saved = service.tourSummary(tour.id).expenses.find((x) => x.id === e.id)!;
    expect(saved.payments).toEqual([{ payerId: 'K', amount: 400, date: '2026-01-02', kind: 'advance' }]);
    expect(server.pushes.at(-1)!.find((i) => i.t === 'expenses')!.row).toEqual(
      expect.objectContaining({ payments: [{ payerId: 'K', amount: 400, date: '2026-01-02', kind: 'advance' }] }),
    );
  });

  it('after more than 180 days away the phone downloads its trips in full and drops rows the server no longer has', async () => {
    const { db, service, tour, owner } = await phone();
    service.addExpense(expenseInput(tour.id, owner.id, [owner.id]));
    const server = fakeServer();
    server.pulls.push({ cursors: { [tour.id]: 'c1' } });
    await syncNow(db, server.client, () => NOW);
    await syncNow(db, server.client, () => NOW + 10 * 86400e3);
    expect(server.pullArgs[1]).toEqual({ [tour.id]: 'c1' });
    // Long gap: the server has cleaned up the old expense since; the full download no longer lists it.
    const t = db.all<Row>('SELECT * FROM tours WHERE id = ?', [tour.id])[0];
    const members = service.tourSummary(tour.id).members;
    server.pulls.push({
      tours: [{ id: tour.id, name: t.name, start_date: t.startDate, end_date: null, owner_member_id: owner.id, updated_at: 'x', deleted_at: null, server_updated_at: 's' }],
      members: members.map((m) => ({ id: m.id, tour_id: tour.id, name: m.name, is_pot_holder: m.isPotHolder, is_owner: m.isOwner, removed: false, user_id: null, merged_into: null, updated_at: 'x', deleted_at: null, server_updated_at: 's' })),
    });
    await syncNow(db, server.client, () => NOW + 200 * 86400e3);
    expect(server.pullArgs[2]).toEqual({});
    expect(service.tourSummary(tour.id).expenses).toEqual([]);
    expect(service.tourSummary(tour.id).members).toHaveLength(2);
  });
});
