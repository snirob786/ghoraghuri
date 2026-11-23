import type { EntryStatus, Expense, Member, Tour, Transfer } from '../money/types';
import { ACTIVITY_COLS, EXPENSE_COLS, MEMBER_COLS, TOUR_COLS, TRANSFER_COLS } from './columns';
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
type NewMember = Omit<Member, 'id' | 'updatedAt' | 'personalFund'> & { personalFund?: number };
type ExpenseInput = Omit<Expense, 'id' | 'updatedAt' | 'personalOf' | 'status'> & { id?: string; personalOf?: string | null; status?: EntryStatus };
type TransferInput = Omit<Transfer, 'id' | 'updatedAt' | 'status'> & { id?: string; status?: EntryStatus };

interface MemberRow extends Omit<Member, 'isPotHolder' | 'isOwner' | 'removed'> {
  isPotHolder: number;
  isOwner: number;
  removed: number;
}
interface ExpenseRow extends Omit<Expense, 'shares'> {
  shares: string;
}

const toMember = (r: MemberRow): Member => ({ ...r, isPotHolder: !!r.isPotHolder, isOwner: !!r.isOwner, removed: !!r.removed });
const toExpense = (r: ExpenseRow): Expense => ({ ...r, personalOf: r.personalOf ?? null, shares: JSON.parse(r.shares) });

