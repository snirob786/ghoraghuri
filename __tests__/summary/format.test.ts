import { formatTourText, ownerSentence, ownerSentenceText, perPersonFigure, tourBalance, treasureLeft, visiblePots } from '../../src/summary/format';
import { computeBalances, potStatus } from '../../src/money/balances';
import { paymentsOf } from '../../src/money/payments';
import { settlePayments } from '../../src/money/settle';
import type { Expense, Member } from '../../src/money/types';
import type { TourSummary } from '../../src/services/tourService';
import { bandarbanExpenses, bandarbanMembers, bandarbanTransfers, ids } from '../fixtures/bandarban';

function budgetOf(expenses: Expense[], transfers: typeof bandarbanTransfers) {
  const total = transfers.filter((t) => t.kind === 'contribution').reduce((sum, t) => sum + t.amount, 0);
  const spent = expenses.reduce((sum, e) => sum + e.amount, 0);
  return { total, spent, left: total - spent };
}

function summarise(members: Member[], expenses: Expense[], transfers = bandarbanTransfers): TourSummary {
  const { balances, due, addsUp } = computeBalances(members, expenses, transfers);
  const pots: Record<string, number> = {};
  // Bandarban was paid as they went, from the first day of the tour: a treasurer's payment is from the treasure.
  const holders = new Set(members.filter((m) => m.isPotHolder).map((m) => m.id));
  const advances: Record<string, number> = {};
  let treasureSpent = 0;
  for (const e of expenses) for (const p of paymentsOf(e)) {
    if (holders.has(p.payerId) && p.date >= '2026-01-01') treasureSpent += p.amount;
    else advances[p.payerId] = (advances[p.payerId] ?? 0) + p.amount;
  }
  for (const m of members) if (m.isPotHolder) pots[m.id] = potStatus(m.id, expenses, transfers, '2026-01-01');
  return {
    members, expenses, transfers, balances, due, addsUp, pots, personalExpenses: [], personal: {}, contributed: {}, treasureSince: '2026-01-01', advances, treasureSpent, enteredBeforeStart: [], waiting: { expenses: [], transfers: [] }, budget: budgetOf(expenses, transfers),
    needsPayer: expenses.filter((e) => e.payerId === null),
    payments: addsUp ? settlePayments(balances) : [],
    settled: false, reopened: false,
  };
}

const bandarban = () => summarise(bandarbanMembers, bandarbanExpenses);
const short = (s = bandarban(), name = 'Bandarban') => formatTourText(s, name, '2 Jan 2026', 'short');
const full = (s = bandarban(), name = 'Bandarban') => formatTourText(s, name, '2 Jan 2026', 'full');

