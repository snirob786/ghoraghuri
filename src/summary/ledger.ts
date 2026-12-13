import { paidFromOf } from '../money/balances';
import { dueOf, paymentsOf } from '../money/payments';
import type { Expense, Paisa } from '../money/types';
import type { TourSummary } from '../services/tourService';

/**
 * One line of the tour's balance sheet. Money in (জমা) is what people put toward the tour: cash handed into the
 * treasure, or a seller paid out of their own pocket. Money out (খরচ) is what reached the sellers. A seller paid from
 * someone's own pocket is both: they put it in, and it went straight out. In less out is always the treasure's cash.
 */
export type LedgerEntry = {
  key: string;
  date: string;
  /** What happened, in a few words. */
  title: string;
  /** Who and how. */
  detail: string;
  in: Paisa;
  out: Paisa;
  /** Which view it belongs to: money handed into or out of the treasure, a seller paid from it, or someone's advance. */
  kind: 'into-treasure' | 'from-treasure' | 'advance' | 'settle';
  personId: string;
  expenseId?: string;
  transferId?: string;
};

export type Ledger = {
  entries: LedgerEntry[];
  in: Paisa;
  out: Paisa;
  /** In less out: the cash the treasurers hold. */
  cash: Paisa;
  /** Money handed into the treasure, and paid from it, for the treasure's own view. */
  treasureIn: Paisa;
  treasureOut: Paisa;
  /** Sellers paid by people themselves. */
  advances: Paisa;
  /** Owed to sellers, booking by booking, biggest first. */
  dues: { expense: Expense; left: Paisa }[];
};

/** The tour's balance sheet, oldest first, built from the same rules as the balances so every total agrees. */
export function buildLedger(summary: TourSummary): Ledger {
  const name = (id: string) => summary.members.find((m) => m.id === id)?.name ?? 'Someone';
  const holders = new Set(summary.members.filter((m) => m.isPotHolder).map((m) => m.id));
  const early = new Set(summary.enteredBeforeStart);
  const entries: LedgerEntry[] = [];

  for (const e of summary.expenses) {
    paymentsOf(e).forEach((p, i) => {
      const fromTreasure = paidFromOf(p, holders.has(p.payerId), summary.treasureSince, early.has(e.id)) === 'tour';
      const refund = p.kind === 'refund';
      const base = { key: `${e.id}:${i}`, date: p.date, personId: p.payerId, expenseId: e.id };
      if (fromTreasure) {
        entries.push({
          ...base,
          title: refund ? `Refund from ${e.title}` : e.title,
          detail: refund ? `Back into the treasure, to ${name(p.payerId)}` : `Paid from the treasure by ${name(p.payerId)}`,
          in: 0,
          out: p.amount,
          kind: 'from-treasure',
        });
      } else {
        entries.push({
          ...base,
          title: refund ? `Refund from ${e.title}` : e.title,
          detail: refund ? `Back to ${name(p.payerId)}` : `${name(p.payerId)} paid it as an advance`,
          in: p.amount,
          out: p.amount,
          kind: 'advance',
        });
      }
    });
  }

  for (const t of summary.transfers) {
    const toHolder = holders.has(t.toId);
    const fromHolder = holders.has(t.fromId);
    const base = { key: t.id, date: t.date, transferId: t.id };
    if (t.kind === 'contribution') {
      // Cash moved between two treasurers stays in the treasure: not money in or out.
      if (t.fromId !== t.toId && fromHolder && toHolder) continue;
      if (!toHolder && t.fromId !== t.toId) continue;
      entries.push({
        ...base,
        title: t.fromId === t.toId ? `${name(t.fromId)}'s own money` : name(t.fromId),
        detail: holders.size > 1 || t.fromId === t.toId ? `Into the treasure, held by ${name(t.toId)}` : 'Into the treasure',
        in: t.amount,
        out: 0,
        kind: 'into-treasure',
        personId: t.fromId,
      });
    } else if (toHolder && !fromHolder) {
      entries.push({ ...base, title: `${name(t.fromId)} paid back`, detail: `Settle up, into the treasure held by ${name(t.toId)}`, in: t.amount, out: 0, kind: 'settle', personId: t.fromId });
    } else if (fromHolder && !toHolder) {
      entries.push({ ...base, title: `Returned to ${name(t.toId)}`, detail: `Settle up, from the treasure held by ${name(t.fromId)}`, in: 0, out: t.amount, kind: 'settle', personId: t.toId });
    }
  }

  // Oldest first; on the same day, money in before money out, so the running cash never dips for no reason.
  entries.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : (b.in - b.out) - (a.in - a.out)));
  const sum = (f: (e: LedgerEntry) => Paisa) => entries.reduce((s, e) => s + f(e), 0);
  const totalIn = sum((e) => e.in);
  const totalOut = sum((e) => e.out);
  return {
    entries,
    in: totalIn,
    out: totalOut,
    cash: totalIn - totalOut,
    treasureIn: sum((e) => (e.kind === 'into-treasure' || e.kind === 'settle' ? e.in : 0)),
    treasureOut: sum((e) => (e.kind === 'from-treasure' || e.kind === 'settle' ? e.out : 0)),
    advances: sum((e) => (e.kind === 'advance' ? e.in : 0)),
    dues: summary.expenses
      .map((expense) => ({ expense, left: dueOf(expense) }))
      .filter((d) => d.left > 0)
      .sort((a, b) => b.left - a.left),
  };
}

/** Money spent on the tour each day (what reached sellers), oldest first, for the daily chart. */
export function spendingByDay(ledger: Ledger): { date: string; out: Paisa }[] {
  const days = new Map<string, Paisa>();
  for (const e of ledger.entries) if (e.kind !== 'settle' && e.out !== 0) days.set(e.date, (days.get(e.date) ?? 0) + e.out);
  return [...days.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, out]) => ({ date, out }));
}
