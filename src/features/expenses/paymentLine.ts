import { dueOf, paidTotal, paymentsOf } from '../../money/payments';
import { formatTaka } from '../../money/taka';
import type { Expense, ExpensePayment, PaidFrom } from '../../money/types';

/**
 * Who paid an expense and what is still due, in a few words: "Sagar paid", "Sagar paid ৳2,000 of ৳4,000 · ৳2,000 due".
 * With `due: false` the due part is left off, for screens that show it on its own.
 */
export function paymentLine(
  e: Expense,
  names: Map<string, string>,
  { due: withDue = true, sourceOf }: { due?: boolean; sourceOf?: (p: ExpensePayment) => PaidFrom | null } = {},
): string {
  const payments = paymentsOf(e);
  if (payments.length === 0) return e.payments ? (withDue ? `Nothing paid yet · ${formatTaka(dueOf(e))} due` : 'Nothing paid yet') : 'No payer paid';
  const payers = [...new Set(payments.map((p) => p.payerId))];
  const first = names.get(payers[0]) ?? 'Someone';
  const who = payers.length > 1 ? `${first} +${payers.length - 1}` : first;
  const due = dueOf(e);
  // Where the money came from, said only when every payment agrees: "from treasure", or "as advance" for a treasurer's own.
  const sources = new Set(payments.map((p) => (sourceOf ? sourceOf(p) : null)));
  const own = sources.size === 1 && sources.has('tour') ? ' from treasure' : sources.size === 1 && sources.has('own') ? ' as advance' : '';
  return due > 0
    ? `${who} paid ${formatTaka(paidTotal(e))} of ${formatTaka(e.amount)}${own}${withDue ? ` · ${formatTaka(due)} due` : ''}`
    : payers.length > 1 ? `${who} paid in full${own}` : `${who} paid${own}`;
}
