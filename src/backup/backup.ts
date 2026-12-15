import {
  ACTIVITY_COLS,
  EXPENSE_COLS,
  MEMBER_COLS,
  PACKING_COLS,
  TOUR_COLS,
  TRANSFER_COLS,
} from '../db/columns';
import type {Db} from '../db/db';
import {MAX_PACKING_NAME} from '../services/tourService';
import {formatTaka} from '../money/taka';
import type {
  Expense,
  ExpensePayment,
  Member,
  PackingItem,
  Tour,
  Transfer,
} from '../money/types';

/**
 * 2 added advance payments, 3 added notes, 4 added packing lists, 5 added where a payment's money came from, 6 added
 * refunds. This build reads 1 to 6; an older build refuses a newer one rather than drop data.
 */
export const BACKUP_VERSION = 6;

/** Thrown for any problem with backup text; the message is safe to show to the owner. */
export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

interface ActivityRow {
  id: string;
  tourId: string;
  action: 'create' | 'edit' | 'delete';
  entityType: 'tour' | 'member' | 'expense' | 'transfer';
  entityId: string;
  oldValue: string | null;
  newValue: string | null;
  at: string;
}

interface Backup {
  version: number;
  exportedAt: string;
  tours: Tour[];
  members: Member[];
  expenses: Expense[];
  transfers: Transfer[];
  activity: ActivityRow[];
  packing: PackingItem[];
  /** Ids of log entries with a value that could not be read and was restored as empty. */
  unreadable: Set<string>;
}

const LIVE_TOURS = 'SELECT id FROM tours WHERE deletedAt IS NULL';
// Deleted trips stay in the database as marks for sync; a backup holds only live ones.
const all = <T>(db: Db, table: string, cols: string): T[] =>
  db.all<T>(
    `SELECT ${cols} FROM ${table} WHERE ${table === 'tours' ? 'id' : 'tourId'} IN (${LIVE_TOURS})${
      table === 'activity' ? '' : ' AND deletedAt IS NULL'
    } ORDER BY rowid`,
  );

export function exportAll(
  db: Db,
  now: () => string = () => new Date().toISOString(),
): string {
  const backup: Omit<Backup, 'unreadable'> = {
    version: BACKUP_VERSION,
    exportedAt: now(),
    tours: all<Tour>(db, 'tours', TOUR_COLS),
    members: all<Record<string, unknown>>(db, 'members', MEMBER_COLS).map(
      m => ({
        ...m,
        isPotHolder: !!m.isPotHolder,
        isOwner: !!m.isOwner,
        removed: !!m.removed,
      }),
    ) as unknown as Member[],
    expenses: all<Record<string, unknown>>(db, 'expenses', EXPENSE_COLS).map(
      e => ({
        ...e,
        shares: JSON.parse(e.shares as string),
        payments: e.payments ? JSON.parse(e.payments as string) : undefined,
      }),
    ) as unknown as Expense[],
    transfers: all<Transfer>(db, 'transfers', TRANSFER_COLS),
    activity: all<ActivityRow>(db, 'activity', ACTIVITY_COLS),
    packing: all<Record<string, unknown>>(
      db,
      'packing_items',
      PACKING_COLS,
    ).map(p => ({...p, packed: !!p.packed})) as unknown as PackingItem[],
  };
  return JSON.stringify(backup);
}

// ---- validation ----

type Rec = Record<string, unknown>;

function fail(what: string, index: number, problem: string): never {
  throw new BackupError(
    `This backup looks damaged: ${what} #${index + 1} ${problem}.`,
  );
}

function list(doc: Rec, key: string): Rec[] {
  const v = doc[key];
  if (!Array.isArray(v))
    throw new BackupError(`This backup looks damaged: "${key}" is missing.`);
  v.forEach((r, i) => {
    if (typeof r !== 'object' || r === null || Array.isArray(r))
      fail(key, i, 'is not a record');
  });
  return v as Rec[];
}

