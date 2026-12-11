import { parseTaka } from '../../money/taka';
import type { ExpensePayment, PaidFrom, Paisa } from '../../money/types';

/** One payment as typed on the expense form. `from` matters only for a treasurer; unset is tour money. */
export type PaymentRow = { key: string; payerId: string; amountText: string; date: string; from?: PaidFrom; refund?: boolean };

/**
 * The payments the rows describe, or null while any row cannot be read (no payer, no amount above zero).
 * Kinds go by date: payments on the first day are the advance, or full when they cover the whole cost
 * (one person or several paying together); a payment on a later day is the balance, whoever makes it.
 */
export function rowsToPayments(rows: PaymentRow[], total: Paisa | null): ExpensePayment[] | null {
  const amounts: Paisa[] = [];
  for (const r of rows) {
    const amount = parseTaka(r.amountText);
    if (!r.payerId || amount === null) return null;
    // A refund is typed as a plain amount and stored below zero.
    amounts.push(r.refund ? -amount : amount);
  }
  const paying = rows.filter((r) => !r.refund);
  const first = paying.reduce((min, r) => (r.date < min ? r.date : min), paying[0]?.date ?? '');
  const allAtOnce = paying.every((r) => r.date === first) && amounts.reduce((s, a) => s + Math.max(0, a), 0) === total && paying.length === rows.length;
  return rows.map((r, i) => ({
    payerId: r.payerId,
    amount: amounts[i],
    date: r.date,
    kind: r.refund ? 'refund' : r.date > first ? 'balance' : allAtOnce ? 'full' : 'advance',
    ...(r.from ? { from: r.from } : {}),
  }));
}

export type PaymentRowStatus =
  | { kind: 'due'; due: Paisa }
  | { kind: 'paid' }
  | { kind: 'over'; over: Paisa }
  | { kind: 'refundTooBig'; by: Paisa }
  | { kind: 'unreadable' };

export function paymentRowStatus(rows: PaymentRow[], total: Paisa | null): PaymentRowStatus {
  if (total === null) return { kind: 'unreadable' };
  let paid = 0;
  for (const r of rows) {
    const amount = parseTaka(r.amountText);
    if (amount === null) return { kind: 'unreadable' };
    paid += r.refund ? -amount : amount;
  }
  if (paid < 0) return { kind: 'refundTooBig', by: -paid };
  if (paid > total) return { kind: 'over', over: paid - total };
  return paid === total ? { kind: 'paid' } : { kind: 'due', due: total - paid };
}
