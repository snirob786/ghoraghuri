// What the web writes for an expense or a payment: the phone's checks and split, then the approval rule.
import type { Expense, Paisa, Tour, Transfer } from '@core/money/types';
import type { ExpenseInput } from '@core/services/tourService';
import { statusFor, type Role } from './rules';
import { phoneService, type TripData } from './summary';

export function expenseToSave(d: TripData, tour: Tour, role: Role, input: ExpenseInput, existing: Expense | null, at: string, id: string): Expense {
  const svc = phoneService(d, tour);
  const built = existing ? svc.updateExpense(existing.id, input) : svc.addExpense(input);
  return { ...built, id: existing?.id ?? id, status: statusFor({ runsMoney: role.runsMoney, personal: !!built.personalOf }), updatedAt: at };
}

export function paymentToSave(
  d: TripData, tour: Tour, role: Role, p: { fromId: string; toId: string; amount: Paisa }, date: string, at: string, id: string,
): Transfer {
  const built = phoneService(d, tour).recordPayment(tour.id, p.fromId, p.toId, p.amount, date);
  return { ...built, id, status: statusFor({ runsMoney: role.runsMoney, personal: false }), updatedAt: at };
}
