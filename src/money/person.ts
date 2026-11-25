import { paidBy } from './payments';
import type { Expense, Paisa, Transfer } from './types';

export type PersonBreakdown = {
  paid: Paisa;
  given: Paisa;
  received: Paisa;
  share: Paisa;
  balance: Paisa;
  /** Shared expenses they paid or have a share of. */
  expenses: Expense[];
  /** Everything moved to or from them, their own budget money included. */
  transfers: Transfer[];
};

/** One person's balance, taken apart; `balance` always equals what computeBalances gives them. */
export function personBreakdown(id: string, allExpenses: Expense[], allTransfers: Transfer[]): PersonBreakdown {
  const expenses = allExpenses.filter((e) => e.personalOf === null && (paidBy(e, id) > 0 || e.shares[id] !== undefined));
  const transfers = allTransfers.filter((t) => t.fromId === id || t.toId === id);
  let paid = 0;
  let share = 0;
  for (const e of expenses) {
    paid += paidBy(e, id);
    share += e.shares[id] ?? 0;
  }
  let given = 0;
  let received = 0;
  for (const t of transfers) {
    if (t.fromId === t.toId) continue; // own budget money moves between nobody
    if (t.fromId === id) given += t.amount;
    else received += t.amount;
  }
  return { paid, given, received, share, balance: paid + given - received - share, expenses, transfers };
}
