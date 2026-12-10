import { dueOf, paidTotal, paymentsOf } from '../../money/payments';
import { formatTaka } from '../../money/taka';
import type { Expense } from '../../money/types';

/**
 * Who paid an expense and what is still due, in a few words: "Sagar paid", "Sagar paid ৳2,000 of ৳4,000 · ৳2,000 due".
 * With `due: false` the due part is left off, for screens that show it on its own.
 */
export function paymentLine(e: Expense, names: Map<string, string>, { due: withDue = true } = {}): string {
  const payments = paymentsOf(e);
  if (payments.length === 0) return e.payments ? (withDue ? `Nothing paid yet · ${formatTaka(dueOf(e))} due` : 'Nothing paid yet') : 'No payer paid';
  const payers = [...new Set(payments.map((p) => p.payerId))];
  const first = names.get(payers[0]) ?? 'Someone';
  const who = payers.length > 1 ? `${first} +${payers.length - 1}` : first;
  const due = dueOf(e);
  // Said only when every payment came from the payer's own pocket, so a treasurer's own spending stands out from tour money.
  const own = payments.every((p) => p.from === 'own') ? ' from own money' : '';
  return due > 0
    ? `${who} paid ${formatTaka(paidTotal(e))} of ${formatTaka(e.amount)}${own}${withDue ? ` · ${formatTaka(due)} due` : ''}`
    : payers.length > 1 ? `${who} paid in full${own}` : `${who} paid${own}`;
}
