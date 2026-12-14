import { categoryTotals } from '../money/categories';
import { formatTaka } from '../money/taka';
import { personBreakdown } from '../money/person';
import type { Member, Paisa } from '../money/types';
import type { TourSummary } from '../services/tourService';

export type TextMode = 'short' | 'full' | 'summary';

const SHORT_LIMIT = 1800;
const HARD_LIMIT = 1990;

/** Collapse newlines, tabs and runs of spaces so one pasted line is never split. */
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** A tour with neither expenses nor money in or out has nothing to show yet. */
export const isEmptyTour = (s: Pick<TourSummary, 'expenses' | 'transfers'> & Partial<Pick<TourSummary, 'personalExpenses'>>) =>
  s.expenses.length === 0 && s.transfers.length === 0 && (s.personalExpenses?.length ?? 0) === 0;

/**
 * The "each" figure, shown only when it is exactly true for everyone: every expense is shared by every
 * active member, shares differ by at most 1 paisa, the total divides exactly, and each person's shares
 * add up to that figure (leftover paisa land on the same people, so they can pile up).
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
  const exactForEveryone = () => active.every((m) => expenses.reduce((sum, e) => sum + e.shares[m.id], 0) === total / active.length);
  const show = active.length > 0 && expenses.length > 0 && total % active.length === 0 && expenses.every(evenlyShared) && exactForEveryone();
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

/**
 * The treasure: the advances the treasurers hold, less what they have paid out for costs. It never goes below zero: a
 * treasurer who paid more than the advances put their own money in, which is not treasure. Zero once settled.
 */
export function treasureLeft(summary: Pick<TourSummary, 'members' | 'pots' | 'settled'>): Paisa {
  return Math.max(0, tourMoney(summary));
}

/**
 * The tour money as the books have it: every advance recorded, less everything paid from the tour money. Below zero
 * when more was paid from it than the advances recorded, so each new advance always moves it.
 */
export function tourMoney(summary: Pick<TourSummary, 'members' | 'pots' | 'settled'>): Paisa {
  return visiblePots(summary).reduce((sum, p) => sum + p.pot, 0);
}

/**
 * The big figure: the tour money in hand. Advances in, less what was paid from them. Below zero when more was paid
 * than the advances recorded. What is still due to sellers is its own row and never changes this figure.
 */
export const tourBalance = (money: Paisa): Paisa => money + 0; // + 0 turns -0 into 0

/** A person's own money in words; null when they have none and spent none. */
export function personalMoneyText(p: TourSummary['personal'][string] | undefined): string | null {
  if (!p || (p.fund === 0 && p.spent === 0)) return null;
  if (p.fund === 0) return `Personal money: ${formatTaka(p.spent)} spent`;
  if (p.left < 0) return `Personal money: over by ${formatTaka(-p.left)} of ${formatTaka(p.fund)}`;
  return `Personal money: ${formatTaka(p.left)} left of ${formatTaka(p.fund)}`;
}

/** A balance as TalkBack should say it, for rows whose label replaces the visible words. */
export const balanceWords = (b: Paisa, settled: boolean) =>
  b > 0 ? `gets ${formatTaka(b)}` : b < 0 ? `owes ${formatTaka(-b)}` : settled ? 'settled' : 'even';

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

/**
 * What Share and Copy send to the group: tour totals and shared expenses only. Nothing about any one
 * person (balance, share, payer, settlement, personal money); that is on the person's own page.
 * Plain text (no Markdown or HTML) that pastes cleanly into chat apps.
 */
