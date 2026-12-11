import type { Expense, ExpensePayment, Paisa } from './types';

/**
 * What has been paid on an expense. An expense saved before payments existed has none recorded and counts as paid
 * in full by its payer, on its own date. One saved with an empty list is booked and unpaid.
 */
export function paymentsOf(e: Expense): ExpensePayment[] {
  if (e.payments) return e.payments;
  return e.payerId === null ? [] : [{ payerId: e.payerId, amount: e.amount, date: e.date, kind: 'full' }];
}

export function paidTotal(e: Expense): Paisa {
  return paymentsOf(e).reduce((s, p) => s + p.amount, 0);
}

/** Still to pay the seller. An old expense with no payer at all is a missing payer, not a debt, so it is 0 here. */
export function dueOf(e: Expense): Paisa {
  if (!e.payments && e.payerId === null) return 0;
  return e.amount - paidTotal(e);
}

export function paidBy(e: Expense, memberId: string): Paisa {
  return paymentsOf(e).reduce((s, p) => (p.payerId === memberId ? s + p.amount : s), 0);
}

export function checkPayments(
  amount: Paisa,
  payments: ExpensePayment[],
): { ok: true; due: Paisa } | { ok: false; reason: 'amount' | 'payer' | 'over' | 'refund' } {
  if (payments.some((p) => !p.payerId)) return { ok: false, reason: 'payer' };
  // A payment is above zero; a refund (money back from the seller) is below zero.
  if (payments.some((p) => !Number.isSafeInteger(p.amount) || (p.kind === 'refund' ? p.amount >= 0 : p.amount <= 0))) {
    return { ok: false, reason: 'amount' };
  }
  const paid = payments.reduce((s, p) => s + p.amount, 0);
  if (paid < 0) return { ok: false, reason: 'refund' };
  return paid > amount ? { ok: false, reason: 'over' } : { ok: true, due: amount - paid };
}
