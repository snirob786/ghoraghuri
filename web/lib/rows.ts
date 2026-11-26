// The one place snake_case database rows become the camelCase shapes the shared money code uses, and back.
import type { ActivityEntry } from '@core/db/repo';
import type { EntryStatus, Expense, ExpensePayment, Member, Tour, Transfer } from '@core/money/types';

type Row = Record<string, unknown>;
const str = (v: unknown) => (v == null ? '' : String(v));
const orNull = (v: unknown) => (v == null ? null : String(v));
/** Paisa arrive as JSON numbers, or as text for very large bigints: always hand integers to the money code. */
const paisa = (v: unknown) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new Error(`Not an amount in paisa: ${String(v)}`);
  return n;
};
const status = (v: unknown): EntryStatus => (v === 'waiting' ? 'waiting' : 'approved');

export type WebMember = Member & { userId: string | null };
export type WebExpense = Expense & { createdBy: string | null };
export type WebTransfer = Transfer & { createdBy: string | null };
export type WebActivity = ActivityEntry & { actorUserId: string | null };

export const live = <T extends { deleted_at?: unknown }>(rows: T[]) => rows.filter((r) => r.deleted_at == null);

export const toTour = (r: Row): Tour => ({
  id: str(r.id), name: str(r.name), startDate: str(r.start_date), endDate: orNull(r.end_date), ownerMemberId: str(r.owner_member_id), updatedAt: str(r.updated_at),
});

/** Personal money lives in its own table; rows the reader may not see count as 0, as the database hides them. */
export const toMember = (r: Row, funds: Record<string, number>): WebMember => ({
  id: str(r.id), tourId: str(r.tour_id), name: str(r.name), isPotHolder: !!r.is_pot_holder, isOwner: !!r.is_owner, removed: !!r.removed,
  personalFund: funds[str(r.id)] ?? 0, updatedAt: str(r.updated_at), userId: orNull(r.user_id),
});

export const toExpense = (r: Row): WebExpense => ({
  id: str(r.id), tourId: str(r.tour_id), title: str(r.title), category: str(r.category), amount: paisa(r.amount), payerId: orNull(r.payer_id),
  shares: Object.fromEntries(Object.entries((r.shares ?? {}) as Row).map(([k, v]) => [k, paisa(v)])),
  personalOf: orNull(r.personal_of), date: str(r.date), status: status(r.status), updatedAt: str(r.updated_at), createdBy: orNull(r.created_by),
  // Absent on older rows: those count as paid in full by payer_id, as on the phone.
  ...(Array.isArray(r.payments) ? { payments: (r.payments as Row[]).map((p) => ({ ...p, amount: paisa(p.amount) }) as ExpensePayment) } : {}),
});

export const toTransfer = (r: Row): WebTransfer => ({
  id: str(r.id), tourId: str(r.tour_id), fromId: str(r.from_id), toId: str(r.to_id), amount: paisa(r.amount),
  kind: r.kind === 'contribution' ? 'contribution' : 'payment', date: str(r.date), note: str(r.note), status: status(r.status),
  updatedAt: str(r.updated_at), createdBy: orNull(r.created_by),
});

export const toActivity = (r: Row): WebActivity => ({
  id: str(r.id), tourId: str(r.tour_id), action: r.action as ActivityEntry['action'], entityType: r.entity_type as ActivityEntry['entityType'],
  entityId: str(r.entity_id), oldValue: orNull(r.old_value), newValue: orNull(r.new_value), at: str(r.at), actorUserId: orNull(r.actor_user_id),
});

/** For insert or update. created_by and updated_by are left out: the server stamps the signed-in account. */
export const expenseRow = (e: Expense) => ({
  id: e.id, tour_id: e.tourId, title: e.title, category: e.category, amount: e.amount, payer_id: e.payerId, shares: e.shares,
  personal_of: e.personalOf, date: e.date, status: e.status, updated_at: e.updatedAt,
  // Left out when there are none, so an edit never wipes an advance another phone recorded.
  ...(e.payments ? { payments: e.payments } : {}),
});

export const transferRow = (t: Transfer) => ({
  id: t.id, tour_id: t.tourId, from_id: t.fromId, to_id: t.toId, amount: t.amount, kind: t.kind, date: t.date, note: t.note,
  status: t.status, updated_at: t.updatedAt,
});

/** Activity values in the phone's shape, so the phone and the web read each other's log entries. */
export const expenseSnapshot = (e: Expense) => JSON.stringify({
  id: e.id, tourId: e.tourId, title: e.title, category: e.category, amount: e.amount, payerId: e.payerId, shares: e.shares,
  personalOf: e.personalOf, date: e.date, status: e.status, updatedAt: e.updatedAt, ...(e.payments ? { payments: e.payments } : {}),
});

export const transferSnapshot = (t: Transfer) => JSON.stringify({
  id: t.id, tourId: t.tourId, fromId: t.fromId, toId: t.toId, amount: t.amount, kind: t.kind, date: t.date, note: t.note,
  status: t.status, updatedAt: t.updatedAt,
});

export const memberSnapshot = (m: Member) => JSON.stringify({
  id: m.id, tourId: m.tourId, name: m.name, isPotHolder: m.isPotHolder, isOwner: m.isOwner, removed: m.removed, personalFund: m.personalFund, updatedAt: m.updatedAt,
});
