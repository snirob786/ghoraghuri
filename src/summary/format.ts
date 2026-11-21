import { categoryTotals } from '../money/categories';
import { equalSplit } from '../money/split';
import { formatTaka } from '../money/taka';
import type { TourSummary } from '../services/tourService';

export type TextMode = 'short' | 'full';

/** Plain text (no Markdown or HTML) that pastes cleanly into chat apps. */
export function formatTourText(summary: TourSummary, tourName: string, dateLabel: string, mode: TextMode): string {
  const { members, expenses, balances, addsUp, pots, payments, settled } = summary;
  const nameOf = (id: string | null) => members.find((m) => m.id === id)?.name ?? 'Unknown';
  const sections: string[] = [`${tourName} · ${dateLabel}`];

  if (expenses.length === 0) {
    sections.push('No expenses yet');
    return sections.join('\n\n');
  }

  const active = members.filter((m) => !m.removed);
  const total = expenses.reduce((sum, e) => sum + e.amount, 0);
  const equal = active.length > 0 && expenses.every((e) => active.every((m) => e.shares[m.id] !== undefined) && Object.keys(e.shares).length === active.length);
  const eachPart = equal ? ` · ${formatTaka(equalSplit(total, active.map((m) => m.id))[active[0].id])} each (${active.length} people)` : '';
  sections.push(`Total ${formatTaka(total)}${eachPart}`);

  if (!addsUp) {
    const imbalance = Math.abs(Object.values(balances).reduce((sum, b) => sum + b, 0));
    sections.push(`Balances do not add up by ${formatTaka(imbalance)}`);
  }

  const people = members.filter((m) => !m.removed || (balances[m.id] ?? 0) !== 0);
  const bal = (id: string) => balances[id] ?? 0;
  const ordered = [
    ...people.filter((m) => bal(m.id) > 0).sort((a, b) => bal(b.id) - bal(a.id)),
    ...people.filter((m) => bal(m.id) < 0).sort((a, b) => bal(a.id) - bal(b.id)),
    ...people.filter((m) => bal(m.id) === 0),
  ];
  const balanceLines = ordered.map((m) => {
    const b = bal(m.id);
    return b > 0 ? `${m.name}: gets ${formatTaka(b)}` : b < 0 ? `${m.name}: owes ${formatTaka(-b)}` : `${m.name}: settled`;
  });
  sections.push(['Balances', ...balanceLines].join('\n'));

  const paymentLines = payments.map((p) => `${nameOf(p.fromId)} → ${nameOf(p.toId)} ${formatTaka(p.amount)}`);
  if (paymentLines.length > 0) sections.push(['Payments to settle', ...paymentLines].join('\n'));
  else if (settled) sections.push('All settled');

  const potLines = members
    .filter((m) => m.isPotHolder)
    .map((m) => {
      const pot = pots[m.id] ?? 0;
      return pot < 0 ? `Pot (${m.name}): short ${formatTaka(-pot)}` : `Pot (${m.name}): ${formatTaka(pot)} left`;
    });
  if (potLines.length > 0) sections.push(potLines.join('\n'));

  if (mode === 'full') {
    sections.push(['By category', categoryTotals(expenses).map((c) => `${c.category} ${formatTaka(c.total)}`).join(' · ')].join('\n'));
    const newestFirst = expenses
      .map((e, i) => ({ e, i }))
      .sort((a, b) => (a.e.date < b.e.date ? 1 : a.e.date > b.e.date ? -1 : b.i - a.i))
      .map(({ e }) => `${e.title} ${formatTaka(e.amount)} (${e.payerId ? nameOf(e.payerId) : 'no payer'})`);
    sections.push(['Expenses', ...newestFirst].join('\n'));
  }

  return sections.join('\n\n');
}