const str = (r: Rec, k: string, what: string, i: number): string => {
  if (typeof r[k] !== 'string') fail(what, i, `has no valid "${k}"`);
  return r[k] as string;
};
/** Ids end up inside navigation paths, so only plain characters are allowed (our own ids are UUIDs). */
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;
// Ids become keys of plain objects (expense shares), so names that reach Object.prototype are refused.
const RESERVED_ID = new Set(['__proto__', 'constructor', 'prototype']);
const id = (r: Rec, k: string, what: string, i: number): string => {
  if (
    typeof r[k] !== 'string' ||
    !SAFE_ID.test(r[k] as string) ||
    RESERVED_ID.has(r[k] as string)
  )
    fail(what, i, `has no valid "${k}"`);
  return r[k] as string;
};
const idOrNull = (r: Rec, k: string, what: string, i: number): string | null =>
  r[k] === null ? null : id(r, k, what, i);
const int = (r: Rec, k: string, what: string, i: number): number => {
  if (!Number.isSafeInteger(r[k]))
    fail(what, i, `has an amount that is not a whole number of paisa ("${k}")`);
  return r[k] as number;
};
const bool = (r: Rec, k: string, what: string, i: number): boolean => {
  if (typeof r[k] !== 'boolean') fail(what, i, `has no valid "${k}"`);
  return r[k] as boolean;
};
const strOrNull = (
  r: Rec,
  k: string,
  what: string,
  i: number,
): string | null => {
  if (r[k] !== null && typeof r[k] !== 'string')
    fail(what, i, `has no valid "${k}"`);
  return r[k] as string | null;
};
/** Backups made before notes have none: that is an empty note. */
const noteOf = (r: Rec, what: string, i: number): string =>
  r.note === undefined ? '' : str(r, 'note', what, i);
const oneOf = <T extends string>(
  r: Rec,
  k: string,
  allowed: readonly T[],
  what: string,
  i: number,
): T => {
  if (!allowed.includes(r[k] as T)) fail(what, i, `has an unknown "${k}"`);
  return r[k] as T;
};

/**
 * A log value is the JSON text of one record. Unreadable text is dropped rather than refused: the log is only
 * history, and refusing would make every backup from a phone already holding such a row impossible to restore.
 */
const recordText = (
  r: Rec,
  k: string,
  what: string,
  i: number,
): string | null => {
  const v = strOrNull(r, k, what, i);
  if (v === null) return null;
  try {
    const parsed: unknown = JSON.parse(v);
    return typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed)
      ? v
      : null;
  } catch {
    return null;
  }
};