describe('formatTourText', () => {
  it('short text is only the tour totals and spending by category', () => {
    expect(short().split('\n\n').slice(0, 2)).toEqual([
      'Bandarban · 2 Jan 2026\n5 people',
      'Into treasure: ৳13,960\nSpent from treasure: ৳23,080\nTreasure short by: ৳9,120\nTotal expenses: ৳23,080',
    ]);
    expect(short()).toContain('By category');
    expect(short()).toContain('Food ৳6,950');
    expect(short()).not.toMatch(/Resort/);
  });

  it('full text adds every expense with its amount and no payer', () => {
    const lines = full().split('\nExpenses\n')[1].split('\n');
    expect(lines).toHaveLength(22);
    expect(lines).toContain('Resort ৳7,000');
  });

  it.each([['short', short], ['full', full]])('%s text has no individual data', (_mode, make) => {
    const t = make();
    for (const m of bandarbanMembers) expect(t).not.toContain(m.name);
    expect(t).not.toMatch(/owes|gets|settle|Treasurer|each|paid|payer|→/i);
    // Ayon's, Dip's and Sagar's balances, and the per-head share.
    for (const figure of ['৳1,116', '৳1,616', '৳4,504', '৳4,616']) expect(t).not.toContain(figure);
  });

  it('says the cash in hand while the treasure covers the spending', () => {
    const t = short(summarise(bandarbanMembers, bandarbanExpenses.slice(0, 1)));
    expect(t).toContain('Treasure (cash in hand): ৳');
    expect(t).not.toMatch(/short by|Budget/);
  });

  it('leaves out the cash in hand once the tour is settled', () => {
    const s = { ...summarise(bandarbanMembers, bandarbanExpenses.slice(0, 1)), settled: true };
    expect(short(s)).not.toContain('cash in hand');
    expect(short(s)).toContain('Into treasure: ৳');
  });

  it('with nothing put in, spending from the treasure shows it short', () => {
    const t = short(summarise(bandarbanMembers, bandarbanExpenses, []));
    expect(t).toContain('Into treasure: ৳0\nSpent from treasure: ৳23,080\nTreasure short by: ৳23,080');
    expect(t).not.toMatch(/Budget/);
  });

  it('with no treasurer, says only the advances and the total', () => {
    const noTreasurer = bandarbanMembers.map((m) => ({ ...m, isPotHolder: false }));
    const t = short(summarise(noTreasurer, bandarbanExpenses, []));
    expect(t).not.toMatch(/treasure|Treasure|Budget/);
    expect(t).toContain('Advances: ৳23,080\nTotal expenses: ৳23,080');
  });

  it('shows money put into the treasure before any expense', () => {
    const t = short(summarise(bandarbanMembers, []));
    expect(t).toContain('Into treasure: ৳13,960\nSpent from treasure: ৳0\nTreasure (cash in hand): ৳13,960\nTotal expenses: ৳0');
    expect(t).not.toMatch(/By category|NaN|undefined/);
  });

  it('counts payments made by people themselves as advances', () => {
    const own = bandarbanExpenses.slice(0, 1).map((e) => ({ ...e, date: '2025-12-20' }));
    const t = short(summarise(bandarbanMembers, own, []));
    expect(t).toMatch(/Advances: ৳/);
  });

  it('counts one person as a person', () => {
    expect(short(summarise(bandarbanMembers.slice(0, 1), bandarbanExpenses, []))).toContain('1 person\n');
  });

  it('keeps a Bangla title and the taka sign unchanged, on one line', () => {
    const e = { ...bandarbanExpenses[0], title: 'নৌকা\n  ভাড়া\tঘাট' };
    expect(full(summarise(bandarbanMembers, [e])).split('\n')).toContain('নৌকা ভাড়া ঘাট ৳7,000');
  });

  it('has no markdown or html', () => {
    for (const t of [short(), full()]) {
      expect(t).not.toMatch(/[*_#`<>]/);
      expect(t).not.toMatch(/NaN|undefined|Infinity/);
    }
  });

  it('keeps short text under 2000 chars with many custom categories and never truncates full', () => {
    const many: Expense[] = Array.from({ length: 200 }, (_, i) => ({
      ...bandarbanExpenses[0], id: `x-${i}`, title: `Expense number ${i}`, category: `A long custom category name ${i}`,
    }));
    const s = summarise(bandarbanMembers, many);
    expect(short(s).length).toBeLessThan(2000);
    expect(short(s)).toMatch(/…and \d+ more \(copy full details to see all\)/);
    expect(short(s)).not.toContain('Expense number');
    const f = full(s);
    expect(f).not.toContain('…and');
    for (let i = 0; i < 200; i++) expect(f).toContain(`Expense number ${i} ৳`);
  });

  it('says No expenses or money yet when nothing is shared, even with personal expenses', () => {
    const s = summarise(bandarbanMembers, [], []);
    const personal = { ...bandarbanExpenses[0], title: 'Private gift', shares: {}, personalOf: ids.nirob };
    const t = full({ ...s, personalExpenses: [personal] });
    expect(t).toContain('No expenses or money yet');
    expect(t).not.toContain('Private gift');
  });

  it('still warns when the totals cannot be trusted', () => {
    const bad: Expense = { ...bandarbanExpenses[0], amount: 1000, payerId: null, shares: { [ids.ayon]: 1000 } };
    expect(short(summarise(bandarbanMembers, [bad], []))).toContain('Balances do not add up by ৳10');
  });
});

const member = (id: string, name: string, extra: Partial<Member> = {}): Member => ({
  id, tourId: 'x', name, isPotHolder: false, isOwner: false, removed: false, personalFund: 0, updatedAt: '', ...extra,
});
const expense = (id: string, payerId: string, amount: number, shares: Record<string, number>): Expense => ({
  id, tourId: 'x', title: id, category: 'Food', amount, payerId, shares, personalOf: null, date: '2026-01-02', status: 'approved', updatedAt: '',
});

describe('perPersonFigure', () => {
  it('gives ৳4,616 each for Bandarban', () => {
    expect(perPersonFigure(bandarban())).toEqual({ activeCount: 5, each: 461600 });
  });

  it('gives no each figure once a 6th person joins who shares nothing', () => {
    const six = [...bandarbanMembers, member('m-new', 'Snigdha')];
    const sum = summarise(six, bandarbanExpenses);
    expect(perPersonFigure(sum)).toEqual({ activeCount: 6, each: null });
  });

  it('gives no each figure without expenses', () => {
    expect(perPersonFigure(summarise(bandarbanMembers, [], []))).toEqual({ activeCount: 5, each: null });
  });
});

describe('ownerSentence', () => {
  const three = [member('n', 'Nirob', { isOwner: true }), member('a', 'Ayon'), member('b', 'Bithi')];
  const twoReceivers = () =>
    summarise(three, [expense('e1', 'a', 50000, { n: 25000, a: 25000 }), expense('e2', 'b', 30000, { n: 15000, b: 15000 })], []);

  it('names nobody when the owner pays two people', () => {
    const sum = twoReceivers();
    expect(sum.payments).toHaveLength(2);
    expect(ownerSentence(sum, 'n')).toEqual({ kind: 'owe', amount: 40000 });
    expect(ownerSentenceText(ownerSentence(sum, 'n'))).toBe('You owe ৳400');
  });

  it('names the receiver when one payment covers the whole balance', () => {
    const o = ownerSentence(bandarban(), ids.nirob);
    expect(o).toEqual({ kind: 'owe', amount: 105600, to: 'Sagar Da' });
    expect(ownerSentenceText(o)).toBe('You owe Sagar Da ৳1,056');
  });

  it('says owed, even and settled', () => {
    const owed = summarise(three, [expense('e1', 'n', 20000, { n: 10000, a: 10000 })], []);
    expect(ownerSentenceText(ownerSentence(owed, 'n'))).toBe('You are owed ৳100');
    const even = summarise(three, [expense('e1', 'n', 20000, { n: 20000 })], []);
    expect(ownerSentenceText(ownerSentence(even, 'n'))).toBe('You are even');
    expect(ownerSentenceText(ownerSentence({ ...even, settled: true }, 'n'))).toBe('All settled');
  });

  it('is even when there is no owner', () => {
    expect(ownerSentence(bandarban(), undefined)).toEqual({ kind: 'even', amount: 0 });
  });
});

describe('treasureLeft', () => {
  const advancesOnly = () => summarise(bandarbanMembers, [], bandarbanTransfers);

  it('is what the treasurer holds from the advances when nothing has been paid out', () => {
    expect(treasureLeft(advancesOnly())).toBe(1396000);
  });

  it('is zero, not negative, once the treasurer has paid out more than the advances', () => {
    expect(visiblePots(bandarban()).map((p) => p.pot)).toEqual([-912000]);
    expect(treasureLeft(bandarban())).toBe(0);
  });

  it('is zero once settled, or without a treasurer', () => {
    expect(treasureLeft({ ...advancesOnly(), settled: true })).toBe(0);
    expect(treasureLeft(summarise(bandarbanMembers.map((m) => ({ ...m, isPotHolder: false })), []))).toBe(0);
  });
});

describe('tourBalance', () => {
  // The tour money in hand; what is due to sellers never changes it.
  it('is the in treasure', () => {
    expect(tourBalance(300000)).toBe(300000);
  });

  it('goes below zero when more was paid from the tour money than the advances recorded', () => {
    expect(tourBalance(-827000)).toBe(-827000);
    expect(Object.is(tourBalance(-0), 0)).toBe(true);
  });
});

describe('pot lines', () => {
  it('are hidden once the tour is settled', () => {
    const sum = { ...bandarban(), settled: true };
    expect(visiblePots(sum)).toEqual([]);
  });

  it('show before settling', () => {
    expect(visiblePots(bandarban()).map((p) => [p.member.name, p.pot])).toEqual([['Sagar Da', -912000]]);
  });

  it('are never shown for a removed pot holder', () => {
    const members = bandarbanMembers.map((m) => (m.id === ids.sagar ? { ...m, removed: true } : m));
    const sum = summarise(members, bandarbanExpenses);
    expect(visiblePots(sum)).toEqual([]);
  });
});
