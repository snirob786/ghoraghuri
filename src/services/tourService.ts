import type { ActivityEntry, Repo } from '../db/repo';
import { now, isRealDate } from '../features/expenses/dates';
import { computeBalances, expensesNeedingPayer, paidFromOf, potStatus } from '../money/balances';
import { checkPayments, paymentsOf } from '../money/payments';
import { settlePayments } from '../money/settle';
import type { Payment } from '../money/settle';
import { checkCustomSplit, equalSplit } from '../money/split';
import { formatTaka } from '../money/taka';
import type { Attachment, EntryStatus, Expense, ExpensePayment, Member, OwnerType, PackingItem, Paisa, Tour, Transfer } from '../money/types';

export type { ActivityEntry };

export const MAX_MEMBERS = 15;
/** Photos one entry can hold. */
export const MAX_PHOTOS = 10;
const MAX_NOTE = 2000;
export const MAX_PACKING_NAME = 60;

function cleanNote(note: string): string {
  const trimmed = note.trim();
  if (trimmed.length > MAX_NOTE) throw new ValidationError(`A note can have up to ${MAX_NOTE} characters.`);
  return trimmed;
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class MemberHasBalanceError extends Error {
  constructor(public readonly memberName: string, public readonly balance: Paisa) {
    super(
      balance > 0
        ? `${memberName} is still owed ${formatTaka(balance)}. Settle up before removing them.`
        : `${memberName} still owes ${formatTaka(-balance)}. Settle up before removing them.`,
    );
    this.name = 'MemberHasBalanceError';
  }
}

/** The phone's local day (YYYY-MM-DD) of a stored moment, so a tour started at 11 pm counts from that evening's date. */
function localDay(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export interface ExpenseInput {
  tourId: string;
  title: string;
  category: string;
  amount: Paisa;
  /** Who paid, when `payments` is not given (and whose money, for a personal expense). */
  payerId?: string;
  /** What has been paid so far to the seller; the rest is still due. An empty list means booked, nothing paid. */
  payments?: ExpensePayment[];
  sharedBy: string[];
  customShares?: Record<string, Paisa>;
  /** Paid from `payerId`'s own personal money: not split, and kept out of the tour's balances and totals. */
  personal?: boolean;
  date: string;
  /** Free text; left out on an edit keeps the old one. */
  note?: string;
  /** Transport only, "YYYY-MM-DDTHH:MM"; null clears it, left out on an edit keeps the old one. */
  departsAt?: string | null;
}

export interface TourSummary {
  members: Member[];
  expenses: Expense[];
  transfers: Transfer[];
  balances: Record<string, Paisa>;
  /** Costs shared but not yet paid to the sellers (hotels, vendors). Members' balances plus this add up to zero. */
  due: Paisa;
  addsUp: boolean;
  pots: Record<string, Paisa>;
  /** The tour budget: money added to it, what shared expenses have used, and what is left. */
  budget: { total: Paisa; spent: Paisa; left: Paisa };
  /** What each person has put into the treasure (their own figure, apart from personal money). */
  contributed: Record<string, Paisa>;
  /**
   * The local day the tour started, or null before it starts. A treasurer's payment from that day on comes from the
   * treasure unless marked as an advance; one before it is their own advance.
   */
  treasureSince: string | null;
  /** Expenses entered before the tour started: on the start day itself their treasurer payments are still advances. */
  enteredBeforeStart: string[];
  /** What each person paid sellers themselves (bookings, or anything not from the treasure): their advances. */
  advances: Record<string, Paisa>;
  /** What the treasurers paid sellers out of the treasure. */
  treasureSpent: Paisa;
  /** Personal expenses (not in `expenses`, balances or totals). */
  personalExpenses: Expense[];
  /** Each person's own money for this tour: what they set aside, spent on personal expenses, and left. */
  personal: Record<string, { fund: Paisa; spent: Paisa; left: Paisa }>;
  /** Tour entries a member logged that wait for a treasurer: not in any figure above. */
  waiting: { expenses: Expense[]; transfers: Transfer[] };
  needsPayer: Expense[];
  payments: Payment[];
  settled: boolean;
  reopened: boolean;
}

function requireAmount(amount: Paisa) {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new ValidationError('Amount must be greater than zero.');
}

/** "HH:MM" on a 24-hour clock. */
const isRealTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** A departure to store: only a transport expense has one. */
function departure(category: string, value: string | null | undefined): { departsAt?: string } {
  if (category !== 'Transport' || !value) return {};
  const [day, time] = value.split('T');
  if (!isRealDate(day) || !isRealTime(time ?? '')) throw new ValidationError('Choose a real departure time.');
  return { departsAt: value };
}

export function createTourService(repo: Repo) {
  function requireTour(tourId: string): Tour {
    const tour = repo.getTour(tourId);
    if (!tour) throw new ValidationError('Tour not found.');
    return tour;
  }

  /** Tour money a plain member logs on a cloud trip waits for a treasurer (design §6); undefined keeps the default. */
  const statusFor = (tourId: string, ownMoney: boolean): EntryStatus | undefined =>
    ownMoney ? 'approved' : repo.myRole(tourId) === 'member' ? 'waiting' : undefined;

  function memberMap(tourId: string): Map<string, Member> {
    return new Map(repo.listMembers(tourId).map((m) => [m.id, m]));
  }

  /** `keep` lists member ids already on the expense being edited, which may be removed members. */
  function buildExpense(input: ExpenseInput, keep: Set<string>) {
    const title = input.title.trim();
    if (!title) throw new ValidationError('Title is required.');
    requireAmount(input.amount);
    const paying = input.personal ? undefined : input.payments;
    if (!paying && !input.payerId) throw new ValidationError(input.personal ? 'Choose whose personal money it is.' : 'Choose who paid.');
    if (input.personal) {
      const m = memberMap(input.tourId).get(input.payerId!);
      if (!m || (m.removed && !keep.has(input.payerId!))) throw new ValidationError('That person is not a member of this tour.');
      return { tourId: input.tourId, title, category: input.category, amount: input.amount, payerId: input.payerId!, shares: {}, personalOf: input.payerId!, date: input.date };
    }
    if (input.sharedBy.length === 0) throw new ValidationError('Choose at least one person to share the expense.');
    const members = memberMap(input.tourId);
    const usable = (id: string) => {
      const m = members.get(id);
      return !!m && (!m.removed || keep.has(id));
    };
    if (paying) {
      const check = checkPayments(input.amount, paying);
      if (!check.ok) {
        throw new ValidationError(
          check.reason === 'payer'
            ? 'Choose who paid.'
            : check.reason === 'amount'
              ? 'Each payment must be greater than zero.'
              : check.reason === 'refund'
                ? 'Refunds add up to more than was paid.'
                : 'Payments add up to more than the cost.',
        );
      }
      if (!paying.every((q) => isRealDate(q.date))) throw new ValidationError('Each payment needs a real date.');
      if (!paying.every((q) => q.kind === 'advance' || q.kind === 'balance' || q.kind === 'full' || q.kind === 'refund')) {
        throw new ValidationError('Each payment must be an advance, a balance or paid in full.');
      }
      if (!paying.every((q) => q.from === undefined || q.from === 'tour' || q.from === 'own')) {
        throw new ValidationError('Each payment is from the treasure or the payer\'s own advance.');
      }
      if (!paying.every((q) => usable(q.payerId))) throw new ValidationError('The payer is not a member of this tour.');
    } else if (!usable(input.payerId!)) throw new ValidationError('The payer is not a member of this tour.');
    if (new Set(input.sharedBy).size !== input.sharedBy.length) throw new ValidationError('Duplicate people in the split.');
    if (!input.sharedBy.every(usable)) throw new ValidationError('Everyone sharing must be a member of this tour.');

    let shares: Record<string, Paisa>;
    if (input.customShares) {
      const keys = Object.keys(input.customShares);
      if (keys.length !== input.sharedBy.length || !keys.every((k) => input.sharedBy.includes(k))) {
        throw new ValidationError('Custom shares must cover exactly the people sharing the expense.');
      }
      if (!checkCustomSplit(input.amount, input.customShares).ok) {
        throw new ValidationError('Custom shares must add up to the expense amount.');
      }
      shares = { ...input.customShares };
    } else {
      shares = equalSplit(input.amount, input.sharedBy);
    }
    const base = { tourId: input.tourId, title, category: input.category, amount: input.amount, shares, personalOf: null, date: input.date };
    return paying
      ? { ...base, payerId: paying[0]?.payerId ?? null, payments: paying.map((q) => ({ ...q })) }
      : { ...base, payerId: input.payerId! };
  }

  /** Entries that count: everything approved, plus personal expenses, which never wait. The rest waits for a treasurer. */
  function counted(tourId: string) {
    const counts = (x: { status: string; personalOf?: string | null }) => x.status === 'approved' || !!x.personalOf;
    const expenses = repo.listExpenses(tourId);
    const transfers = repo.listTransfers(tourId);
    return {
      expenses: expenses.filter(counts),
      transfers: transfers.filter(counts),
      waiting: { expenses: expenses.filter((e) => !counts(e)), transfers: transfers.filter((t) => !counts(t)) },
    };
  }

  /** True when `delta` moves the person's balance toward zero without passing it: all a removed person may do. */
  function settlesBalance(tourId: string, memberId: string, delta: Paisa): boolean {
    const { balances } = computeBalances(repo.listMembers(tourId), counted(tourId).expenses, counted(tourId).transfers);
    const balance = balances[memberId] ?? 0;
    return balance * delta < 0 && Math.abs(delta) <= Math.abs(balance);
  }

  function recordTransfer(
    tourId: string, fromId: string, toId: string, amount: Paisa, date: string, kind: Transfer['kind'], note: string,
  ): Transfer {
    requireAmount(amount);
    // The treasurer may add their own money to the budget; every other transfer needs two different people.
    if (fromId === toId && kind !== 'contribution') throw new ValidationError('Sender and receiver must be different people.');
    const members = memberMap(tourId);
    if (!members.has(fromId) || !members.has(toId)) throw new ValidationError('Both people must be members of this tour.');
    for (const id of [fromId, toId]) {
      const { removed, name } = members.get(id)!;
      if (removed && !(kind === 'payment' && settlesBalance(tourId, id, id === fromId ? amount : -amount))) {
        throw new ValidationError(`${name} was removed from this tour.`);
      }
    }
    if (kind === 'contribution' && !members.get(toId)!.isPotHolder) {
      throw new ValidationError('Money for the tour budget goes to the treasurer.');
    }
    return repo.saveTransfer({ tourId, fromId, toId, amount, kind, date, note: cleanNote(note), status: statusFor(tourId, fromId === toId) });
  }

  /** True when an expense or a contribution changed after the most recent payment was recorded. */
  function changedAfterLastPayment(tourId: string): boolean {
    // Unreadable snapshots count as no information: kindOf is undefined, and an expense is treated as shared.
    const snapshot = (json: string | null): { kind?: unknown; personalOf?: unknown } | undefined => {
      if (!json) return undefined;
      try {
        const v: unknown = JSON.parse(json);
        return typeof v === 'object' && v !== null ? (v as { kind?: unknown; personalOf?: unknown }) : undefined;
      } catch {
        return undefined;
      }
    };
    const kindOf = (json: string | null): unknown => snapshot(json)?.kind;
    // A transfer edit counts only when it moved money: a changed note (or photos) leaves every balance as it was.
    const moneyMoved = (a: { action: string; oldValue: string | null; newValue: string | null }): boolean => {
      if (a.action !== 'edit') return true;
      const o = snapshot(a.oldValue) as Record<string, unknown> | undefined;
      const n = snapshot(a.newValue) as Record<string, unknown> | undefined;
      if (!o || !n) return true;
      return (['amount', 'fromId', 'toId', 'kind'] as const).some((k) => o[k] !== n[k]);
    };
    // Personal expenses never change who owes whom, so they must not "reopen" a settled tour.
    const isPersonal = (json: string | null): boolean => snapshot(json)?.personalOf != null;
    const log = repo.listActivity(tourId);
    let lastPayment = -1;
    log.forEach((a, i) => {
      if (a.entityType === 'transfer' && a.action !== 'delete' && kindOf(a.newValue) === 'payment' && moneyMoved(a)) lastPayment = i;
    });
    return log
      .slice(lastPayment + 1)
      .some(
        (a) =>
          // Shared before or after the change: either way it moved someone's balance.
          // A value the entry should have but a restore could not read counts as a change: the safe side.
          (a.entityType === 'expense' &&
            ((a.action !== 'delete' && a.newValue === null) ||
              (a.action !== 'create' && a.oldValue === null) ||
              [a.oldValue, a.newValue].some((v) => v !== null && !isPersonal(v)))) ||
          (a.entityType === 'transfer' && kindOf(a.action === 'delete' ? a.oldValue : a.newValue) === 'contribution' && moneyMoved(a)),
      );
  }

  function applyPhotos(tourId: string, ownerType: OwnerType, ownerId: string, files: string[]): void {
    if (files.length > MAX_PHOTOS) throw new ValidationError(`An entry can have up to ${MAX_PHOTOS} photos.`);
    const have = repo.listAttachments(ownerType, ownerId);
    const keep = new Set(files);
    for (const a of have) if (!keep.has(a.file)) repo.removeAttachment(a.id);
    const stored = new Set(have.filter((a) => keep.has(a.file)).map((a) => a.file));
    for (const file of files) if (!stored.has(file)) repo.addAttachment({ tourId, ownerType, ownerId, file });
  }

  function requireRunsMoney(tourId: string) {
    if (!repo.access(tourId).runsMoney) throw new ValidationError('Only a treasurer or the owner can do this.');
  }
  function requireWaiting<T extends { tourId: string; status: EntryStatus }>(entry: T | null): T {
    if (!entry || entry.status !== 'waiting') throw new ValidationError('This entry is not waiting any more.');
    requireRunsMoney(entry.tourId);
    return entry;
  }

  const onList = (tourId: string, name: string) => repo.listPacking(tourId).some((i) => i.name.toLowerCase() === name.toLowerCase());

  const service = {
    packingList(tourId: string): PackingItem[] {
      return repo.listPacking(tourId);
    },

    addPackingItem(tourId: string, name: string): PackingItem {
      requireTour(tourId);
      const trimmed = name.trim();
      if (!trimmed) throw new ValidationError('Type what to pack.');
      if (trimmed.length > MAX_PACKING_NAME) throw new ValidationError(`An item can have up to ${MAX_PACKING_NAME} characters.`);
      if (onList(tourId, trimmed)) throw new ValidationError(`${trimmed} is already on the list.`);
      return repo.addPackingItem(tourId, trimmed);
    },

    setPacked(id: string, packed: boolean): void {
      repo.setPacked(id, packed);
    },

    removePackingItem(id: string): void {
      repo.setPackingDeleted(id, true);
    },

    /** The Undo of a removal. Refused if the same name is on the list again; nothing to do once the tour is gone. */
    restorePackingItem(id: string): void {
      const item = repo.findPackingItem(id);
      if (!item || !repo.getTour(item.tourId)) return;
      if (onList(item.tourId, item.name)) throw new ValidationError(`${item.name} is already on the list.`);
      repo.setPackingDeleted(id, false);
    },

    /** Other tours that have a list to copy. */
    packingSources(tourId: string): { id: string; name: string; count: number }[] {
      return repo.listTours()
        .filter((t) => t.id !== tourId)
        .map((t) => ({ id: t.id, name: t.name, count: repo.listPacking(t.id).length }))
        .filter((s) => s.count > 0);
    },

    /** Adds the other tour's items, unticked, skipping names already listed. Returns how many were added. */
    copyPacking(fromTourId: string, toTourId: string): number {
      requireTour(toTourId);
      return repo.transaction(() => {
        let added = 0;
        for (const { name } of repo.listPacking(fromTourId)) {
          if (onList(toTourId, name)) continue;
          repo.addPackingItem(toTourId, name);
          added += 1;
        }
        return added;
      });
    },

    access: (tourId: string) => repo.access(tourId),

    /** Entries waiting for a treasurer that this account deals with: all of them for a treasurer or the owner, else only their own. */
    waitingEntries(tourId: string): TourSummary['waiting'] {
      const { waiting } = counted(tourId);
      if (repo.access(tourId).runsMoney) return waiting;
      const mine = repo.myEntries(tourId);
      return { expenses: waiting.expenses.filter((e) => mine.has(e.id)), transfers: waiting.transfers.filter((t) => mine.has(t.id)) };
    },

    /** It counts from now on; the repo logs the change. The screen checks for internet first (design §6). */
    approveEntry(kind: 'expense' | 'transfer', id: string): void {
      if (kind === 'expense') repo.saveExpense({ ...requireWaiting(repo.getExpense(id)), status: 'approved' });
      else repo.saveTransfer({ ...requireWaiting(repo.getTransfer(id)), status: 'approved' });
    },

    /** Rejecting marks the entry deleted, which is logged. */
    rejectEntry(kind: 'expense' | 'transfer', id: string): void {
      if (kind === 'expense') repo.deleteExpense(requireWaiting(repo.getExpense(id)).id);
      else repo.deleteTransfer(requireWaiting(repo.getTransfer(id)).id);
    },

    /**
     * The earliest shared transport leaving on the start date or the night before, which stands in for a start
     * time the tour lacks. Later departures are the way on or back.
     */
    firstDeparture(tourId: string): { title: string; departsAt: string } | null {
      const { startDate } = requireTour(tourId);
      const eve = new Date(Date.parse(`${startDate}T00:00:00Z`) - 86_400_000);
      const from = Number.isNaN(eve.getTime()) ? startDate : eve.toISOString().slice(0, 10);
      const [first] = counted(tourId)
        .expenses.filter((e) => !e.personalOf && e.departsAt && e.departsAt.slice(0, 10) >= from && e.departsAt.slice(0, 10) <= startDate)
        .sort((a, b) => a.departsAt!.localeCompare(b.departsAt!));
      return first ? { title: first.title, departsAt: first.departsAt! } : null;
    },

    listTours(): Tour[] {
      return repo.listTours();
    },

    getTour(id: string): Tour | undefined {
      return repo.getTour(id) ?? undefined;
    },

    listActivity(tourId: string): ActivityEntry[] {
      return repo.listActivity(tourId);
    },

    startTour(name: string, ownerName: string, startDate: string, endDate?: string, ownerHoldsPot = false, startTime: string | null = null): Tour {
      const tourName = name.trim();
      const owner = ownerName.trim();
      if (!tourName) throw new ValidationError('Tour name is required.');
      if (!owner) throw new ValidationError('Owner name is required.');
      if (startTime !== null && !isRealTime(startTime)) throw new ValidationError('Choose a real time.');
      return repo.createTourWithOwner({ name: tourName, startDate, endDate: endDate ?? null, ownerName: owner, ownerHoldsPot, startTime }).tour;
    },

    updateTour(tourId: string, change: { name: string; startDate: string; endDate: string | null; startTime?: string | null }): Tour {
      const tour = requireTour(tourId);
      const name = change.name.trim();
      const { startDate, endDate } = change;
      if (!name) throw new ValidationError('Tour name is required.');
      if (!isRealDate(startDate) || (endDate !== null && !isRealDate(endDate))) throw new ValidationError('Choose a real date.');
      if (endDate !== null && endDate < startDate) throw new ValidationError('The end date is before the start date.');
      const startTime = change.startTime !== undefined ? change.startTime : (tour.startTime ?? null);
      if (startTime !== null && !isRealTime(startTime)) throw new ValidationError('Choose a real time.');
      if (tour.startedAt && (startDate !== tour.startDate || startTime !== (tour.startTime ?? null))) {
        throw new ValidationError('This tour has started, so its start cannot be changed. Mark it as not started first.');
      }
      if (name === tour.name && startDate === tour.startDate && endDate === tour.endDate && startTime === (tour.startTime ?? null)) return tour;
      return repo.updateTour({ ...tour, name, startDate, endDate, startTime });
    },

    /** The journey begins now. Planned dates are left as they are. A running or finished tour keeps its start. */
    startNow(tourId: string): void {
      const tour = requireTour(tourId);
      if (!tour.startedAt) repo.updateTour({ ...tour, startedAt: now().toISOString(), stoppedAt: null });
    },

    stopTour(tourId: string): void {
      const tour = requireTour(tourId);
      if (!tour.startedAt) throw new ValidationError('This tour has not started.');
      if (!tour.stoppedAt) repo.updateTour({ ...tour, stoppedAt: now().toISOString() });
    },

    /** Takes back a stop. */
    resumeTour(tourId: string): void {
      const tour = requireTour(tourId);
      if (tour.stoppedAt) repo.updateTour({ ...tour, stoppedAt: null });
    },

    /** Takes back a start made by mistake. */
    markNotStarted(tourId: string): void {
      const tour = requireTour(tourId);
      if (tour.startedAt) repo.updateTour({ ...tour, startedAt: null, stoppedAt: null });
    },

    /** Puts back the start and stop that markNotStarted cleared. */
    restoreJourney(tourId: string, startedAt: string, stoppedAt: string | null): void {
      const tour = requireTour(tourId);
      if (!tour.startedAt) repo.updateTour({ ...tour, startedAt, stoppedAt });
    },

    /** Permanent: the tour with its people, expenses, money entries and activity log. Other tours are untouched. */
    deleteTour(tourId: string): void {
      requireTour(tourId);
      repo.deleteTour(tourId);
    },

    /** `userId` links the new person to an account found by search (shared trips only). */
    addMember(tourId: string, name: string, isPotHolder: boolean, userId: string | null = null, note = ''): Member {
      requireTour(tourId);
      const trimmed = name.trim();
      if (!trimmed) throw new ValidationError('Member name is required.');
      const existing = repo.listMembers(tourId);
      if (existing.some((m) => !m.removed && m.name.toLowerCase() === trimmed.toLowerCase())) {
        throw new ValidationError(`${trimmed} is already on this tour.`);
      }
      if (existing.filter((m) => !m.removed).length >= MAX_MEMBERS) {
        throw new ValidationError(`A tour can have at most ${MAX_MEMBERS} members.`);
      }
      return repo.addMember({ tourId, name: trimmed, isPotHolder, isOwner: false, removed: false, userId, note: cleanNote(note) });
    },

    removeMember(tourId: string, memberId: string): Member {
      const member = memberMap(tourId).get(memberId);
      if (!member) throw new ValidationError('Member not found.');
      if (member.isOwner) throw new ValidationError('The tour owner cannot be removed.');
      if (member.removed) return member;
      const { expenses, transfers } = counted(tourId);
      const { balances } = computeBalances(repo.listMembers(tourId), expenses, transfers);
      const balance = balances[memberId] ?? 0;
      if (balance !== 0) throw new MemberHasBalanceError(member.name, balance);
      return repo.updateMember({ ...member, removed: true });
    },

    /** Balances and pots are derived, so turning the pot off for someone never rewrites past money. */
    setPotHolder(tourId: string, memberId: string, isPotHolder: boolean): Member {
      const member = memberMap(tourId).get(memberId);
      if (!member) throw new ValidationError('Member not found.');
      if (member.removed) throw new ValidationError(`${member.name} was removed from this tour.`);
      if (member.isPotHolder === isPotHolder) return member;
      if (!isPotHolder) {
        // Turning a treasurer off would make the cash they hold vanish from the books, and turn what they paid from
        // the treasure into their own advances. Refuse while either is true.
        const s = service.tourSummary(tourId);
        const pot = s.pots[memberId] ?? 0;
        if (pot !== 0 && !s.settled) {
          throw new ValidationError(
            pot > 0
              ? `${member.name} still holds ${formatTaka(pot)} of the treasure. Hand it to another treasurer with Add to treasure first.`
              : `The treasure ${member.name} keeps is short by ${formatTaka(-pot)}. Sort that out before they stop being treasurer.`,
          );
        }
        const spent = s.expenses.reduce(
          (sum, e) => sum + paymentsOf(e)
            .filter((p) => p.payerId === memberId && paidFromOf(p, true, s.treasureSince, s.enteredBeforeStart.includes(e.id)) === 'tour')
            .reduce((a, p) => a + p.amount, 0),
          0,
        );
        if (spent !== 0) {
          throw new ValidationError(`${member.name} paid ${formatTaka(spent)} from the treasure, so they stay treasurer to keep those payments right.`);
        }
      }
      return repo.updateMember({ ...member, isPotHolder });
    },

    renameMember(tourId: string, memberId: string, name: string): Member {
      const member = memberMap(tourId).get(memberId);
      if (!member) throw new ValidationError('Member not found.');
      const trimmed = name.trim();
      if (!trimmed) throw new ValidationError('Member name is required.');
      if (trimmed === member.name) return member;
      if (repo.listMembers(tourId).some((m) => m.id !== memberId && !m.removed && m.name.toLowerCase() === trimmed.toLowerCase())) {
        throw new ValidationError(`${trimmed} is already on this tour.`);
      }
      return repo.updateMember({ ...member, name: trimmed });
    },

    /** The person's own money for this tour (0 clears it). Personal expenses are taken off it. */
    setMemberNote(tourId: string, memberId: string, note: string): Member {
      const member = repo.listMembers(tourId).find((m) => m.id === memberId);
      if (!member) throw new ValidationError('Member not found.');
      return repo.updateMember({ ...member, note: cleanNote(note) });
    },

    setTransferNote(id: string, note: string): Transfer {
      if (!repo.getTransfer(id)) throw new ValidationError('Transfer not found.');
      const old = repo.getTransfer(id)!;
      const clean = cleanNote(note);
      return clean === old.note ? old : repo.updateTransferNote(id, clean);
    },

    photos(ownerType: OwnerType, ownerId: string): Attachment[] {
      return repo.listAttachments(ownerType, ownerId);
    },

    tourPhotos(tourId: string): Attachment[] {
      return repo.listTourAttachments(tourId);
    },

    /** Makes the entry's photos exactly `files`, in that order. Photos already stored keep their rows. */
    setPhotos(tourId: string, ownerType: OwnerType, ownerId: string, files: string[]): void {
      applyPhotos(tourId, ownerType, ownerId, files);
    },

    /** Like setPhotos, but never throws: false means the photos were not stored. The entry they belong to is already saved, so a failure here must not undo or repeat it. */
    trySetPhotos(tourId: string, ownerType: OwnerType, ownerId: string, files: string[]): boolean {
      try {
        applyPhotos(tourId, ownerType, ownerId, files);
        return true;
      } catch {
        return false;
      }
    },


    setPersonalFund(tourId: string, memberId: string, amount: Paisa): Member {
      const member = memberMap(tourId).get(memberId);
      if (!member) throw new ValidationError('Member not found.');
      if (!Number.isSafeInteger(amount) || amount < 0) throw new ValidationError('Personal money cannot be negative.');
      if (member.personalFund === amount) return member;
      return repo.updateMember({ ...member, personalFund: amount });
    },

    addExpense(input: ExpenseInput): Expense {
      requireTour(input.tourId);
      return repo.saveExpense({ ...buildExpense(input, new Set()), ...departure(input.category, input.departsAt), note: cleanNote(input.note ?? ''), status: statusFor(input.tourId, !!input.personal) });
    },

    updateExpense(id: string, input: ExpenseInput): Expense {
      const old = repo.listExpenses(input.tourId).find((e) => e.id === id);
      if (!old) throw new ValidationError('Expense not found.');
      const keep = new Set(Object.keys(old.shares));
      for (const q of paymentsOf(old)) keep.add(q.payerId);
      if (old.personalOf) keep.add(old.personalOf);
      return repo.saveExpense({
        ...buildExpense(input, keep), ...departure(input.category, input.departsAt === undefined ? old.departsAt : input.departsAt), id, note: input.note === undefined ? old.note ?? '' : cleanNote(input.note), status: statusFor(input.tourId, !!input.personal),
      });
    },

    deleteExpense(id: string): void {
      if (!repo.getExpense(id)) throw new ValidationError('Expense not found.');
      repo.deleteExpense(id);
    },

    recordContribution(tourId: string, fromId: string, toPotHolderId: string, amount: Paisa, date: string, note = ''): Transfer {
      return recordTransfer(tourId, fromId, toPotHolderId, amount, date, 'contribution', note);
    },

    recordPayment(tourId: string, fromId: string, toId: string, amount: Paisa, date: string): Transfer {
      return recordTransfer(tourId, fromId, toId, amount, date, 'payment', '');
    },

    /** Changes an advance's amount and date; who gave and who holds it stay as recorded. A save that changes nothing writes nothing. */
    updateContribution(id: string, amount: Paisa, date: string): Transfer {
      const old = repo.getTransfer(id);
      if (!old) throw new ValidationError('Transfer not found.');
      if (old.kind !== 'contribution') throw new ValidationError('Only money added to the treasure can be changed here.');
      requireAmount(amount);
      if (amount === old.amount && date === old.date) return old;
      // A member's edit of money in goes back to waiting for a treasurer, like an expense edit; their own money stays approved.
      return repo.saveTransfer({ ...old, amount, date, status: statusFor(old.tourId, old.fromId === old.toId) });
    },

    /** Deletes a contribution or an undone payment; the repo logs the old value. */
    deleteTransfer(id: string): void {
      if (!repo.getTransfer(id)) throw new ValidationError('Transfer not found.');
      repo.deleteTransfer(id);
    },

    tourSummary(tourId: string): TourSummary {
      const members = repo.listMembers(tourId);
      const { expenses: everyExpense, transfers, waiting } = counted(tourId);
      const expenses = everyExpense.filter((e) => e.personalOf === null);
      const personalExpenses = everyExpense.filter((e) => e.personalOf !== null);
      const { balances, due, addsUp } = computeBalances(members, expenses, transfers);
      const tour = repo.getTour(tourId);
      const treasureSince = tour?.startedAt ? localDay(tour.startedAt) : null;
      // When each expense was first entered comes from the activity log; only those entered before the start count.
      const early = new Set<string>();
      if (tour?.startedAt) {
        const start = Date.parse(tour.startedAt);
        for (const a of repo.listActivity(tourId)) {
          if (a.entityType === 'expense' && a.action === 'create' && Date.parse(a.at) < start) early.add(a.entityId);
        }
      }
      const pots: Record<string, Paisa> = {};
      for (const m of members) if (m.isPotHolder) pots[m.id] = potStatus(m.id, expenses, transfers, treasureSince, early);
      const holds = new Set(members.filter((m) => m.isPotHolder).map((m) => m.id));
      const advances: Record<string, Paisa> = {};
      let treasureSpent = 0;
      for (const e of expenses) {
        for (const p of paymentsOf(e)) {
          if (paidFromOf(p, holds.has(p.payerId), treasureSince, early.has(e.id)) === 'tour') treasureSpent += p.amount;
          else advances[p.payerId] = (advances[p.payerId] ?? 0) + p.amount;
        }
      }
      const removedIds = new Set(members.filter((m) => m.removed).map((m) => m.id));
      const needsPayer = [
        ...expensesNeedingPayer(expenses),
        ...expenses.filter((e) => paymentsOf(e).some((q) => removedIds.has(q.payerId))),
      ];
      const total = transfers.filter((t) => t.kind === 'contribution').reduce((s, t) => s + t.amount, 0);
      const spent = expenses.reduce((s, e) => s + e.amount, 0);
      const contributed: Record<string, Paisa> = {};
      for (const t of transfers) if (t.kind === 'contribution') contributed[t.fromId] = (contributed[t.fromId] ?? 0) + t.amount;
      const personal: TourSummary['personal'] = {};
      for (const m of members) {
        const used = personalExpenses.filter((e) => e.personalOf === m.id).reduce((s, e) => s + e.amount, 0);
        personal[m.id] = { fund: m.personalFund, spent: used, left: m.personalFund - used };
      }
      const allZero = Object.values(balances).every((b) => b === 0);
      const hasPayment = transfers.some((t) => t.kind === 'payment');
      return {
        members, expenses, transfers, balances, due, addsUp, pots, needsPayer, personalExpenses, personal, contributed, waiting,
        treasureSince, advances, treasureSpent, enteredBeforeStart: [...early],
        budget: { total, spent, left: total - spent },
        // Settling waits until the sellers are paid: while something is still due, who owes whom is not final.
        payments: addsUp && due === 0 ? settlePayments(balances) : [],
        settled: allZero && hasPayment && due === 0,
        reopened: hasPayment && !allZero && changedAfterLastPayment(tourId),
      };
    },
  };
  return service;
}

export type TourService = ReturnType<typeof createTourService>;