export function createRepo(db: Db, newId: () => string, now: () => string) {
  function log(tourId: string, action: ActivityAction, entityType: EntityType, entityId: string, oldValue: unknown, newValue: unknown) {
    db.run(
      'INSERT INTO activity (id, tourId, action, entityType, entityId, oldValue, newValue, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [
        newId(), tourId, action, entityType, entityId,
        oldValue === null ? null : JSON.stringify(oldValue),
        newValue === null ? null : JSON.stringify(newValue),
        now(),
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
    getExpense,
    getTransfer,

    listTours: (): Tour[] => db.all<Tour>(`SELECT ${TOUR_COLS} FROM tours WHERE deletedAt IS NULL ORDER BY startDate DESC, rowid DESC`),

    createTour(input: NewTour): Tour {
      const tour: Tour = { ...input, id: newId(), updatedAt: now() };
      return db.transaction(() => {
        db.run('INSERT INTO tours (id, name, startDate, endDate, ownerMemberId, updatedAt) VALUES (?, ?, ?, ?, ?, ?)', [
          tour.id, tour.name, tour.startDate, tour.endDate, tour.ownerMemberId, tour.updatedAt,
        ]);
        log(tour.id, 'create', 'tour', tour.id, null, tour);
        return tour;
      });
    },

    updateTour(input: Tour): Tour {
      return db.transaction(() => {
        const old = getTour(input.id);
        if (!old) throw new Error(`Tour not found: ${input.id}`);
        const tour: Tour = { ...input, updatedAt: now() };
        db.run('UPDATE tours SET name = ?, startDate = ?, endDate = ?, updatedAt = ? WHERE id = ?', [
          tour.name, tour.startDate, tour.endDate, tour.updatedAt, tour.id,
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
      db.transaction(() => {
        const at = now();
        for (const table of ['transfers', 'expenses', 'members']) {
          db.run(`UPDATE ${table} SET deletedAt = ?, updatedAt = ? WHERE tourId = ? AND deletedAt IS NULL`, [at, at, id]);
        }
        db.run('UPDATE tours SET deletedAt = ?, updatedAt = ? WHERE id = ?', [at, at, id]);
      });
    },

    /** Tour and its owner member are written in one transaction so a failure never leaves an ownerless tour. */
    createTourWithOwner(input: {
      name: string; startDate: string; endDate: string | null; ownerName: string; ownerHoldsPot?: boolean;
    }): { tour: Tour; owner: Member } {
      const tourId = newId();
      const ownerId = newId();
      const tour: Tour = {
        id: tourId, name: input.name, startDate: input.startDate, endDate: input.endDate, ownerMemberId: ownerId, updatedAt: now(),
      };
      const owner: Member = {
        id: ownerId, tourId, name: input.ownerName, isPotHolder: !!input.ownerHoldsPot, isOwner: true, removed: false, personalFund: 0, updatedAt: now(),
      };
      return db.transaction(() => {
        db.run('INSERT INTO tours (id, name, startDate, endDate, ownerMemberId, updatedAt) VALUES (?, ?, ?, ?, ?, ?)', [
          tour.id, tour.name, tour.startDate, tour.endDate, tour.ownerMemberId, tour.updatedAt,
        ]);
        log(tour.id, 'create', 'tour', tour.id, null, tour);
        db.run('INSERT INTO members (id, tourId, name, isPotHolder, isOwner, removed, personalFund, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
          owner.id, owner.tourId, owner.name, +owner.isPotHolder, +owner.isOwner, +owner.removed, owner.personalFund, owner.updatedAt,
        ]);
        log(tour.id, 'create', 'member', owner.id, null, owner);
        return { tour, owner };
      });
    },

    addMember(input: NewMember): Member {
      const member: Member = { ...input, personalFund: input.personalFund ?? 0, id: newId(), updatedAt: now() };
      return db.transaction(() => {
        db.run('INSERT INTO members (id, tourId, name, isPotHolder, isOwner, removed, personalFund, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
          member.id, member.tourId, member.name, +member.isPotHolder, +member.isOwner, +member.removed, member.personalFund, member.updatedAt,
        ]);
        log(member.tourId, 'create', 'member', member.id, null, member);
        return member;
      });
    },

    updateMember(input: Member): Member {
      return db.transaction(() => {
        const old = getMember(input.id);
        if (!old) throw new Error(`Member not found: ${input.id}`);
        const member: Member = { ...input, updatedAt: now() };
        db.run('UPDATE members SET name = ?, isPotHolder = ?, isOwner = ?, removed = ?, personalFund = ?, updatedAt = ? WHERE id = ?', [
          member.name, +member.isPotHolder, +member.isOwner, +member.removed, member.personalFund, member.updatedAt, member.id,
        ]);
        log(member.tourId, 'edit', 'member', member.id, old, member);
        return member;
      });
    },

    listMembers: (tourId: string): Member[] =>
      db.all<MemberRow>(`SELECT ${MEMBER_COLS} FROM members WHERE tourId = ? AND deletedAt IS NULL ORDER BY rowid`, [tourId]).map(toMember),

    saveExpense(input: ExpenseInput): Expense {
      return db.transaction(() => {
        const old = input.id ? getExpense(input.id) : null;
        const e: Expense = { ...input, personalOf: input.personalOf ?? null, status: input.status ?? old?.status ?? 'approved', id: input.id ?? newId(), updatedAt: now() };
        const shares = JSON.stringify(e.shares);
        if (old) {
          db.run('UPDATE expenses SET title = ?, category = ?, amount = ?, payerId = ?, shares = ?, personalOf = ?, date = ?, status = ?, updatedAt = ? WHERE id = ?', [
            e.title, e.category, e.amount, e.payerId, shares, e.personalOf, e.date, e.status, e.updatedAt, e.id,
          ]);
        } else {
          db.run('INSERT INTO expenses (id, tourId, title, category, amount, payerId, shares, personalOf, date, status, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [
            e.id, e.tourId, e.title, e.category, e.amount, e.payerId, shares, e.personalOf, e.date, e.status, e.updatedAt,
          ]);
        }
        log(e.tourId, old ? 'edit' : 'create', 'expense', e.id, old, e);
        return e;
      });
    },

    deleteExpense(id: string): void {
      db.transaction(() => {
        const old = getExpense(id);
        if (!old) throw new Error(`Expense not found: ${id}`);
        const at = now();
        db.run('UPDATE expenses SET deletedAt = ?, updatedAt = ? WHERE id = ?', [at, at, id]);
        log(old.tourId, 'delete', 'expense', id, old, null);
      });
    },

    listExpenses: (tourId: string): Expense[] =>
      db.all<ExpenseRow>(`SELECT ${EXPENSE_COLS} FROM expenses WHERE tourId = ? AND deletedAt IS NULL ORDER BY date, rowid`, [tourId]).map(toExpense),

    saveTransfer(input: TransferInput): Transfer {
      return db.transaction(() => {
        const old = input.id ? getTransfer(input.id) : null;
        const t: Transfer = { ...input, status: input.status ?? old?.status ?? 'approved', id: input.id ?? newId(), updatedAt: now() };
        if (old) {
          db.run('UPDATE transfers SET fromId = ?, toId = ?, amount = ?, kind = ?, date = ?, note = ?, status = ?, updatedAt = ? WHERE id = ?', [
            t.fromId, t.toId, t.amount, t.kind, t.date, t.note, t.status, t.updatedAt, t.id,
          ]);
        } else {
          db.run('INSERT INTO transfers (id, tourId, fromId, toId, amount, kind, date, note, status, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [
            t.id, t.tourId, t.fromId, t.toId, t.amount, t.kind, t.date, t.note, t.status, t.updatedAt,
          ]);
        }
        log(t.tourId, old ? 'edit' : 'create', 'transfer', t.id, old, t);
        return t;
      });
    },

    deleteTransfer(id: string): void {
      db.transaction(() => {
        const old = getTransfer(id);
        if (!old) throw new Error(`Transfer not found: ${id}`);
        const at = now();
        db.run('UPDATE transfers SET deletedAt = ?, updatedAt = ? WHERE id = ?', [at, at, id]);
        log(old.tourId, 'delete', 'transfer', id, old, null);
      });
    },

    listTransfers: (tourId: string): Transfer[] =>
      db.all<Transfer>(`SELECT ${TRANSFER_COLS} FROM transfers WHERE tourId = ? AND deletedAt IS NULL ORDER BY date, rowid`, [tourId]),

    listActivity: (tourId: string): ActivityEntry[] =>
      db.all<ActivityEntry>(`SELECT ${ACTIVITY_COLS} FROM activity WHERE tourId = ? ORDER BY rowid`, [tourId]),
  };
}

export type Repo = ReturnType<typeof createRepo>;
