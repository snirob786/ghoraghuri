import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import { createTourService } from '../../src/services/tourService';
import { createTestDb } from '../helpers/testDb';

// Every write is marked for upload and stamped with the signed-in account (null when signed out).
async function setup(user: string | null) {
  const db = await createTestDb();
  migrate(db);
  let n = 0;
  let me = user;
  const writes = jest.fn();
  const repo = createRepo(db, () => `id-${++n}`, () => 'now', { userId: () => me, onWrite: writes });
  const service = createTourService(repo);
  return { db, repo, service, writes, signIn: (u: string | null) => { me = u; } };
}

const row = (db: Awaited<ReturnType<typeof setup>>['db'], table: string, id: string) =>
  db.all<Record<string, unknown>>(`SELECT * FROM ${table} WHERE id = ?`, [id])[0];

it('marks new rows dirty and stamps who wrote them', async () => {
  const { db, service, writes } = await setup('u1');
  const tour = service.startTour('Sajek', 'Nirob', '2026-01-01');
  const owner = service.tourSummary(tour.id).members[0];
  expect(row(db, 'tours', tour.id)).toMatchObject({ dirty: 1, createdBy: 'u1', updatedBy: 'u1', cloud: 1 });
  expect(row(db, 'members', owner.id)).toMatchObject({ dirty: 1, createdBy: 'u1', userId: 'u1' });
  expect(db.all('SELECT DISTINCT dirty, actorUserId FROM activity')).toEqual([{ dirty: 1, actorUserId: 'u1' }]);
  expect(writes).toHaveBeenCalled();
});

it('signed out: a new tour stays on the phone and nobody is stamped', async () => {
  const { db, service } = await setup(null);
  const tour = service.startTour('Sajek', 'Nirob', '2026-01-01');
  expect(row(db, 'tours', tour.id)).toMatchObject({ dirty: 1, createdBy: null, cloud: 0 });
  expect(service.tourSummary(tour.id).members[0]).not.toHaveProperty('userId');
  expect(db.all('SELECT userId FROM members')).toEqual([{ userId: null }]);
});

it('edits and deletes mark the row dirty again and keep the creator', async () => {
  const { db, repo, service, signIn } = await setup('u1');
  const tour = service.startTour('Sajek', 'Nirob', '2026-01-01');
  const [a] = service.tourSummary(tour.id).members;
  const e = service.addExpense({ tourId: tour.id, title: 'Jeep', category: 'Transport', amount: 1000, payerId: a.id, sharedBy: [a.id], date: '2026-01-02' });
  db.run('UPDATE expenses SET dirty = 0');
  signIn('u2');
  service.updateExpense(e.id, { tourId: tour.id, title: 'Jeep ride', category: 'Transport', amount: 1000, payerId: a.id, sharedBy: [a.id], date: '2026-01-02' });
  expect(row(db, 'expenses', e.id)).toMatchObject({ dirty: 1, createdBy: 'u1', updatedBy: 'u2' });
  db.run('UPDATE expenses SET dirty = 0');
  repo.deleteExpense(e.id);
  expect(row(db, 'expenses', e.id)).toMatchObject({ dirty: 1, updatedBy: 'u2' });
});

it('a personal money change is tracked apart from the person, so a member can send it alone', async () => {
  const { db, service } = await setup('u1');
  const tour = service.startTour('Sajek', 'Nirob', '2026-01-01');
  const [a] = service.tourSummary(tour.id).members;
  db.run('UPDATE members SET dirty = 0, fundDirty = 0');
  service.setPersonalFund(tour.id, a.id, 5000);
  expect(row(db, 'members', a.id)).toMatchObject({ dirty: 0, fundDirty: 1 });
  service.renameMember(tour.id, a.id, 'Nirob vai');
  expect(row(db, 'members', a.id)).toMatchObject({ dirty: 1, fundDirty: 1 });
});

it('deleting a tour marks the tour and everything in it dirty', async () => {
  const { db, service } = await setup('u1');
  const tour = service.startTour('Sajek', 'Nirob', '2026-01-01');
  db.run('UPDATE tours SET dirty = 0');
  db.run('UPDATE members SET dirty = 0');
  service.deleteTour(tour.id);
  expect(row(db, 'tours', tour.id)).toMatchObject({ dirty: 1 });
  expect(db.all('SELECT dirty FROM members')).toEqual([{ dirty: 1 }]);
});
