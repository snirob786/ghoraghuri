import type { Attachment, EntryStatus, Expense, Member, OwnerType, PackingItem, Tour, Transfer } from '../money/types';
import { ACTIVITY_COLS, ATTACHMENT_COLS, EXPENSE_COLS, MEMBER_COLS, PACKING_COLS, TOUR_COLS, TRANSFER_COLS } from './columns';
import type { Db } from './db';

export type ActivityAction = 'create' | 'edit' | 'delete';
export type EntityType = 'tour' | 'member' | 'expense' | 'transfer';

export interface ActivityEntry {
  id: string;
  tourId: string;
  action: ActivityAction;
  entityType: EntityType;
  entityId: string;
  oldValue: string | null;
  newValue: string | null;
  at: string;
}

type NewTour = Omit<Tour, 'id' | 'updatedAt'>;
type NewMember = Omit<Member, 'id' | 'updatedAt' | 'personalFund'> & { personalFund?: number; userId?: string | null };
type ExpenseInput = Omit<Expense, 'id' | 'updatedAt' | 'personalOf' | 'status'> & { id?: string; personalOf?: string | null; status?: EntryStatus };
type TransferInput = Omit<Transfer, 'id' | 'updatedAt' | 'status'> & { id?: string; status?: EntryStatus };

interface MemberRow extends Omit<Member, 'isPotHolder' | 'isOwner' | 'removed'> {
  isPotHolder: number;
  isOwner: number;
  removed: number;
}
interface ExpenseRow extends Omit<Expense, 'shares' | 'payments'> {
  shares: string;
  payments: string | null;
}

const toMember = (r: MemberRow): Member => ({ ...r, isPotHolder: !!r.isPotHolder, isOwner: !!r.isOwner, removed: !!r.removed });
const toExpense = ({ payments, departsAt, ...r }: ExpenseRow): Expense => ({
  ...r, ...(departsAt ? { departsAt } : {}), personalOf: r.personalOf ?? null, shares: JSON.parse(r.shares), ...(payments ? { payments: JSON.parse(payments) } : {}),
});

/** Who is signed in (null when signed out), and a hook told after every write so sync can follow. */
export interface RepoSession {
  userId: () => string | null;
  onWrite?: () => void;
}

