import { categoryTotals } from '../money/categories';
import { formatTaka } from '../money/taka';
import type { Member, Paisa } from '../money/types';
import type { TourSummary } from '../services/tourService';

export type TextMode = 'short' | 'full';

const SHORT_LIMIT = 1800;
const HARD_LIMIT = 1990;

/** Collapse newlines, tabs and runs of spaces so one pasted line is never split. */
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** A tour with neither expenses nor money in or out has nothing to show yet. */
export const isEmptyTour = (s: Pick<TourSummary, 'expenses' | 'transfers'> & Partial<Pick<TourSummary, 'personalExpenses'>>) =>
  s.expenses.length === 0 && s.transfers.length === 0 && (s.personalExpenses?.length ?? 0) === 0;

/**
 * The "each" figure, shown only when it is exactly true for everyone: every expense is shared by every
 * active member, shares differ by at most 1 paisa, and the total divides exactly.
 */
export function perPersonFigure(summary: Pick<TourSummary, 'members' | 'expenses'>): { activeCount: number; each: Paisa | null } {
  const { members, expenses } = summary;
  const active = members.filter((m) => !m.removed);
  const total = expenses.reduce((sum, e) => sum + e.amount, 0);
  const evenlyShared = (e: TourSummary['expenses'][number]) => {
    if (!active.every((m) => e.shares[m.id] !== undefined) || Object.keys(e.shares).length !== active.length) return false;
    const vals = active.map((m) => e.shares[m.id]);
    return Math.max(...vals) - Math.min(...vals) <= 1;
  };
  const show = active.length > 0 && expenses.length > 0 && total % active.length === 0 && expenses.every(evenlyShared);
  return { activeCount: active.length, each: show ? total / active.length : null };
}

export type OwnerSentence = { kind: 'owe' | 'owed' | 'settled' | 'even'; amount: Paisa; to?: string };

/**
 * The owner's position. A receiver is named only when exactly one payment leaves the owner and it
 * covers the owner's whole balance; otherwise naming one person would misstate who gets the money.
 */
export function ownerSentence(
  summary: Pick<TourSummary, 'members' | 'balances' | 'payments' | 'settled'>,
  ownerId: string | undefined,
): OwnerSentence {
  const balance = ownerId ? (summary.balances[ownerId] ?? 0) : 0;
  if (balance > 0) return { kind: 'owed', amount: balance };
  if (balance === 0) return { kind: summary.settled ? 'settled' : 'even', amount: 0 };
  const out = summary.payments.filter((p) => p.fromId === ownerId);
  const receiver = out.length === 1 && out[0].amount === -balance ? summary.members.find((m) => m.id === out[0].toId) : undefined;
  return receiver ? { kind: 'owe', amount: -balance, to: receiver.name } : { kind: 'owe', amount: -balance };
}

/** A person's own money in words; null when they have none and spent none. */
export function personalMoneyText(p: TourSummary['personal'][string] | undefined): string | null {
  if (!p || (p.fund === 0 && p.spent === 0)) return null;
  if (p.fund === 0) return `Personal money: ${formatTaka(p.spent)} spent`;
  if (p.left < 0) return `Personal money: over by ${formatTaka(-p.left)} of ${formatTaka(p.fund)}`;
  return `Personal money: ${formatTaka(p.left)} left of ${formatTaka(p.fund)}`;
}

export function ownerSentenceText(o: OwnerSentence): string {
  switch (o.kind) {
    case 'owe':
      return `You owe ${o.to ? `${o.to} ` : ''}${formatTaka(o.amount)}`;
    case 'owed':
      return `You are owed ${formatTaka(o.amount)}`;
    case 'settled':
      return 'All settled';
    default:
      return 'You are even';
  }
}

/**
 * Treasurer cash lines worth showing. Once settled a treasurer's cash is only minus their own share, which is not a
 * real shortfall, so none are shown; a removed treasurer's cash is never shown.
 */
export function visiblePots(summary: Pick<TourSummary, 'members' | 'pots' | 'settled'>): { member: Member; pot: Paisa }[] {
  if (summary.settled) return [];
  return summary.members.filter((m) => m.isPotHolder && !m.removed).map((member) => ({ member, pot: summary.pots[member.id] ?? 0 }));
}

/** Plain text (no Markdown or HTML) that pastes cleanly into chat apps. */
export function formatTourText(summary: TourSummary, tourName: string, dateLabel: string, mode: TextMode): string {
  const { members, expenses, balances, addsUp, payments, settled } = summary;
  const nameOf = (id: string | null) => clean(members.find((m) => m.id === id)?.name ?? 'Unknown');
  const head: string[] = [`${clean(tourName)} · ${dateLabel}`];

  if (isEmptyTour(summary)) {
    head.push('No expenses or money yet');
    return head.join('\n\n');
  }

  const total = expenses.reduce((sum, e) => sum + e.amount, 0);
  const { activeCount, each } = perPersonFigure(summary);
  const peoplePart = activeCount > 0 ? ` (${activeCount} people)` : '';
  head.push(
    each !== null
      ? `Total ${formatTaka(total)} · ${formatTaka(each)} each${peoplePart}`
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

  const potLines = visiblePots(summary).map(({ member, pot }) => {
    const n = clean(member.name);
    return pot < 0 ? `Treasurer (${n}): short ${formatTaka(-pot)}` : `Treasurer (${n}): ${formatTaka(pot)} left`;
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