export function formatTourText(summary: TourSummary, tourName: string, dateLabel: string, mode: TextMode): string {
  const { members, expenses, balances, due, addsUp, budget, settled, treasureSpent, advances } = summary;
  const count = members.filter((m) => !m.removed).length;
  const sections = [`${clean(tourName)} · ${dateLabel}\n${count} ${count === 1 ? 'person' : 'people'}`];

  if (mode === 'summary') return [sections[0], ...summarySections(summary)].join('\n\n');

  if (expenses.length === 0 && budget.total === 0) return [...sections, 'No expenses or money yet'].join('\n\n');

  // The same cash book as the Overview, in group terms: the treasure, the advances, the cost and what is still due.
  const totals: string[] = [];
  if (budget.total > 0 || treasureSpent !== 0) {
    totals.push(`Into treasure: ${formatTaka(budget.total)}`, `Spent from treasure: ${formatTaka(treasureSpent)}`);
    if (!settled) {
      const cash = tourMoney(summary);
      totals.push(cash < 0 ? `Treasure short by: ${formatTaka(-cash)}` : `Treasure (cash in hand): ${formatTaka(cash)}`);
    }
  }
  const advanceTotal = Object.values(advances).reduce((sum, v) => sum + v, 0);
  if (advanceTotal !== 0) totals.push(`Advances: ${formatTaka(advanceTotal)}`);
  totals.push(`Total expenses: ${formatTaka(budget.spent)}`);
  if (due > 0) totals.push(`Still to pay the sellers: ${formatTaka(due)}`);
  if (!addsUp) {
    const imbalance = Math.abs(Object.values(balances).reduce((sum, b) => sum + b, 0) + due);
    totals.push(`Balances do not add up by ${formatTaka(imbalance)}`);
  }
  sections.push(totals.join('\n'));

  const categories = categoryTotals(expenses).filter((c) => c.total > 0).map((c) => `${clean(c.category)} ${formatTaka(c.total)}`);
  const build = (shown: number) => {
    if (categories.length === 0) return sections.join('\n\n');
    const lines = ['By category', ...categories.slice(0, shown)];
    if (shown < categories.length) lines.push(`…and ${categories.length - shown} more (copy full details to see all)`);
    return [...sections, lines.join('\n')].join('\n\n');
  };

  if (mode === 'short') {
    let shown = categories.length;
    while (shown > 0 && build(shown).length > SHORT_LIMIT) shown--;
    return build(shown).slice(0, HARD_LIMIT);
  }

  if (expenses.length === 0) return build(categories.length);
  const newestFirst = expenses
    .map((e, i) => ({ e, i }))
    .sort((a, b) => (a.e.date < b.e.date ? 1 : a.e.date > b.e.date ? -1 : b.i - a.i))
    .map(({ e }) => `${clean(e.title)} ${formatTaka(e.amount)}`);
  return [build(categories.length), ['Expenses', ...newestFirst].join('\n')].join('\n\n');
}

export type PersonFigures = { id: string; name: string; paid: Paisa; advance: Paisa; intoTreasure: Paisa; cost: Paisa; balance: Paisa; holds: Paisa };
export type SummaryFigures = {
  collected: Paisa; cost: Paisa; each: Paisa | null; due: Paisa; cash: Paisa; settled: boolean; people: PersonFigures[];
};

/**
 * The tour in a few figures, for the summary share, the share image and the People page: what people put in, what the
 * tour cost, and each person's paid, cost and balance. One source, so the text, the image and the screens always agree.
 */
export function summaryFigures(summary: TourSummary): SummaryFigures {
  const { members, expenses, balances, due, budget, settled, advances, contributed, pots } = summary;
  const costOf = (id: string) => expenses.reduce((sum, e) => sum + (e.shares[id] ?? 0), 0);
  const people = members
    .filter((m) => !m.removed || (balances[m.id] ?? 0) !== 0)
    .map((m) => {
      const advance = advances[m.id] ?? 0;
      const intoTreasure = contributed[m.id] ?? 0;
      return {
        id: m.id, name: clean(m.name), advance, intoTreasure, paid: advance + intoTreasure, cost: costOf(m.id),
        balance: balances[m.id] ?? 0, holds: !settled && m.isPotHolder ? Math.max(0, pots[m.id] ?? 0) : 0,
      };
    });
  const costs = new Set(people.map((p) => p.cost));
  return {
    collected: people.reduce((sum, p) => sum + p.paid, 0),
    cost: budget.spent,
    each: people.length > 1 && costs.size === 1 ? [...costs][0] : null,
    due,
    cash: settled ? 0 : tourMoney(summary),
    settled,
    people,
  };
}

