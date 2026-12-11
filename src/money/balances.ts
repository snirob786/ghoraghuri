import { dueOf, paymentsOf } from './payments';
import type { Expense, ExpensePayment, Member, PaidFrom, Paisa, Transfer } from './types';

export function computeBalances(
  members: Member[],
  expenses: Expense[],
  transfers: Transfer[],
): { balances: Record<string, Paisa>; due: Paisa; addsUp: boolean } {
  const balances: Record<string, Paisa> = {};
  const add = (id: string, delta: Paisa) => {
    balances[id] = (balances[id] ?? 0) + delta;
  };

  for (const m of members) add(m.id, 0);
  let due = 0;
  for (const e of expenses) {
    if (e.personalOf !== null) continue;
    for (const p of paymentsOf(e)) add(p.payerId, p.amount);
    due += dueOf(e);
    for (const [id, share] of Object.entries(e.shares)) add(id, -share);
  }
  for (const t of transfers) {
    add(t.fromId, t.amount);
    add(t.toId, -t.amount);
  }

  const sum = Object.values(balances).reduce((s, v) => s + v, 0);
  // Whole costs are shared from day one, so what is still unpaid is a debt to the sellers: members + due = 0.
  return { balances, due, addsUp: sum + due === 0 };
}

/**
 * Where a payment's money came from. Only a treasurer holds the treasure, so anyone else always paid as their own
 * advance. A treasurer's choice on the payment wins; without one, a payment on or after the day the tour started is
 * from the treasure and one before it (a booking) is the treasurer's own advance. `treasureSince` is that local day,
 * or null while the tour has not started.
 */
export function paidFromOf(p: ExpensePayment, payerHolds: boolean, treasureSince: string | null, enteredBeforeStart = false): PaidFrom {
  if (!payerHolds) return 'own';
  if (p.from) return p.from;
  if (treasureSince === null || p.date < treasureSince) return 'own';
  // On the day the tour started, a payment entered before the start (a booking that morning) is still an advance.
  return p.date === treasureSince && enteredBeforeStart ? 'own' : 'tour';
}

/**
 * Cash held by a treasurer: received (including their own money added) - paid out of it for expenses - sent onward.
 * A payment the treasurer made as their own advance is not taken from it. Negative means more was paid from the
 * treasure than it held.
 */
export function potStatus(
  holderId: string,
  expenses: Expense[],
  transfers: Transfer[],
  treasureSince: string | null = null,
  enteredBeforeStart: ReadonlySet<string> = new Set(),
): Paisa {
  let cash = 0;
  for (const t of transfers) {
    if (t.toId === holderId) cash += t.amount;
    if (t.fromId === holderId && t.toId !== holderId) cash -= t.amount;
  }
  for (const e of expenses) {
    if (e.personalOf !== null) continue;
    for (const p of paymentsOf(e)) {
      if (p.payerId === holderId && paidFromOf(p, true, treasureSince, enteredBeforeStart.has(e.id)) === 'tour') cash -= p.amount;
    }
  }
  return cash;
}

export function expensesNeedingPayer(expenses: Expense[]): Expense[] {
  return expenses.filter((e) => e.payerId === null && !e.payments);
}