/** Meaning checks: amounts, splits and references must make sense so restored balances always add up. */
function checkMeaning(
  b: Pick<Backup, 'tours' | 'members' | 'expenses' | 'transfers' | 'activity'>,
): void {
  const unique = (table: string, rows: {id: string}[]) => {
    const seen = new Set<string>();
    for (const r of rows) {
      if (seen.has(r.id))
        throw new BackupError(
          `This backup looks damaged: the ${table} list has the id "${r.id}" more than once.`,
        );
      seen.add(r.id);
    }
  };
  unique('tours', b.tours);
  unique('people', b.members);
  unique('expenses', b.expenses);
  unique('transfers', b.transfers);
  unique('log entries', b.activity);

  const memberTour = new Map(b.members.map(m => [m.id, m.tourId]));
  for (const m of b.members) {
    if (m.personalFund < 0)
      throw new BackupError(`"${m.name}" has personal money below zero.`);
  }
  for (const t of b.tours) {
    if (memberTour.get(t.ownerMemberId) !== t.id) {
      throw new BackupError(
        `Tour "${t.name}" has an owner who is not one of its people.`,
      );
    }
  }
  for (const e of b.expenses) {
    if (!Number.isSafeInteger(e.amount) || e.amount <= 0) {
      throw new BackupError(
        `Expense "${e.title}" (${e.id}) must have an amount greater than zero.`,
      );
    }
    const sum = Object.values(e.shares).reduce((a, v) => a + v, 0);
    if (Object.values(e.shares).some(v => v < 0))
      throw new BackupError(
        `Expense "${e.title}" (${e.id}) has a negative share.`,
      );
    // A personal expense is not split, so it has no shares to add up.
    if (
      e.personalOf !== null &&
      (Object.keys(e.shares).length > 0 || e.payerId !== e.personalOf)
    ) {
      throw new BackupError(
        `Personal expense "${e.title}" (${e.id}) must belong to one person and have no shares.`,
      );
    }
    if (e.personalOf === null && sum !== e.amount) {
      throw new BackupError(
        `Expense "${e.title}" has shares that add up to ${formatTaka(sum)} but the amount is ${formatTaka(e.amount)}.`,
      );
    }
    if (e.payments) {
      const paid = e.payments.reduce((a, p) => a + p.amount, 0);
      if (e.payments.some(p => p.amount <= 0))
        throw new BackupError(
          `Expense "${e.title}" (${e.id}) has a payment that is not above zero.`,
        );
      if (paid > e.amount)
        throw new BackupError(
          `Expense "${e.title}" (${e.id}) has payments of ${formatTaka(paid)} but costs ${formatTaka(e.amount)}.`,
        );
    }
    const refs = [
      ...Object.keys(e.shares),
      ...(e.payerId === null ? [] : [e.payerId]),
      ...(e.payments ?? []).map(p => p.payerId),
      ...(e.personalOf === null ? [] : [e.personalOf]),
    ];
    if (refs.some(m => memberTour.get(m) !== e.tourId)) {
      throw new BackupError(
        `Expense "${e.title}" (${e.id}) refers to someone who is not on its tour.`,
      );
    }
  }
  for (const t of b.transfers) {
    if (!Number.isSafeInteger(t.amount) || t.amount <= 0) {
      throw new BackupError(
        `Transfer ${t.id} must have an amount greater than zero.`,
      );
    }
    // A treasurer adding their own money to the tour budget is a contribution from and to themselves.
    if (t.fromId === t.toId && t.kind !== 'contribution')
      throw new BackupError(`Transfer ${t.id} is from and to the same person.`);
    if (
      memberTour.get(t.fromId) !== t.tourId ||
      memberTour.get(t.toId) !== t.tourId
    ) {
      throw new BackupError(
        `Transfer ${t.id} refers to someone who is not on its tour.`,
      );
    }
  }
}

