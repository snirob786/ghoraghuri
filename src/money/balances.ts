import type { Expense, Member, Paisa, Transfer } from './types';

export function computeBalances(
  members: Member[],
  expenses: Expense[],
  transfers: Transfer[],
): { balances: Record<string, Paisa>; addsUp: boolean } {
  const balances: Record<string, Paisa> = {};
  const add = (id: string, delta: Paisa) => {
    balances[id] = (balances[id] ?? 0) + delta;
  };

  for (const m of members) add(m.id, 0);
  for (const e of expenses) {
    if (e.personalOf !== null) continue;
    if (e.payerId !== null) add(e.payerId, e.amount);
    for (const [id, share] of Object.entries(e.shares)) add(id, -share);
  }
  for (const t of transfers) {
    add(t.fromId, t.amount);
    add(t.toId, -t.amount);
  }

  const sum = Object.values(balances).reduce((s, v) => s + v, 0);
  return { balances, addsUp: sum === 0 };
}

/** Cash held by a treasurer: received (including their own money added) - paid out for expenses - sent onward. Negative means short. */
export function potStatus(holderId: string, expenses: Expense[], transfers: Transfer[]): Paisa {
  let cash = 0;
  for (const t of transfers) {
    if (t.toId === holderId) cash += t.amount;
    if (t.fromId === holderId && t.toId !== holderId) cash -= t.amount;
  }
  for (const e of expenses) {
    if (e.personalOf === null && e.payerId === holderId) cash -= e.amount;
  }
  return cash;
}

export function expensesNeedingPayer(expenses: Expense[]): Expense[] {
  return expenses.filter((e) => e.payerId === null);
}
