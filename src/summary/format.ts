import { categoryTotals } from '../money/categories';
import { formatTaka } from '../money/taka';
import type { TourSummary } from '../services/tourService';

export type TextMode = 'short' | 'full';

const SHORT_LIMIT = 1800;
const HARD_LIMIT = 1990;

/** Collapse newlines, tabs and runs of spaces so one pasted line is never split. */
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Plain text (no Markdown or HTML) that pastes cleanly into chat apps. */
export function formatTourText(summary: TourSummary, tourName: string, dateLabel: string, mode: TextMode): string {
  const { members, expenses, balances, addsUp, pots, payments, settled } = summary;
  const nameOf = (id: string | null) => clean(members.find((m) => m.id === id)?.name ?? 'Unknown');
  const head: string[] = [`${clean(tourName)} · ${dateLabel}`];

  if (expenses.length === 0) {
    head.push('No expenses yet');
    return head.join('\n\n');
  }

  const active = members.filter((m) => !m.removed);
  const total = expenses.reduce((sum, e) => sum + e.amount, 0);
  const evenlyShared = (e: TourSummary['expenses'][number]) => {
    if (!active.every((m) => e.shares[m.id] !== undefined) || Object.keys(e.shares).length !== active.length) return false;
    const vals = active.map((m) => e.shares[m.id]);
    return Math.max(...vals) - Math.min(...vals) <= 1;
  };
  const showEach = active.length > 0 && total % active.length === 0 && expenses.every(evenlyShared);
  const peoplePart = active.length > 0 ? ` (${active.length} people)` : '';
  head.push(
    showEach
      ? `Total ${formatTaka(total)} · ${formatTaka(total / active.length)} each${peoplePart}`
      : `Total ${formatTaka(total)}${peoplePart}`,
  );

  if (!addsUp) {
    const imbalance = Math.abs(Object.values(balances).reduce((sum, b) => sum + b, 0));
    head.push(`Balances do not add up by ${formatTaka(imbalance)}`);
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
    const n = clean(m.name);
    return b > 0 ? `${n}: gets ${formatTaka(b)}` : b < 0 ? `${n}: owes ${formatTaka(-b)}` : `${n}: settled`;
  });
  const paymentLines = payments.map((p) => `${nameOf(p.fromId)} → ${nameOf(p.toId)} ${formatTaka(p.amount)}`);

  const potLines = members
    .filter((m) => m.isPotHolder)
    .map((m) => {
      const pot = pots[m.id] ?? 0;
      const n = clean(m.name);
      return pot < 0 ? `Pot (${n}): short ${formatTaka(-pot)}` : `Pot (${n}): ${formatTaka(pot)} left`;
    });

  const more = (n: number) => `…and ${n} more (copy full details to see all)`;
  const build = (nBal: number, nPay: number): string => {
    const sections = [...head];
    const bl = balanceLines.slice(0, nBal);
    if (nBal < balanceLines.length) bl.push(more(balanceLines.length - nBal));
    sections.push(['Balances', ...bl].join('\n'));
    if (paymentLines.length > 0) {
      const pl = paymentLines.slice(0, nPay);
      if (nPay < paymentLines.length) pl.push(more(paymentLines.length - nPay));
      sections.push(['Payments to settle', ...pl].join('\n'));
    } else if (settled) sections.push('All settled');
    if (potLines.length > 0) sections.push(potLines.join('\n'));
    return sections.join('\n\n');
  };

  if (mode === 'short') {
    let nBal = balanceLines.length;
    let nPay = paymentLines.length;
    let out = build(nBal, nPay);
    while (out.length > SHORT_LIMIT && (nPay > 0 || nBal > 0)) {
      if (nPay > 0) nPay--;
      else nBal--;
      out = build(nBal, nPay);
    }
    return out.length < 2000 ? out : out.slice(0, HARD_LIMIT);
  }

  const sections = [build(balanceLines.length, paymentLines.length)];
  sections.push(['By category', categoryTotals(expenses).map((c) => `${clean(c.category)} ${formatTaka(c.total)}`).join(' · ')].join('\n'));
  const newestFirst = expenses
    .map((e, i) => ({ e, i }))
    .sort((a, b) => (a.e.date < b.e.date ? 1 : a.e.date > b.e.date ? -1 : b.i - a.i))
    .map(({ e }) => `${clean(e.title)} ${formatTaka(e.amount)} (${e.payerId ? nameOf(e.payerId) : 'no payer'})`);
  sections.push(['Expenses', ...newestFirst].join('\n'));
  return sections.join('\n\n');
}
