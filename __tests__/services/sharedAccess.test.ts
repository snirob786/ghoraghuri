import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import { createTourService } from '../../src/services/tourService';
import { createTestDb } from '../helpers/testDb';

// A cloud trip owned by u0, with Ayon (u1, plain member), Sagar (u2, treasurer) and Dip (name only).
async function trip() {
  const db = await createTestDb();
  migrate(db);
  let who: string | null = 'u0';
  let n = 0;
  const repo = createRepo(db, () => `id-${++n}`, () => '2026-02-01T00:00:00.000Z', { userId: () => who });
  const service = createTourService(repo);
  const tour = service.startTour('Bandarban', 'Nirob', '2026-01-01');
  const owner = service.tourSummary(tour.id).members[0];
  const ayon = repo.addMember({ tourId: tour.id, name: 'Ayon', isPotHolder: false, isOwner: false, removed: false, userId: 'u1' });
  const sagar = repo.addMember({ tourId: tour.id, name: 'Sagar', isPotHolder: true, isOwner: false, removed: false, userId: 'u2' });
  const dip = service.addMember(tour.id, 'Dip', false);
  const as = (u: string | null) => { who = u; };
  return { db, repo, service, tour, owner, ayon, sagar, dip, as };
}

const boat = (tourId: string, a: string, b: string) => ({
  tourId, title: 'Boat', category: 'Transport', amount: 40000, payerId: a, sharedBy: [a, b], date: '2026-01-03',
});

describe('who may do what on a shared trip', () => {
  it('knows the owner, who runs the money and which names have an account', async () => {
    const { service, tour, owner, ayon, sagar, as } = await trip();
    expect(service.access(tour.id)).toEqual({ cloud: true, isOwner: true, runsMoney: true, accounts: { [owner.id]: 'u0', [ayon.id]: 'u1', [sagar.id]: 'u2' } });
    as('u2');
    expect(service.access(tour.id)).toMatchObject({ cloud: true, isOwner: false, runsMoney: true });
    as('u1');
    expect(service.access(tour.id)).toMatchObject({ cloud: true, isOwner: false, runsMoney: false });
    as(null);
    expect(service.access(tour.id)).toMatchObject({ cloud: false, isOwner: false, runsMoney: false });
  });

  it('a member sees only their own waiting entries; the treasurer sees all', async () => {
    const { service, tour, ayon, dip, sagar, as } = await trip();
    as('u1');
    const mine = service.addExpense(boat(tour.id, ayon.id, dip.id));
    as('u3'); // a member row for u3 does not exist: still counts as a plain member writing
    const other = service.recordContribution(tour.id, dip.id, sagar.id, 5000, '2026-01-03');
    as('u1');
    expect(service.waitingEntries(tour.id).expenses.map((e) => e.id)).toEqual([mine.id]);
    expect(service.waitingEntries(tour.id).transfers).toEqual([]);
    as('u2');
    expect(service.waitingEntries(tour.id).expenses.map((e) => e.id)).toEqual([mine.id]);
    expect(service.waitingEntries(tour.id).transfers.map((t) => t.id)).toEqual([other.id]);
  });

  it('approving makes an entry count, and is logged', async () => {
    const { service, tour, ayon, dip, as } = await trip();
    as('u1');
    const e = service.addExpense(boat(tour.id, ayon.id, dip.id));
    as('u2');
    service.approveEntry('expense', e.id);
    const s = service.tourSummary(tour.id);
    expect(s.waiting.expenses).toEqual([]);
    expect(s.expenses.map((x) => x.id)).toContain(e.id);
    expect(s.balances[ayon.id]).toBe(20000);
    const last = service.listActivity(tour.id).at(-1)!;
    expect(last).toMatchObject({ action: 'edit', entityType: 'expense', entityId: e.id });
    expect(JSON.parse(last.newValue!).status).toBe('approved');
  });

  it('rejecting deletes the entry, and is logged', async () => {
    const { service, tour, dip, sagar, as } = await trip();
    as('u1');
    const t = service.recordContribution(tour.id, dip.id, sagar.id, 5000, '2026-01-03');
    as('u0');
    service.rejectEntry('transfer', t.id);
    expect(service.tourSummary(tour.id).waiting.transfers).toEqual([]);
    expect(service.listActivity(tour.id).at(-1)).toMatchObject({ action: 'delete', entityType: 'transfer', entityId: t.id });
  });

  it('a plain member cannot approve or reject', async () => {
    const { service, tour, ayon, dip, as } = await trip();
    as('u1');
    const e = service.addExpense(boat(tour.id, ayon.id, dip.id));
    expect(() => service.approveEntry('expense', e.id)).toThrow('Only a treasurer or the owner can do this.');
    expect(() => service.rejectEntry('expense', e.id)).toThrow('Only a treasurer or the owner can do this.');
    expect(service.tourSummary(tour.id).waiting.expenses).toHaveLength(1);
  });

  it('adding a person with an account links the new row to it', async () => {
    const { service, tour } = await trip();
    const m = service.addMember(tour.id, 'Rumi', false, 'u9');
    expect(service.access(tour.id).accounts[m.id]).toBe('u9');
    expect(Object.keys(m)).not.toContain('userId');
  });
});
