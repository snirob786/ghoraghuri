import { parseTaka } from '../../money/taka';
import type { ExpensePayment, Paisa } from '../../money/types';

/** One payment as typed on the expense form. */
export type PaymentRow = { key: string; payerId: string; amountText: string; date: string };

/**
 * The payments the rows describe, or null while any row cannot be read (no payer, no amount above zero).
 * The first part of a bigger cost is the advance, a later one the balance, and one payment of everything is full.
 */
export function rowsToPayments(rows: PaymentRow[], total: Paisa | null): ExpensePayment[] | null {
  const payments: ExpensePayment[] = [];
  for (const [i, r] of rows.entries()) {
    const amount = parseTaka(r.amountText);
    if (!r.payerId || amount === null) return null;
    const kind = i > 0 ? 'balance' : rows.length === 1 && amount === total ? 'full' : 'advance';
    payments.push({ payerId: r.payerId, amount, date: r.date, kind });
  }
  return payments;
}

export type PaymentRowStatus =
  | { kind: 'due'; due: Paisa }
  | { kind: 'paid' }
  | { kind: 'over'; over: Paisa }
  | { kind: 'unreadable' };

export function paymentRowStatus(rows: PaymentRow[], total: Paisa | null): PaymentRowStatus {
  if (total === null) return { kind: 'unreadable' };
  let paid = 0;
  for (const r of rows) {
    const amount = parseTaka(r.amountText);
    if (amount === null) return { kind: 'unreadable' };
    paid += amount;
  }
  if (paid > total) return { kind: 'over', over: paid - total };
  return paid === total ? { kind: 'paid' } : { kind: 'due', due: total - paid };
}
