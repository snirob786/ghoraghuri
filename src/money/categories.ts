import type { Expense, Paisa } from './types';

export const DEFAULT_CATEGORIES = ['Food', 'Transport', 'Stay', 'Activities', 'Other'];

export function categoryTotals(expenses: Expense[]): { category: string; total: Paisa }[] {
  const totals = new Map<string, Paisa>();
  for (const e of expenses) {
    totals.set(e.category, (totals.get(e.category) ?? 0) + e.amount);
  }
  return [...totals].map(([category, total]) => ({ category, total })).sort((a, b) => b.total - a.total);
}
