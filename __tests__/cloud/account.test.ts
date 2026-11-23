import { adoptAccount, checkUsername, forgetCloudTrips, localTripCount, saveUsername, suggestUsername, uploadLocalTrips } from '../../src/cloud/account';
import { pendingCount } from '../../src/cloud/sync';
import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import { createTourService } from '../../src/services/tourService';
import { createTestDb } from '../helpers/testDb';

async function phoneWithTrips() {
  const db = await createTestDb();
  migrate(db);
  let n = 0;
  let me: string | null = null;
  const service = createTourService(createRepo(db, () => `id-${++n}`, () => 'now', { userId: () => me }));
  const a = service.startTour('Sajek', 'Nirob', '2026-01-01');
  const b = service.startTour('Sylhet', 'Nirob', '2026-02-01');
  const gone = service.startTour('Deleted', 'Nirob', '2026-03-01');
  service.deleteTour(gone.id);
  const ayon = service.addMember(a.id, 'Ayon', false);
  service.setPersonalFund(a.id, ayon.id, 5000);
  const owner = service.tourSummary(a.id).members[0];
  service.addExpense({ tourId: a.id, title: 'Jeep', category: 'Transport', amount: 1000, payerId: owner.id, sharedBy: [owner.id, ayon.id], date: '2026-01-02' });
  return { db, service, a, b, owner, ayon, signIn: (u: string) => { me = u; } };
}

describe('first sign-in upload', () => {
  it('counts the live trips that are only on this phone', async () => {
    const { db } = await phoneWithTrips();
    expect(localTripCount(db)).toBe(2);
  });

  it('links each trip’s owner to the account and marks everything for upload', async () => {
    const { db, a, b, owner } = await phoneWithTrips();
    expect(pendingCount(db)).toBe(0);
    uploadLocalTrips(db, 'u1');
    expect(localTripCount(db)).toBe(0);
    expect(db.all('SELECT userId FROM members WHERE id = ?', [owner.id])).toEqual([{ userId: 'u1' }]);
    expect(db.all('SELECT userId FROM members WHERE isOwner = 1 AND tourId = ?', [b.id])).toEqual([{ userId: 'u1' }]);
    expect(db.all('SELECT userId FROM members WHERE isOwner = 0')).toEqual([{ userId: null }]);
    // 2 tours, 3 people, 1 expense, Ayon's personal money and every log entry of the two trips.
    const logs = db.all<{ n: number }>('SELECT COUNT(*) AS n FROM activity WHERE tourId IN (?, ?)', [a.id, b.id])[0].n;
    expect(pendingCount(db)).toBe(2 + 3 + 1 + 1 + logs);
  });

  it('a deleted trip is not uploaded', async () => {
    const { db } = await phoneWithTrips();
    uploadLocalTrips(db, 'u1');
    expect(db.all('SELECT name FROM tours WHERE cloud = 0')).toEqual([{ name: 'Deleted' }]);
  });
});

describe('sign out', () => {
  it('removes cloud trips from the phone and keeps the ones only on this phone', async () => {
    const { db, service, a } = await phoneWithTrips();
    db.run('UPDATE tours SET cloud = 1 WHERE id = ?', [a.id]);
    db.run("INSERT INTO sync_state (key, value) VALUES ('cursor:x', 'c'), ('lastPullAt', 'n')");
    forgetCloudTrips(db);
    expect(service.listTours().map((t) => t.name)).toEqual(['Sylhet']);
    for (const t of ['members', 'expenses', 'activity']) expect(db.all(`SELECT 1 FROM ${t} WHERE tourId = ?`, [a.id])).toEqual([]);
    expect(db.all('SELECT * FROM sync_state')).toEqual([]);
  });
});

describe('username', () => {
  it('suggests one from the Google name', () => {
    expect(suggestUsername('Saifur Rahman Nirob')).toBe('saifurrahmannirob');
    expect(suggestUsername('Ayon Vai!')).toBe('ayonvai');
    expect(suggestUsername('আয়ন')).toBe('');
    expect(suggestUsername(null)).toBe('');
  });

  it('checks the rules with a plain message', () => {
    expect(checkUsername('ayonvai')).toBeNull();
    expect(checkUsername('ay')).toBe('Use at least 3 characters.');
    expect(checkUsername('Ayon Vai')).toBe('Use only small letters, numbers and _.');
    expect(checkUsername('a'.repeat(21))).toBe('Use at most 20 characters.');
  });

  it('a taken username gets a plain message', async () => {
    const eq = jest.fn(async () => ({ error: { code: '23505', message: 'duplicate key value violates unique constraint' } }));
    const client = { from: jest.fn(() => ({ update: jest.fn(() => ({ eq })) })) };
    await expect(saveUsername(client, 'u1', 'ayonvai')).rejects.toThrow('That username is taken. Try another.');
    expect(client.from).toHaveBeenCalledWith('profiles');
    expect(eq).toHaveBeenCalledWith('id', 'u1');
  });

  it('saves a free username', async () => {
    const client = { from: () => ({ update: () => ({ eq: async () => ({ error: null }) }) }) };
    await expect(saveUsername(client, 'u1', 'ayonvai')).resolves.toBeUndefined();
  });
});

describe('a different account on the same phone', () => {
  it('takes the last account’s cloud trips off the phone before the new one syncs', async () => {
    const { db, service, a } = await phoneWithTrips();
    expect(adoptAccount(db, 'u1')).toBe(false);
    db.run('UPDATE tours SET cloud = 1 WHERE id = ?', [a.id]);
    // The session ends (expired), then someone else signs in.
    expect(adoptAccount(db, null)).toBe(false);
    expect(adoptAccount(db, 'u2')).toBe(true);
    expect(service.listTours().map((t) => t.name)).toEqual(['Sylhet']);
    expect(db.all("SELECT value FROM sync_state WHERE key = 'account'")).toEqual([{ value: 'u2' }]);
  });

  it('keeps everything when the same account comes back', async () => {
    const { db, service, a } = await phoneWithTrips();
    adoptAccount(db, 'u1');
    db.run('UPDATE tours SET cloud = 1 WHERE id = ?', [a.id]);
    adoptAccount(db, null);
    expect(adoptAccount(db, 'u1')).toBe(false);
    expect(service.listTours()).toHaveLength(2);
  });
});

describe('when the phone does not know who was here before', () => {
  it('treats cloud trips with no account on record as someone else’s and removes them', async () => {
    const { db, service, a } = await phoneWithTrips();
    db.run('UPDATE tours SET cloud = 1 WHERE id = ?', [a.id]);
    expect(adoptAccount(db, 'u2')).toBe(true);
    expect(service.listTours().map((t) => t.name)).toEqual(['Sylhet']);
    expect(db.all("SELECT value FROM sync_state WHERE key = 'account'")).toEqual([{ value: 'u2' }]);
  });
});
