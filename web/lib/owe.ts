// "See what you owe": one person's figures from a personal invite link, and nothing about anyone else (design §8).
import { categoryTotals } from '@core/money/categories';
import { paidBy } from '@core/money/payments';
import { personBreakdown } from '@core/money/person';
import { plainTaka } from '@core/money/taka';
import { tripSummary, type TripRows } from './summary';

export type InviteView =
  | { kind: 'general'; tour: InviteTour; unlinked: { id: string; name: string }[] }
  | (TripRows & { kind: 'personal'; tour: InviteTour; member_id: string; linked: boolean });
type InviteTour = { name: string; start_date: string; end_date: string | null };

export function oweView(invite: Extract<InviteView, { kind: 'personal' }>) {
  const s = tripSummary(invite);
  const id = invite.member_id;
  const name = (who: string) => s.members.find((m) => m.id === who)?.name ?? 'Someone';
  const b = personBreakdown(id, s.expenses, s.transfers);
  return {
    name: name(id),
    balance: s.balances[id] ?? 0,
    breakdown: { paid: b.paid, given: b.given, received: b.received, share: b.share },
    lines: b.expenses.map((e) => ({ id: e.id, title: e.title, date: e.date, paid: paidBy(e, id), share: e.shares[id] ?? 0 })),
    pay: s.payments.filter((p) => p.fromId === id).map((p) => ({ to: name(p.toId), amount: p.amount, bkash: plainTaka(p.amount) })),
    get: s.payments.filter((p) => p.toId === id).map((p) => ({ from: name(p.fromId), amount: p.amount })),
    totals: {
      people: s.members.filter((m) => !m.removed).length,
      spent: s.budget.spent,
      budget: s.budget.total,
      categories: categoryTotals(s.expenses),
    },
  };
}
