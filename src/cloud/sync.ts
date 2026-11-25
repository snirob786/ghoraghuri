import type { Db } from '../db/db';

/** The one part of the Supabase client sync uses; tests pass a fake. */
export interface SyncClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

type Row = Record<string, unknown>;
type Table = 'tours' | 'members' | 'expenses' | 'transfers' | 'activity';

/** Local columns that travel, per table (camelCase here, snake_case in the cloud). */
const COLS: Record<Table, string[]> = {
  tours: ['id', 'name', 'startDate', 'endDate', 'ownerMemberId', 'createdBy', 'updatedBy', 'updatedAt', 'deletedAt'],
  members: ['id', 'tourId', 'name', 'isPotHolder', 'isOwner', 'removed', 'userId', 'createdBy', 'updatedBy', 'updatedAt', 'deletedAt'],
  expenses: ['id', 'tourId', 'title', 'category', 'amount', 'payerId', 'shares', 'personalOf', 'payments', 'date', 'status', 'createdBy', 'updatedBy', 'updatedAt', 'deletedAt'],
  transfers: ['id', 'tourId', 'fromId', 'toId', 'amount', 'kind', 'date', 'note', 'status', 'createdBy', 'updatedBy', 'updatedAt', 'deletedAt'],
  activity: ['id', 'tourId', 'action', 'entityType', 'entityId', 'oldValue', 'newValue', 'at', 'actorUserId'],
};
const TABLES: Table[] = ['tours', 'members', 'expenses', 'transfers', 'activity'];
const BOOLS = new Set(['isPotHolder', 'isOwner', 'removed']);
const snake = (c: string) => c.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`);
/** A phone that has not pulled for longer than the server keeps deletion marks (clean_up) downloads in full. */
const FULL_AFTER_MS = 180 * 86400e3;

const CLOUD_TOURS = 'SELECT id FROM tours WHERE cloud = 1';
const tourCol = (t: Table) => (t === 'tours' ? 'id' : 'tourId');

/** Changes on this phone that have not reached the cloud yet. */
export function pendingCount(db: Db): number {
  let n = 0;
  for (const t of TABLES) n += db.all<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t} WHERE dirty = 1 AND ${tourCol(t)} IN (${CLOUD_TOURS})`)[0].n;
  return n + db.all<{ n: number }>(`SELECT COUNT(*) AS n FROM members WHERE fundDirty = 1 AND tourId IN (${CLOUD_TOURS})`)[0].n;
}

function toCloud(t: Table, r: Row): Row {
  const out: Row = {};
  for (const c of COLS[t]) out[snake(c)] = BOOLS.has(c) ? !!r[c] : c === 'shares' ? JSON.parse(r[c] as string) : c === 'payments' && r[c] ? JSON.parse(r[c] as string) : r[c];
  return out;
}

const parse = (v: unknown): Row | null => {
  try {
    const x = typeof v === 'string' ? JSON.parse(v) : null;
    return x && typeof x === 'object' ? x : null;
  } catch {
    return null;
  }
};

/**
 * A log entry about someone's personal money is marked with whose it is, so row security hides it from others.
 * Other entries about a person drop the personal money from the snapshot (as the server's own snapshots do).
 */
function activityToCloud(r: Row): Row {
  const row = toCloud('activity', r);
  const [o, n] = [parse(r.oldValue), parse(r.newValue)];
  let personalOf: unknown = null;
  if (r.entityType === 'expense') personalOf = o?.personalOf ?? n?.personalOf ?? null;
  if (r.entityType === 'transfer') personalOf = [o, n].find((v) => v && v.fromId === v.toId)?.fromId ?? null;
  if (r.entityType === 'member') {
    if ((o?.personalFund ?? 0) !== (n?.personalFund ?? 0)) personalOf = r.entityId;
    else {
      if (o) row.old_value = JSON.stringify({ ...o, personalFund: 0 });
      if (n) row.new_value = JSON.stringify({ ...n, personalFund: 0 });
    }
  }
  return { ...row, personal_of: personalOf };
}

interface PushItem { t: string; base: string | null; row: Row }
interface PushResult { t: string; id: string; ok: boolean; row: Row | null; error?: string | null }

