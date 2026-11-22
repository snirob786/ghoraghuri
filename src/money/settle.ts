import type { Paisa } from './types';

export type Payment = { fromId: string; toId: string; amount: Paisa };

type Entry = { id: string; amount: Paisa };

/** Largest amount first; ties broken by id ascending. */
const byAmountThenId = (a: Entry, b: Entry) => b.amount - a.amount || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Greedy settle-up: repeatedly match the largest creditor with the largest debtor.
 * Positive balance = is owed money; negative = owes money. Does not mutate `balances`.
 */
export function settlePayments(balances: Record<string, Paisa>): Payment[] {
  const entries = Object.entries(balances);
  const sum = entries.reduce((s, [, v]) => s + v, 0);
  if (sum !== 0) throw new Error(`Balances do not add up: off by ${sum} paisa`);

  const creditors: Entry[] = entries.filter(([, v]) => v > 0).map(([id, v]) => ({ id, amount: v }));
  const debtors: Entry[] = entries.filter(([, v]) => v < 0).map(([id, v]) => ({ id, amount: -v }));

  const payments: Payment[] = [];
  while (creditors.length > 0 && debtors.length > 0) {
    creditors.sort(byAmountThenId);
    debtors.sort(byAmountThenId);
    const creditor = creditors[0];
    const debtor = debtors[0];
    const amount = Math.min(creditor.amount, debtor.amount);
    payments.push({ fromId: debtor.id, toId: creditor.id, amount });
    creditor.amount -= amount;
    debtor.amount -= amount;
    if (creditor.amount === 0) creditors.shift();
    if (debtor.amount === 0) debtors.shift();
  }
  return payments;
}