export function createRepo(db: Db, newId: () => string, now: () => string, session: RepoSession = { userId: () => null }) {
  const me = session.userId;
  // Every write marks its rows dirty (waiting to upload) and stamps the account; sync then hears about it.
  function write<T>(fn: () => T): T {
    const result = db.transaction(fn);
    session.onWrite?.();
    return result;
  }

  function log(tourId: string, action: ActivityAction, entityType: EntityType, entityId: string, oldValue: unknown, newValue: unknown) {
    db.run(
      'INSERT INTO activity (id, tourId, action, entityType, entityId, oldValue, newValue, at, dirty, actorUserId) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)',
      [
        newId(), tourId, action, entityType, entityId,
        oldValue === null ? null : JSON.stringify(oldValue),
        newValue === null ? null : JSON.stringify(newValue),
        now(), me(),
      ],
    );
  }

  const getTour = (id: string): Tour | null => db.all<Tour>(`SELECT ${TOUR_COLS} FROM tours WHERE id = ? AND deletedAt IS NULL`, [id])[0] ?? null;
  const getMember = (id: string): Member | null => {
    const r = db.all<MemberRow>(`SELECT ${MEMBER_COLS} FROM members WHERE id = ? AND deletedAt IS NULL`, [id])[0];
    return r ? toMember(r) : null;
  };
  const getExpense = (id: string): Expense | null => {
    const r = db.all<ExpenseRow>(`SELECT ${EXPENSE_COLS} FROM expenses WHERE id = ? AND deletedAt IS NULL`, [id])[0];
    return r ? toExpense(r) : null;
  };
  const getTransfer = (id: string): Transfer | null => db.all<Transfer>(`SELECT ${TRANSFER_COLS} FROM transfers WHERE id = ? AND deletedAt IS NULL`, [id])[0] ?? null;

  return {
    getTour,
    /** The signed-in account's row in a cloud trip ('none' on a phone-only trip or when signed out). */
    myRole(tourId: string): 'none' | 'runsMoney' | 'member' {
      const uid = me();
      const cloud = db.all<{ cloud: number }>('SELECT cloud FROM tours WHERE id = ?', [tourId])[0]?.cloud;
      if (!uid || !cloud) return 'none';
      const m = db.all<{ isOwner: number; isPotHolder: number }>(
        'SELECT isOwner, isPotHolder FROM members WHERE tourId = ? AND userId = ? AND removed = 0 AND deletedAt IS NULL', [tourId, uid])[0];
      return m && (m.isOwner || m.isPotHolder) ? 'runsMoney' : 'member';
    },
    /** Who the signed-in account is in a trip, and which names are linked to an account (cloud is false on a phone-only trip or signed out). */
    access(tourId: string) {
      const uid = me();
      const cloud = !!uid && !!db.all<{ cloud: number }>('SELECT cloud FROM tours WHERE id = ?', [tourId])[0]?.cloud;
      const linked = db.all<{ id: string; userId: string; isOwner: number; isPotHolder: number }>(
        'SELECT id, userId, isOwner, isPotHolder FROM members WHERE tourId = ? AND userId IS NOT NULL AND removed = 0 AND deletedAt IS NULL', [tourId]);
      const mine = cloud ? linked.find((m) => m.userId === uid) : undefined;
      return {
        cloud,
        isOwner: !!mine?.isOwner,
        runsMoney: !!mine && !!(mine.isOwner || mine.isPotHolder),
        accounts: Object.fromEntries(linked.map((m) => [m.id, m.userId])) as Record<string, string>,
      };
    },
    /** Ids of the expenses and money entries the signed-in account added to a trip. */
    myEntries(tourId: string): Set<string> {
      const sql = (t: string) => `SELECT id FROM ${t} WHERE tourId = ? AND createdBy = ?`;
      return new Set(db.all<{ id: string }>(`${sql('expenses')} UNION ${sql('transfers')}`, [tourId, me(), tourId, me()]).map((r) => r.id));
    },
    getExpense,
    getTransfer,

    listTours: (): Tour[] => db.all<Tour>(`SELECT ${TOUR_COLS} FROM tours WHERE deletedAt IS NULL ORDER BY startDate DESC, rowid DESC`),

    createTour(input: NewTour): Tour {
      const tour: Tour = { startTime: null, startedAt: null, stoppedAt: null, ...input, id: newId(), updatedAt: now() };
      return write(() => {
        db.run('INSERT INTO tours (id, name, startDate, endDate, ownerMemberId, updatedAt, createdBy, updatedBy, dirty, cloud, startTime) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)', [
          tour.id, tour.name, tour.startDate, tour.endDate, tour.ownerMemberId, tour.updatedAt, me(), me(), me() ? 1 : 0, tour.startTime ?? null,
        ]);
        log(tour.id, 'create', 'tour', tour.id, null, tour);
        return tour;
      });
    },

    updateTour(input: Tour): Tour {
      return write(() => {
        const old = getTour(input.id);
        if (!old) throw new Error(`Tour not found: ${input.id}`);
        const tour: Tour = { ...input, updatedAt: now() };
        db.run('UPDATE tours SET name = ?, startDate = ?, endDate = ?, startTime = ?, startedAt = ?, stoppedAt = ?, updatedAt = ?, updatedBy = ?, dirty = 1 WHERE id = ?', [
          tour.name, tour.startDate, tour.endDate, tour.startTime ?? null, tour.startedAt ?? null, tour.stoppedAt ?? null, tour.updatedAt, me(), tour.id,
        ]);
        log(tour.id, 'edit', 'tour', tour.id, old, tour);
        return tour;
      });
    },

    /**
     * The tour and all its people, expenses and money entries are marked deleted together, so sync can pass the delete on.
     * The activity rows stay but can no longer be reached, since the tour is hidden.
     */
    deleteTour(id: string): void {
      write(() => {
        const at = now();
        for (const table of ['transfers', 'expenses', 'members']) {
          db.run(`UPDATE ${table} SET deletedAt = ?, updatedAt = ?, updatedBy = ?, dirty = 1 WHERE tourId = ? AND deletedAt IS NULL`, [at, at, me(), id]);
        }
        db.run('UPDATE tours SET deletedAt = ?, updatedAt = ?, updatedBy = ?, dirty = 1 WHERE id = ?', [at, at, me(), id]);
        db.run('UPDATE packing_items SET deletedAt = ?, updatedAt = ? WHERE tourId = ? AND deletedAt IS NULL', [at, at, id]);
      });
    },

    /** Tour and its owner member are written in one transaction so a failure never leaves an ownerless tour. */
    createTourWithOwner(input: {
      name: string; startDate: string; endDate: string | null; ownerName: string; ownerHoldsPot?: boolean; startTime?: string | null;
    }): { tour: Tour; owner: Member } {
      const tourId = newId();
      const ownerId = newId();
      const tour: Tour = {
        id: tourId, name: input.name, startDate: input.startDate, endDate: input.endDate, ownerMemberId: ownerId, updatedAt: now(),
        startTime: input.startTime ?? null, startedAt: null, stoppedAt: null,
      };
      const owner: Member = {
        id: ownerId, tourId, name: input.ownerName, isPotHolder: !!input.ownerHoldsPot, isOwner: true, removed: false, personalFund: 0, note: '', updatedAt: now(),
      };
      return write(() => {
        db.run('INSERT INTO tours (id, name, startDate, endDate, ownerMemberId, updatedAt, createdBy, updatedBy, dirty, cloud, startTime) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)', [
          tour.id, tour.name, tour.startDate, tour.endDate, tour.ownerMemberId, tour.updatedAt, me(), me(), me() ? 1 : 0, tour.startTime ?? null,
        ]);
        log(tour.id, 'create', 'tour', tour.id, null, tour);
        // Signed in, the owner row is this account from the start, so the trip uploads as theirs.
        db.run('INSERT INTO members (id, tourId, name, isPotHolder, isOwner, removed, personalFund, updatedAt, userId, createdBy, updatedBy, dirty) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)', [
          owner.id, owner.tourId, owner.name, +owner.isPotHolder, +owner.isOwner, +owner.removed, owner.personalFund, owner.updatedAt, me(), me(), me(),
        ]);
        log(tour.id, 'create', 'member', owner.id, null, owner);
        return { tour, owner };
      });
    },

    addMember(input: NewMember): Member {
      const { userId = null, ...rest } = input;
      const member: Member = { ...rest, personalFund: input.personalFund ?? 0, note: input.note ?? '', id: newId(), updatedAt: now() };
      return write(() => {
        db.run('INSERT INTO members (id, tourId, name, isPotHolder, isOwner, removed, personalFund, note, updatedAt, userId, createdBy, updatedBy, dirty, fundDirty) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)', [
          member.id, member.tourId, member.name, +member.isPotHolder, +member.isOwner, +member.removed, member.personalFund, member.note, member.updatedAt, userId, me(), me(), member.personalFund ? 1 : 0,
        ]);
        log(member.tourId, 'create', 'member', member.id, null, member);
        return member;
      });
    },

    updateMember(input: Member): Member {
      return write(() => {
        const old = getMember(input.id);
        if (!old) throw new Error(`Member not found: ${input.id}`);
        const member: Member = { ...input, updatedAt: now() };
        const fundChanged = old.personalFund !== member.personalFund;
        const rowChanged = old.name !== member.name || old.isPotHolder !== member.isPotHolder || old.isOwner !== member.isOwner || old.removed !== member.removed || (old.note ?? '') !== (member.note ?? '');
        db.run('UPDATE members SET name = ?, isPotHolder = ?, isOwner = ?, removed = ?, personalFund = ?, note = ?, updatedAt = ?, updatedBy = ?, dirty = MAX(dirty, ?), fundDirty = MAX(fundDirty, ?) WHERE id = ?', [
          member.name, +member.isPotHolder, +member.isOwner, +member.removed, member.personalFund, member.note ?? '', member.updatedAt, me(), +rowChanged, +fundChanged, member.id,
        ]);
        log(member.tourId, 'edit', 'member', member.id, old, member);
        return member;
      });
    },

    listMembers: (tourId: string): Member[] =>
      db.all<MemberRow>(`SELECT ${MEMBER_COLS} FROM members WHERE tourId = ? AND deletedAt IS NULL ORDER BY rowid`, [tourId]).map(toMember),

    saveExpense(input: ExpenseInput): Expense {
      return write(() => {
        const old = input.id ? getExpense(input.id) : null;
        const e: Expense = { ...input, note: input.note ?? '', personalOf: input.personalOf ?? null, status: input.status ?? old?.status ?? 'approved', id: input.id ?? newId(), updatedAt: now() };
        const shares = JSON.stringify(e.shares);
        const payments = e.payments ? JSON.stringify(e.payments) : null;
        const note = e.note ?? '';
        if (old) {
          db.run('UPDATE expenses SET title = ?, category = ?, amount = ?, payerId = ?, shares = ?, personalOf = ?, payments = ?, departsAt = ?, note = ?, date = ?, status = ?, updatedAt = ?, updatedBy = ?, dirty = 1 WHERE id = ?', [
            e.title, e.category, e.amount, e.payerId, shares, e.personalOf, payments, e.departsAt ?? null, note, e.date, e.status, e.updatedAt, me(), e.id,
          ]);
        } else {
          db.run('INSERT INTO expenses (id, tourId, title, category, amount, payerId, shares, personalOf, payments, note, date, status, updatedAt, createdBy, updatedBy, dirty, departsAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)', [
            e.id, e.tourId, e.title, e.category, e.amount, e.payerId, shares, e.personalOf, payments, note, e.date, e.status, e.updatedAt, me(), me(), e.departsAt ?? null,
          ]);
        }
        log(e.tourId, old ? 'edit' : 'create', 'expense', e.id, old, e);
        return e;
      });
    },

    deleteExpense(id: string): void {
      write(() => {
        const old = getExpense(id);
        if (!old) throw new Error(`Expense not found: ${id}`);
        const at = now();
        db.run('UPDATE expenses SET deletedAt = ?, updatedAt = ?, updatedBy = ?, dirty = 1 WHERE id = ?', [at, at, me(), id]);
        log(old.tourId, 'delete', 'expense', id, old, null);
      });
    },

    listExpenses: (tourId: string): Expense[] =>
      db.all<ExpenseRow>(`SELECT ${EXPENSE_COLS} FROM expenses WHERE tourId = ? AND deletedAt IS NULL ORDER BY date, rowid`, [tourId]).map(toExpense),

    saveTransfer(input: TransferInput): Transfer {
      return write(() => {
        const old = input.id ? getTransfer(input.id) : null;
        const t: Transfer = { ...input, status: input.status ?? old?.status ?? 'approved', id: input.id ?? newId(), updatedAt: now() };
        if (old) {
          db.run('UPDATE transfers SET fromId = ?, toId = ?, amount = ?, kind = ?, date = ?, note = ?, status = ?, updatedAt = ?, updatedBy = ?, dirty = 1 WHERE id = ?', [
            t.fromId, t.toId, t.amount, t.kind, t.date, t.note, t.status, t.updatedAt, me(), t.id,
          ]);
        } else {
          db.run('INSERT INTO transfers (id, tourId, fromId, toId, amount, kind, date, note, status, updatedAt, createdBy, updatedBy, dirty) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)', [
            t.id, t.tourId, t.fromId, t.toId, t.amount, t.kind, t.date, t.note, t.status, t.updatedAt, me(), me(),
          ]);
        }
        log(t.tourId, old ? 'edit' : 'create', 'transfer', t.id, old, t);
        return t;
      });
    },

    deleteTransfer(id: string): void {
      write(() => {
        const old = getTransfer(id);
        if (!old) throw new Error(`Transfer not found: ${id}`);
        const at = now();
        db.run('UPDATE transfers SET deletedAt = ?, updatedAt = ?, updatedBy = ?, dirty = 1 WHERE id = ?', [at, at, me(), id]);
        log(old.tourId, 'delete', 'transfer', id, old, null);
      });
    },

    listTransfers: (tourId: string): Transfer[] =>
      db.all<Transfer>(`SELECT ${TRANSFER_COLS} FROM transfers WHERE tourId = ? AND deletedAt IS NULL ORDER BY date, rowid`, [tourId]),

    /** Changes only a money entry's note. */
    updateTransferNote(id: string, note: string): Transfer {
      const old = getTransfer(id);
      if (!old) throw new Error(`Transfer not found: ${id}`);
      return this.saveTransfer({ ...old, note });
    },

    listAttachments: (ownerType: OwnerType, ownerId: string): Attachment[] =>
      db.all<Attachment>(`SELECT ${ATTACHMENT_COLS} FROM attachments WHERE ownerType = ? AND ownerId = ? ORDER BY position, rowid`, [ownerType, ownerId]),

    listTourAttachments: (tourId: string): Attachment[] =>
      db.all<Attachment>(`SELECT ${ATTACHMENT_COLS} FROM attachments WHERE tourId = ? ORDER BY ownerId, position, rowid`, [tourId]),

    addAttachment(a: { tourId: string; ownerType: OwnerType; ownerId: string; file: string }): Attachment {
      const position = db.all<{ n: number }>('SELECT COUNT(*) AS n FROM attachments WHERE ownerType = ? AND ownerId = ?', [a.ownerType, a.ownerId])[0].n;
      const row: Attachment = { ...a, id: newId(), position };
      db.run('INSERT INTO attachments (id, tourId, ownerType, ownerId, file, position, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)', [
        row.id, row.tourId, row.ownerType, row.ownerId, row.file, row.position, now(),
      ]);
      return row;
    },

    removeAttachment(id: string): void {
      db.run('DELETE FROM attachments WHERE id = ?', [id]);
    },

    /** Unpacked first, each group in the order the items were added. */
    listPacking: (tourId: string): PackingItem[] =>
      db.all<Omit<PackingItem, 'packed'> & { packed: number }>(`SELECT ${PACKING_COLS} FROM packing_items WHERE tourId = ? AND deletedAt IS NULL ORDER BY packed, rowid`, [tourId])
        .map((r) => ({ ...r, packed: !!r.packed })),

    /** The item as stored, deleted or not, so an Undo can find it. */
    findPackingItem: (id: string): { tourId: string; name: string } | undefined =>
      db.all<{ tourId: string; name: string }>('SELECT tourId, name FROM packing_items WHERE id = ?', [id])[0],

    addPackingItem(tourId: string, name: string): PackingItem {
      const item: PackingItem = { id: newId(), tourId, name, packed: false, updatedAt: now() };
      db.run('INSERT INTO packing_items (id, tourId, name, packed, updatedAt) VALUES (?, ?, ?, 0, ?)', [item.id, tourId, name, item.updatedAt]);
      return item;
    },

    setPacked(id: string, packed: boolean): void {
      db.run('UPDATE packing_items SET packed = ?, updatedAt = ? WHERE id = ?', [+packed, now(), id]);
    },

    setPackingDeleted(id: string, deleted: boolean): void {
      const at = now();
      db.run('UPDATE packing_items SET deletedAt = ?, updatedAt = ? WHERE id = ?', [deleted ? at : null, at, id]);
    },

    transaction: <T>(fn: () => T): T => db.transaction(fn),

    listActivity: (tourId: string): ActivityEntry[] =>
      db.all<ActivityEntry>(`SELECT ${ACTIVITY_COLS} FROM activity WHERE tourId = ? ORDER BY rowid`, [tourId]),
  };
}

export type Repo = ReturnType<typeof createRepo>;
