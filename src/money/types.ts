export type Paisa = number;
/** A tour entry a member logged waits for a treasurer; only approved ones count. */
export type EntryStatus = 'approved' | 'waiting';

export interface Tour { id: string; name: string; startDate: string; endDate: string | null; ownerMemberId: string; updatedAt: string }
export interface Member { id: string; tourId: string; name: string; isPotHolder: boolean; isOwner: boolean; removed: boolean; personalFund: Paisa; updatedAt: string }
/** Money handed to the seller: an advance, a later balance, or the lot. */
export interface ExpensePayment { payerId: string; amount: Paisa; date: string; kind: 'advance' | 'balance' | 'full' }
/** `payments` is absent on expenses saved before advances existed: they count as paid in full by `payerId`. */
export interface Expense { id: string; tourId: string; title: string; category: string; amount: Paisa; payerId: string | null; shares: Record<string, Paisa>; personalOf: string | null; payments?: ExpensePayment[]; date: string; status: EntryStatus; updatedAt: string }
export interface Transfer { id: string; tourId: string; fromId: string; toId: string; amount: Paisa; kind: 'contribution' | 'payment'; date: string; note: string; status: EntryStatus; updatedAt: string }