async function call<T>(client: SyncClient, fn: string, args: Row): Promise<T> {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

/** Writes a server row into the phone as a clean copy. Members keep their personal money (it comes apart). */
function applyRow(db: Db, t: Table | 'personal_funds', r: Row): void {
  if (t === 'personal_funds') {
    db.run('UPDATE members SET personalFund = ?, fundVersion = ?, fundDirty = 0 WHERE id = ?', [r.amount, r.server_updated_at, r.member_id]);
    return;
  }
  const cols = [...COLS[t], ...(t === 'members' ? ['mergedInto'] : [])];
  const values = cols.map((c) => {
    const v = r[snake(c)] ?? null;
    return BOOLS.has(c) ? +!!v : c === 'shares' || (c === 'payments' && v !== null) ? JSON.stringify(v) : v;
  });
  if (t === 'activity') {
    db.run(`INSERT OR IGNORE INTO activity (${cols.join(', ')}, dirty) VALUES (${cols.map(() => '?').join(', ')}, 0)`, values);
    db.run('UPDATE activity SET dirty = 0 WHERE id = ?', [r.id]);
    return;
  }
  const extra = t === 'tours' ? ', cloud' : '';
  db.run(
    `INSERT INTO ${t} (${cols.join(', ')}, serverVersion, dirty${extra}) VALUES (${cols.map(() => '?').join(', ')}, ?, 0${t === 'tours' ? ', 1' : ''})
     ON CONFLICT(id) DO UPDATE SET ${cols.map((c) => `${c} = excluded.${c}`).join(', ')}, serverVersion = excluded.serverVersion, dirty = 0${t === 'tours' ? ', cloud = 1' : ''}`,
    [...values, r.server_updated_at],
  );
}

/** Rows still pointing at a person merged on the server move to the kept person, adding their shares together. */
function remapMerged(db: Db): void {
  for (const { id: drop, mergedInto: keep } of db.all<{ id: string; mergedInto: string }>('SELECT id, mergedInto FROM members WHERE mergedInto IS NOT NULL')) {
    db.run('UPDATE expenses SET payerId = ? WHERE payerId = ?', [keep, drop]);
    db.run('UPDATE expenses SET personalOf = ? WHERE personalOf = ?', [keep, drop]);
    db.run('UPDATE transfers SET fromId = ? WHERE fromId = ?', [keep, drop]);
    db.run('UPDATE transfers SET toId = ? WHERE toId = ?', [keep, drop]);
    // Money between the two of them became money to oneself: gone, as the server does.
    db.run("UPDATE transfers SET deletedAt = updatedAt WHERE fromId = toId AND kind = 'payment' AND deletedAt IS NULL");
    // shortcut: a personal money change to the dropped person still waiting on this phone is lost; the server summed both already.
    db.run('UPDATE members SET fundDirty = 0 WHERE id = ?', [drop]);
    for (const e of db.all<{ id: string; shares: string }>('SELECT id, shares FROM expenses WHERE shares LIKE ?', [`%"${drop}"%`])) {
      const s: Record<string, number> = JSON.parse(e.shares);
      if (!(drop in s)) continue;
      s[keep] = (s[keep] ?? 0) + s[drop];
      delete s[drop];
      db.run('UPDATE expenses SET shares = ? WHERE id = ?', [JSON.stringify(s), e.id]);
    }
    for (const e of db.all<{ id: string; payments: string }>('SELECT id, payments FROM expenses WHERE payments LIKE ?', [`%"${drop}"%`])) {
      const moved = (JSON.parse(e.payments) as { payerId: string }[]).map((p) => (p.payerId === drop ? { ...p, payerId: keep } : p));
      db.run('UPDATE expenses SET payments = ? WHERE id = ?', [JSON.stringify(moved), e.id]);
    }
  }
}

interface Pulled extends Record<Table | 'personal_funds', Row[]> { cursors: Record<string, string> }

async function pull(db: Db, client: SyncClient, now: number): Promise<void> {
  const state = (key: string) => db.all<{ value: string }>('SELECT value FROM sync_state WHERE key = ?', [key])[0]?.value;
  const last = state('lastPullAt');
  const full = !!last && now - Date.parse(last) > FULL_AFTER_MS;
  const cursors: Record<string, string> = {};
  if (!full) for (const r of db.all<{ key: string; value: string }>("SELECT key, value FROM sync_state WHERE key LIKE 'cursor:%'")) cursors[r.key.slice(7)] = r.value;
  const got = await call<Pulled>(client, 'sync_pull', { p_cursors: cursors });
  db.transaction(() => {
    for (const t of ['tours', 'members', 'personal_funds', 'expenses', 'transfers', 'activity'] as const) {
      for (const r of got[t] ?? []) {
        const key = t === 'personal_funds' ? r.member_id : r.id;
        // A change on this phone that has not gone up yet wins here; the push settles it with the server.
        const flag = t === 'personal_funds' ? 'fundDirty' : 'dirty';
        const table = t === 'personal_funds' ? 'members' : t;
        if (t !== 'activity' && db.all(`SELECT 1 FROM ${table} WHERE id = ? AND ${flag} = 1`, [key]).length) continue;
        applyRow(db, t, r);
      }
    }
    if (full) {
      // The server forgets deletion marks after 180 days: whatever a full download leaves out is gone.
      const keep = (t: Table) => new Set((got[t] ?? []).map((r) => r.id as string));
      for (const t of ['members', 'expenses', 'transfers'] as const) {
        const ids = keep(t);
        for (const r of db.all<{ id: string }>(`SELECT id FROM ${t} WHERE dirty = 0 AND deletedAt IS NULL AND tourId IN (${CLOUD_TOURS})`)) {
          if (!ids.has(r.id)) db.run(`UPDATE ${t} SET deletedAt = updatedAt WHERE id = ?`, [r.id]);
        }
      }
      const tours = keep('tours');
      for (const r of db.all<{ id: string }>('SELECT id FROM tours WHERE cloud = 1 AND dirty = 0 AND deletedAt IS NULL')) {
        if (!tours.has(r.id)) db.run('UPDATE tours SET deletedAt = updatedAt WHERE id = ?', [r.id]);
      }
    }
    remapMerged(db);
    for (const [tourId, at] of Object.entries(got.cursors ?? {})) {
      db.run('INSERT OR REPLACE INTO sync_state (key, value) VALUES (?, ?)', [`cursor:${tourId}`, at]);
    }
    // shortcut: the phone clock only decides when to re-download in full (180 days), never what wins.
    db.run('INSERT OR REPLACE INTO sync_state (key, value) VALUES (?, ?)', ['lastPullAt', new Date(now).toISOString()]);
  });
}

async function push(db: Db, client: SyncClient): Promise<void> {
  const items: PushItem[] = [];
  // What was sent, to tell whether the row was edited again while the upload was on its way.
  const sent = new Map<string, string>();
  for (const t of TABLES) {
    const rows = db.all<Row>(`SELECT * FROM ${t} WHERE dirty = 1 AND ${tourCol(t)} IN (${CLOUD_TOURS}) ORDER BY rowid`);
    for (const r of rows) {
      items.push({ t, base: (r.serverVersion as string) ?? null, row: t === 'activity' ? activityToCloud(r) : toCloud(t, r) });
      if (t !== 'activity') sent.set(`${t}:${r.id}`, JSON.stringify(toCloud(t, r)));
    }
    if (t === 'members') {
      for (const m of db.all<Row>(`SELECT id, tourId, personalFund, updatedAt, fundVersion FROM members WHERE fundDirty = 1 AND tourId IN (${CLOUD_TOURS}) ORDER BY rowid`)) {
        items.push({ t: 'personal_funds', base: (m.fundVersion as string) ?? null, row: { member_id: m.id, tour_id: m.tourId, amount: m.personalFund, updated_at: m.updatedAt } });
        sent.set(`personal_funds:${m.id}`, String(m.personalFund));
      }
    }
  }
  if (items.length === 0) return;
  const results = await call<PushResult[]>(client, 'sync_push', { p_rows: items });
  db.transaction(() => {
    for (const res of results) {
      const t = res.t as Table | 'personal_funds';
      const table = t === 'personal_funds' ? 'members' : t;
      const now = db.all<Row>(`SELECT * FROM ${table} WHERE id = ?`, [res.id])[0];
      if (!now) continue;
      // Edited again while the upload was on its way: keep the new edit waiting, based on the version just written.
      const changed = t === 'personal_funds' ? String(now.personalFund) !== sent.get(`${t}:${res.id}`)
        : t !== 'activity' && JSON.stringify(toCloud(t, now)) !== sent.get(`${t}:${res.id}`);
      if (res.row && (!res.ok || !changed)) applyRow(db, t, res.row);
      else if (res.row && t === 'personal_funds') db.run('UPDATE members SET fundVersion = ? WHERE id = ?', [res.row.server_updated_at, res.id]);
      else if (res.row) db.run(`UPDATE ${t} SET serverVersion = ? WHERE id = ?`, [res.row.server_updated_at, res.id]);
      else if (t === 'personal_funds') db.run('UPDATE members SET fundDirty = 0 WHERE id = ?', [res.id]);
      else if (t === 'activity') db.run('UPDATE activity SET dirty = 0 WHERE id = ?', [res.id]);
      // Refused and the server has no copy this account may see: it was never allowed, so it leaves the phone.
      else db.run(`UPDATE ${t} SET deletedAt = COALESCE(deletedAt, updatedAt), dirty = 0 WHERE id = ?`, [res.id]);
      if (!res.ok && res.error) console.warn(`sync: ${t} ${res.id} refused: ${res.error}`);
    }
  });
}

/** Pull first (so changes waiting here are moved off merged people), then push. Throws when offline. */
export async function syncNow(db: Db, client: SyncClient, now: () => number = Date.now): Promise<void> {
  await pull(db, client, now());
  await push(db, client);
}
