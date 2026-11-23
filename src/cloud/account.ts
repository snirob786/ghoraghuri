import type { Db } from '../db/db';

const LOCAL_TOURS = 'SELECT id FROM tours WHERE cloud = 0 AND deletedAt IS NULL';

/** Live trips that exist only on this phone. */
export function localTripCount(db: Db): number {
  return db.all<{ n: number }>(`SELECT COUNT(*) AS n FROM (${LOCAL_TOURS})`)[0].n;
}

/** First sign-in, "yes": each trip's owner becomes this account and every live row waits to upload. */
export function uploadLocalTrips(db: Db, userId: string): void {
  db.transaction(() => {
    const ids = db.all<{ id: string }>(LOCAL_TOURS).map((t) => t.id);
    for (const id of ids) {
      db.run('UPDATE members SET userId = ? WHERE tourId = ? AND isOwner = 1', [userId, id]);
      // A row deleted before it ever reached the cloud has nothing to tell it.
      for (const t of ['members', 'expenses', 'transfers']) db.run(`UPDATE ${t} SET dirty = (deletedAt IS NULL) WHERE tourId = ?`, [id]);
      db.run('UPDATE members SET fundDirty = (personalFund <> 0 AND deletedAt IS NULL) WHERE tourId = ?', [id]);
      db.run('UPDATE activity SET dirty = 1 WHERE tourId = ?', [id]);
      db.run('UPDATE tours SET cloud = 1, dirty = 1 WHERE id = ?', [id]);
    }
  });
}

/** Sign-out: shared trips leave the phone (they are safe in the cloud); trips only on this phone stay. */
export function forgetCloudTrips(db: Db): void {
  db.transaction(() => clearCloudTrips(db));
}

// Not a transaction of its own: callers wrap it (transactions here do not nest).
function clearCloudTrips(db: Db): void {
  for (const t of ['activity', 'transfers', 'expenses', 'members']) db.run(`DELETE FROM ${t} WHERE tourId IN (SELECT id FROM tours WHERE cloud = 1)`);
  db.run('DELETE FROM tours WHERE cloud = 1');
  db.run('DELETE FROM sync_state');
}

/**
 * Call before syncing whenever the signed-in account is known. A different account from the last one on this phone
 * is a new person: the last one's cloud trips (and anything they had not uploaded) leave the phone first, so the
 * new account never sees or uploads them. Signed out (null) changes nothing. Returns true when trips were removed.
 */
export function adoptAccount(db: Db, userId: string | null): boolean {
  if (!userId) return false;
  return db.transaction(() => {
    const last = db.all<{ value: string }>("SELECT value FROM sync_state WHERE key = 'account'")[0]?.value;
    const hasCloud = db.all('SELECT 1 FROM tours WHERE cloud = 1 LIMIT 1').length > 0;
    // Fail closed: cloud trips with no account on record cannot be proven to be this account's.
    const switched = last === undefined ? hasCloud : last !== userId;
    if (switched) clearCloudTrips(db);
    db.run("INSERT INTO sync_state (key, value) VALUES ('account', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", [userId]);
    return switched;
  });
}

/** "Saifur Rahman" -> "saifurrahman"; empty when nothing usable is left (e.g. a Bangla name). */
export function suggestUsername(name: string | null | undefined): string {
  const s = (name ?? '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20);
  return s.length >= 3 ? s : '';
}

export function checkUsername(u: string): string | null {
  if (u.length < 3) return 'Use at least 3 characters.';
  if (u.length > 20) return 'Use at most 20 characters.';
  if (!/^[a-z0-9_]+$/.test(u)) return 'Use only small letters, numbers and _.';
  return null;
}

/** The part of the Supabase client that saving a username uses. */
export interface ProfilesClient {
  from(table: 'profiles'): {
    update(v: { username: string }): { eq(col: 'id', v: string): PromiseLike<{ error: { code?: string; message: string } | null }> };
  };
}

export async function saveUsername(client: ProfilesClient, userId: string, username: string): Promise<void> {
  const { error } = await client.from('profiles').update({ username }).eq('id', userId);
  if (error?.code === '23505') throw new Error('That username is taken. Try another.');
  if (error) throw new Error(error.message);
}
