export type Paisa = number;
/** A tour entry a member logged waits for a treasurer; only approved ones count. */
export type EntryStatus = 'approved' | 'waiting';

export interface Tour { id: string; name: string; startDate: string; endDate: string | null; ownerMemberId: string; updatedAt: string;
  /** Planned start, 24-hour "HH:MM"; missing on tours saved before start times. */
  startTime?: string | null;
  /** When the journey really began and ended (ISO timestamps). */
  startedAt?: string | null; stoppedAt?: string | null }
export interface Member { id: string; tourId: string; name: string; isPotHolder: boolean; isOwner: boolean; removed: boolean; personalFund: Paisa; note?: string; updatedAt: string }
/** Where a payment's money came from: the tour money a treasurer holds, or the payer's own pocket. */
export type PaidFrom = 'tour' | 'own';
/**
 * Money handed to the seller: an advance, a later balance, or the lot. `from` says whether a treasurer paid it from the
 * treasure ('tour') or as their own advance ('own'). When it is missing the tour's start decides (see `paidFromOf`).
 */
/**
 * A refund is money the seller gave back (a cancelled or cheaper booking): its amount is below zero and `payerId` is
 * who got it. A treasurer's refund during the tour goes back into the treasure.
 */
export interface ExpensePayment { payerId: string; amount: Paisa; date: string; kind: 'advance' | 'balance' | 'full' | 'refund'; from?: PaidFrom }
/** `payments` is absent on expenses saved before advances existed: they count as paid in full by `payerId`. */
export interface Expense { id: string; tourId: string; title: string; category: string; amount: Paisa; payerId: string | null; shares: Record<string, Paisa>; personalOf: string | null; payments?: ExpensePayment[]; /** Transport only: when it leaves, local "YYYY-MM-DDTHH:MM". */ departsAt?: string | null; note?: string; date: string; status: EntryStatus; updatedAt: string }
export type OwnerType = 'expense' | 'transfer' | 'member';
/** A photo kept with an entry: only the file name is stored; the file lives in the app's private folder. */
export interface Attachment { id: string; tourId: string; ownerType: OwnerType; ownerId: string; file: string; position: number }
export interface Transfer { id: string; tourId: string; fromId: string; toId: string; amount: Paisa; kind: 'contribution' | 'payment'; date: string; note: string; status: EntryStatus; updatedAt: string }

/** One line of the phone holder's packing list for a tour. */
export interface PackingItem {
  id: string;
  tourId: string;
  name: string;
  packed: boolean;
  updatedAt: string;
}