/** A balance as + or −, the way the summary share and image show it. */
export const signedTaka = (b: Paisa, settled: boolean) =>
  b === 0 ? (settled ? 'settled' : 'even') : `${b > 0 ? '+' : '−'}${formatTaka(Math.abs(b))}`;

/**
 * The summary share: totals, then each person's paid, cost and status. The user asked for this one to name people;
 * the short and full texts stay free of anyone's own figures.
 */
function summarySections(summary: TourSummary): string[] {
  if (summary.expenses.length === 0 && summary.budget.total === 0) return ['No expenses or money yet'];
  const f = summaryFigures(summary);
  const totals = [`Total collected: ${formatTaka(f.collected)}`, `Total cost: ${formatTaka(f.cost)}`];
  if (f.each !== null) totals.push(`Cost per person: ${formatTaka(f.each)}`);
  if (f.due > 0) totals.push(`Still to pay the sellers: ${formatTaka(f.due)}`);
  const lines = f.people.map((p) => {
    const note = p.holds > 0 && p.balance !== 0 ? ` (holds ${formatTaka(p.holds)} of the treasure)` : '';
    return `${p.name}: paid ${formatTaka(p.paid)} · cost ${formatTaka(p.cost)} · ${signedTaka(p.balance, f.settled)}${note}`;
  });
  return [totals.join('\n'), ['Per person: paid · cost · status', ...lines].join('\n'), '+ gets money back at settle · − has to pay'];
}

/** Who pays whom, from the owner's side: "You pay Sagar Da", "Ayon pays you". */
export function whoPays(p: { fromId: string; toId: string }, members: Pick<Member, 'id' | 'name' | 'isOwner'>[], tense: 'plan' | 'done' = 'plan'): string {
  const who = new Map(members.map((m) => [m.id, m]));
  const from = who.get(p.fromId);
  const to = who.get(p.toId);
  const subject = from?.isOwner ? 'You' : (from?.name ?? 'Someone');
  const object = to?.isOwner ? 'you' : (to?.name ?? 'someone');
  const verb = tense === 'done' ? 'paid' : from?.isOwner ? 'pay' : 'pays';
  return `${subject} ${verb} ${object}`;
}

/** One line of the settle-up preview: "You pay Sagar Da ৳1,056", "Ayon pays you ৳500". */
export function paymentLine(
  p: { fromId: string; toId: string; amount: Paisa },
  members: Pick<Member, 'id' | 'name' | 'isOwner'>[],
): string {
  return `${whoPays(p, members)} ${formatTaka(p.amount)}`;
}

export type BalanceLines = { paidIn: Paisa; paidToOthers: Paisa; share: Paisa; holding: Paisa; receivedBack: Paisa };

/**
 * One person's balance as plain lines: paid in + paid to others − share − treasure cash held − received back.
 * A treasurer's (even a removed one's, or on a settled tour) settle-ups, cash passed to other treasurers and
 * spending from the treasure all sit inside the cash they hold, so only their own cash counts as paid in.
 */
export function balanceLines(summary: TourSummary, memberId: string): BalanceLines {
  const b = personBreakdown(memberId, summary.expenses, summary.transfers);
  const advance = summary.advances[memberId] ?? 0;
  const contributions = b.transfers.filter((t) => t.kind === 'contribution' && t.fromId === memberId);
  const own = contributions.filter((t) => t.toId === memberId).reduce((s, t) => s + t.amount, 0);
  const toOthers = contributions.filter((t) => t.toId !== memberId).reduce((s, t) => s + t.amount, 0);
  if (summary.members.find((m) => m.id === memberId)?.isPotHolder) {
    return { paidIn: advance + own, paidToOthers: 0, share: b.share, holding: summary.pots[memberId] ?? 0, receivedBack: 0 };
  }
  return { paidIn: advance + toOthers, paidToOthers: b.given - toOthers, share: b.share, holding: 0, receivedBack: b.received };
}