function parseBackup(json: string): Backup {
  let doc: unknown;
  try {
    doc = JSON.parse(json);
  } catch {
    throw new BackupError(
      'This is not a valid backup. Paste the whole backup text you exported.',
    );
  }
  if (typeof doc !== 'object' || doc === null || Array.isArray(doc)) {
    throw new BackupError(
      'This is not a valid backup. Paste the whole backup text you exported.',
    );
  }
  const d = doc as Rec;
  if (
    !Number.isInteger(d.version) ||
    (d.version as number) < 1 ||
    (d.version as number) > BACKUP_VERSION
  ) {
    throw new BackupError(
      `This backup has version ${String(d.version)}, which this app cannot read. It reads versions 1 to ${BACKUP_VERSION}.`,
    );
  }

  // The countdown's times are optional, but one that is there must be readable.
  const when = (
    r: Rec,
    key: string,
    what: string,
    i: number,
    ok: (v: string) => boolean,
  ): string | null => {
    if (r[key] === undefined || r[key] === null) return null;
    const v = str(r, key, what, i);
    if (!ok(v)) fail(what, i, `has an unreadable "${key}"`);
    return v;
  };
  const clockTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  const stamp = (v: string) => !Number.isNaN(Date.parse(v));

  const tours: Tour[] = list(d, 'tours').map((r, i) => ({
    id: id(r, 'id', 'tour', i),
    name: str(r, 'name', 'tour', i),
    startDate: str(r, 'startDate', 'tour', i),
    endDate: strOrNull(r, 'endDate', 'tour', i),
    ownerMemberId: id(r, 'ownerMemberId', 'tour', i),
    updatedAt: str(r, 'updatedAt', 'tour', i),
    // Backups made before the countdown have none of these.
    startTime: when(r, 'startTime', 'tour', i, clockTime),
    startedAt: when(r, 'startedAt', 'tour', i, stamp),
    stoppedAt: when(r, 'stoppedAt', 'tour', i, stamp),
  }));
  const tourIds = new Set(tours.map(t => t.id));
  const tourId = (r: Rec, what: string, i: number) => {
    const v = id(r, 'tourId', what, i);
    if (!tourIds.has(v))
      fail(what, i, 'belongs to a tour that is not in the backup');
    return v;
  };

  const members: Member[] = list(d, 'members').map((r, i) => ({
    id: id(r, 'id', 'person', i),
    tourId: tourId(r, 'person', i),
    name: str(r, 'name', 'person', i),
    isPotHolder: bool(r, 'isPotHolder', 'person', i),
    isOwner: bool(r, 'isOwner', 'person', i),
    removed: bool(r, 'removed', 'person', i),
    updatedAt: str(r, 'updatedAt', 'person', i),
    // Backups made before personal money have no such field: treat it as 0.
    personalFund:
      r.personalFund === undefined ? 0 : int(r, 'personalFund', 'person', i),
    note: noteOf(r, 'person', i),
  }));

  const expenses: Expense[] = list(d, 'expenses').map((r, i) => {
    const shares = r.shares;
    if (typeof shares !== 'object' || shares === null || Array.isArray(shares))
      fail('expense', i, 'has no valid "shares"');
    for (const v of Object.values(shares as Rec)) {
      if (!Number.isSafeInteger(v))
        fail('expense', i, 'has a share that is not a whole number of paisa');
    }
    // Backups made before advance payments have none: the expense was paid in full by its payer.
    let payments: ExpensePayment[] | undefined;
    if (r.payments !== undefined && r.payments !== null) {
      if (!Array.isArray(r.payments))
        fail('expense', i, 'has no valid "payments"');
      payments = (r.payments as Rec[]).map(p => {
        if (typeof p !== 'object' || p === null)
          fail('expense', i, 'has a payment that is not readable');
        return {
          payerId: id(p, 'payerId', 'expense', i),
          amount: int(p, 'amount', 'expense', i),
          date: str(p, 'date', 'expense', i),
          kind: oneOf(
            p,
            'kind',
            ['advance', 'balance', 'full', 'refund'] as const,
            'expense',
            i,
          ),
          // Missing before version 5: the default rule applies (a treasurer's payment is tour money).
          ...(p.from === undefined || p.from === null
            ? {}
            : {from: oneOf(p, 'from', ['tour', 'own'] as const, 'expense', i)}),
        };
      });
    }
    return {
      ...(payments ? {payments} : {}),
      ...(r.departsAt === undefined || r.departsAt === null
        ? {}
        : {
            departsAt: when(
              r,
              'departsAt',
              'expense',
              i,
              v => /^\d{4}-\d{2}-\d{2}T/.test(v) && clockTime(v.slice(11)),
            )!,
          }),
      note: noteOf(r, 'expense', i),
      id: id(r, 'id', 'expense', i),
      tourId: tourId(r, 'expense', i),
      title: str(r, 'title', 'expense', i),
      category: str(r, 'category', 'expense', i),
      amount: int(r, 'amount', 'expense', i),
      payerId: idOrNull(r, 'payerId', 'expense', i),
      shares: shares as Record<string, number>,
      personalOf:
        r.personalOf === undefined
          ? null
          : idOrNull(r, 'personalOf', 'expense', i),
      date: str(r, 'date', 'expense', i),
      // Backups made before treasurer approval have no status: everything in them counted, so it is approved.
      status:
        r.status === undefined
          ? 'approved'
          : oneOf(r, 'status', ['approved', 'waiting'] as const, 'expense', i),
      updatedAt: str(r, 'updatedAt', 'expense', i),
    };
  });

  const transfers: Transfer[] = list(d, 'transfers').map((r, i) => ({
    id: id(r, 'id', 'transfer', i),
    tourId: tourId(r, 'transfer', i),
    fromId: id(r, 'fromId', 'transfer', i),
    toId: id(r, 'toId', 'transfer', i),
    amount: int(r, 'amount', 'transfer', i),
    kind: oneOf(r, 'kind', ['contribution', 'payment'] as const, 'transfer', i),
    date: str(r, 'date', 'transfer', i),
    note: str(r, 'note', 'transfer', i),
    updatedAt: str(r, 'updatedAt', 'transfer', i),
    status:
      r.status === undefined
        ? 'approved'
        : oneOf(r, 'status', ['approved', 'waiting'] as const, 'transfer', i),
  }));

  const activity: ActivityRow[] = list(d, 'activity').map((r, i) => ({
    id: id(r, 'id', 'log entry', i),
    tourId: tourId(r, 'log entry', i),
    action: oneOf(
      r,
      'action',
      ['create', 'edit', 'delete'] as const,
      'log entry',
      i,
    ),
    entityType: oneOf(
      r,
      'entityType',
      ['tour', 'member', 'expense', 'transfer'] as const,
      'log entry',
      i,
    ),
    entityId: id(r, 'entityId', 'log entry', i),
    oldValue: recordText(r, 'oldValue', 'log entry', i),
    newValue: recordText(r, 'newValue', 'log entry', i),
    at: str(r, 'at', 'log entry', i),
  }));

  // Backups made before packing lists have none.
  const packing: PackingItem[] = (
    (d.version as number) < 4 ? [] : list(d, 'packing')
  ).map((r, i) => {
    const name = str(r, 'name', 'packing item', i).trim();
    if (!name || name.length > MAX_PACKING_NAME)
      fail('packing item', i, 'has no valid "name"');
    return {
      id: id(r, 'id', 'packing item', i),
      tourId: tourId(r, 'packing item', i),
      name,
      packed: bool(r, 'packed', 'packing item', i),
      updatedAt: str(r, 'updatedAt', 'packing item', i),
    };
  });
  if (new Set(packing.map(p => p.id)).size !== packing.length)
    throw new BackupError(
      'This backup looks damaged: the packing list has an id more than once.',
    );

  checkMeaning({tours, members, expenses, transfers, activity});
  const raw = list(d, 'activity');
  const unreadable = new Set(
    activity
      .filter(
        (a, i) =>
          (raw[i].oldValue != null && a.oldValue === null) ||
          (raw[i].newValue != null && a.newValue === null),
      )
      .map(a => a.id),
  );

  return {
    version: BACKUP_VERSION,
    exportedAt: typeof d.exportedAt === 'string' ? d.exportedAt : '',
    tours,
    members,
    expenses,
    transfers,
    activity,
    packing,
    unreadable,
  };
}

