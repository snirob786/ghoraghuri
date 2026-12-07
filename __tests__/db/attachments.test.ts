import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import type { Db } from '../../src/db/db';
import { createTestDb } from '../helpers/testDb';

function setup(db: Db) {
  let n = 0;
  let t = 0;
  const repo = createRepo(db, () => `id-${++n}`, () => `2026-02-01T00:00:${String(t++).padStart(2, '0')}.000Z`);
  const tour = repo.createTour({ name: 'Sajek', startDate: '2026-01-10', endDate: null, ownerMemberId: 'o' });
  const a = repo.addMember({ tourId: tour.id, name: 'Nirob', isPotHolder: true, isOwner: true, removed: false });
  const b = repo.addMember({ tourId: tour.id, name: 'Ayon', isPotHolder: false, isOwner: false, removed: false });
  return { repo, tour, a, b };
}

describe('attachments and notes', () => {
  let db: Db;
  beforeEach(async () => {
    db = await createTestDb();
    migrate(db);
  });

  it('stores and lists attachments in order', () => {
    const { repo, tour, a } = setup(db);
    for (const file of ['x.jpg', 'y.jpg', 'z.jpg']) repo.addAttachment({ tourId: tour.id, ownerType: 'member', ownerId: a.id, file });
    const list = repo.listAttachments('member', a.id);
    expect(list.map((x) => x.file)).toEqual(['x.jpg', 'y.jpg', 'z.jpg']);
    expect(list.map((x) => x.position)).toEqual([0, 1, 2]);
    expect(repo.listTourAttachments(tour.id)).toHaveLength(3);
  });

  it('removeAttachment deletes only that row', () => {
    const { repo, tour, a } = setup(db);
    const first = repo.addAttachment({ tourId: tour.id, ownerType: 'member', ownerId: a.id, file: 'x.jpg' });
    repo.addAttachment({ tourId: tour.id, ownerType: 'member', ownerId: a.id, file: 'y.jpg' });
    repo.removeAttachment(first.id);
    expect(repo.listAttachments('member', a.id).map((x) => x.file)).toEqual(['y.jpg']);
  });

  it('expense note round-trips through saveExpense and survives an edit', () => {
    const { repo, tour, a } = setup(db);
    const e = repo.saveExpense({
      tourId: tour.id, title: 'Jeep', category: 'Transport', amount: 1000, payerId: a.id, shares: { [a.id]: 1000 }, date: '2026-01-11', note: 'bought at Sajek market',
    });
    expect(repo.getExpense(e.id)?.note).toBe('bought at Sajek market');
    repo.saveExpense({ ...e, title: 'Jeep 2', note: 'changed' });
    expect(repo.listExpenses(tour.id)[0].note).toBe('changed');
  });

  it('member note round-trips', () => {
    const { repo, tour } = setup(db);
    const m = repo.addMember({ tourId: tour.id, name: 'Rafi', isPotHolder: false, isOwner: false, removed: false, note: 'cousin' });
    expect(repo.listMembers(tour.id).find((x) => x.id === m.id)?.note).toBe('cousin');
    repo.updateMember({ ...m, note: 'friend' });
    expect(repo.listMembers(tour.id).find((x) => x.id === m.id)?.note).toBe('friend');
  });

  it('updateTransferNote changes only the note and logs an edit', () => {
    const { repo, tour, a, b } = setup(db);
    const t = repo.saveTransfer({ tourId: tour.id, fromId: b.id, toId: a.id, amount: 500, kind: 'payment', date: '2026-01-12', note: '' });
    const out = repo.updateTransferNote(t.id, 'paid by bKash');
    expect(out.note).toBe('paid by bKash');
    expect(out.amount).toBe(500);
    expect(repo.listActivity(tour.id).filter((x) => x.entityType === 'transfer').map((x) => x.action)).toEqual(['create', 'edit']);
  });
});