/**
 * Restores a backup in one transaction. Tours already on this phone are skipped whole, never overwritten;
 * a tour that was deleted here is restored in place of its deleted copy.
 * Activity is inserted as written, not logged again. Anything invalid aborts with nothing written.
 */
export function importAll(
  db: Db,
  json: string,
): {tours: number; skipped: number; unreadable: number} {
  const backup = parseBackup(json);
  let table = 'tours';
  try {
    return db.transaction(() => {
      const existing = new Set(db.all<{id: string}>(LIVE_TOURS).map(t => t.id));
      const fresh = new Set(
        backup.tours.filter(t => !existing.has(t.id)).map(t => t.id),
      );
      const mine = <T extends {tourId: string}>(rows: T[]) =>
        rows.filter(r => fresh.has(r.tourId));
      // A trip deleted on this phone comes back whole: clear its deleted copy so the restored rows do not clash.
      for (const tourId of fresh) {
        for (const t of [
          'packing_items',
          'activity',
          'transfers',
          'expenses',
          'members',
        ])
          db.run(`DELETE FROM ${t} WHERE tourId = ?`, [tourId]);
        db.run('DELETE FROM tours WHERE id = ?', [tourId]);
      }

      for (const t of backup.tours.filter(x => fresh.has(x.id))) {
        db.run(
          'INSERT INTO tours (id, name, startDate, endDate, ownerMemberId, updatedAt, startTime, startedAt, stoppedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [
            t.id,
            t.name,
            t.startDate,
            t.endDate,
            t.ownerMemberId,
            t.updatedAt,
            t.startTime ?? null,
            t.startedAt ?? null,
            t.stoppedAt ?? null,
          ],
        );
      }
      table = 'people';
      for (const m of mine(backup.members)) {
        db.run(
          'INSERT INTO members (id, tourId, name, isPotHolder, isOwner, removed, personalFund, note, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [
            m.id,
            m.tourId,
            m.name,
            +m.isPotHolder,
            +m.isOwner,
            +m.removed,
            m.personalFund,
            m.note ?? '',
            m.updatedAt,
          ],
        );
      }
      table = 'expenses';
      for (const e of mine(backup.expenses)) {
        db.run(
          'INSERT INTO expenses (id, tourId, title, category, amount, payerId, shares, personalOf, payments, note, date, status, updatedAt, departsAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [
            e.id,
            e.tourId,
            e.title,
            e.category,
            e.amount,
            e.payerId,
            JSON.stringify(e.shares),
            e.personalOf,
            e.payments ? JSON.stringify(e.payments) : null,
            e.note ?? '',
            e.date,
            e.status,
            e.updatedAt,
            e.departsAt ?? null,
          ],
        );
      }
      table = 'transfers';
      for (const t of mine(backup.transfers)) {
        db.run(
          'INSERT INTO transfers (id, tourId, fromId, toId, amount, kind, date, note, status, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [
            t.id,
            t.tourId,
            t.fromId,
            t.toId,
            t.amount,
            t.kind,
            t.date,
            t.note,
            t.status,
            t.updatedAt,
          ],
        );
      }
      table = 'log entries';
      for (const a of mine(backup.activity)) {
        db.run(
          'INSERT INTO activity (id, tourId, action, entityType, entityId, oldValue, newValue, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [
            a.id,
            a.tourId,
            a.action,
            a.entityType,
            a.entityId,
            a.oldValue,
            a.newValue,
            a.at,
          ],
        );
      }
      table = 'packing items';
      for (const p of mine(backup.packing)) {
        db.run(
          'INSERT INTO packing_items (id, tourId, name, packed, updatedAt) VALUES (?, ?, ?, ?, ?)',
          [p.id, p.tourId, p.name, +p.packed, p.updatedAt],
        );
      }
      const unreadable = mine(backup.activity).filter(a =>
        backup.unreadable.has(a.id),
      ).length;
      return {
        tours: fresh.size,
        skipped: backup.tours.length - fresh.size,
        unreadable,
      };
    });
  } catch (e) {
    // The transaction has rolled back, so nothing was changed.
    const reason = e instanceof Error ? e.message : String(e);
    if (/constraint|unique/i.test(reason)) {
      throw new BackupError(
        `This backup could not be restored because some ${table} clash with ones already on this phone. Nothing was changed.`,
      );
    }
    throw new BackupError(
      `The backup could not be restored: ${reason}. Nothing was changed.`,
    );
  }
}
