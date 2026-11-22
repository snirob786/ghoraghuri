import { formatTourText, ownerSentence, ownerSentenceText, perPersonFigure, visiblePots } from '../../src/summary/format';
import { computeBalances, potStatus } from '../../src/money/balances';
import { settlePayments } from '../../src/money/settle';
import type { Expense, Member } from '../../src/money/types';
import type { TourSummary } from '../../src/services/tourService';
import { bandarbanExpenses, bandarbanMembers, bandarbanTransfers, ids } from '../fixtures/bandarban';

function summarise(members: Member[], expenses: Expense[], transfers = bandarbanTransfers): TourSummary {
  const { balances, addsUp } = computeBalances(members, expenses, transfers);
  const pots: Record<string, number> = {};
  for (const m of members) if (m.isPotHolder) pots[m.id] = potStatus(m.id, expenses, transfers);
  return {
    members, expenses, transfers, balances, addsUp, pots, personalExpenses: [], personal: {}, contributed: {}, budget: { total: 0, spent: 0, left: 0 },
    needsPayer: expenses.filter((e) => e.payerId === null),
    payments: addsUp ? settlePayments(balances) : [],
    settled: false, reopened: false,
  };
}

const bandarban = () => summarise(bandarbanMembers, bandarbanExpenses);
const short = (s = bandarban(), name = 'Bandarban') => formatTourText(s, name, '2 Jan 2026', 'short');
const full = (s = bandarban(), name = 'Bandarban') => formatTourText(s, name, '2 Jan 2026', 'full');

describe('formatTourText', () => {
  it('short text has title, total, balances, payments and pot', () => {
    const lines = short().split('\n');
    expect(lines[0]).toBe('Bandarban · 2 Jan 2026');
    for (const l of [
      'Total ৳23,080 · ৳4,616 each (5 people)',
      'Sagar Da: gets ৳4,504',
      'Dip: owes ৳1,616',
      'Ayon: owes ৳1,116',
      'Nirob: owes ৳1,056',
      'Arif: owes ৳716',
      'Dip → Sagar Da ৳1,616',
      'Ayon → Sagar Da ৳1,116',
      'Nirob → Sagar Da ৳1,056',
      'Arif → Sagar Da ৳716',
      'Treasurer (Sagar Da): short ৳9,120',
    ]) expect(lines).toContain(l);
    expect(lines.indexOf('Sagar Da: gets ৳4,504')).toBeLessThan(lines.indexOf('Dip: owes ৳1,616'));
    expect(lines.indexOf('Dip: owes ৳1,616')).toBeLessThan(lines.indexOf('Arif: owes ৳716'));
    expect(short()).not.toMatch(/Resort/);
  });

  it('full text adds a category line and all 22 expenses', () => {
    const t = full();
    expect(t).toContain('By category');
    expect(t).toContain('Stay ৳7,000');
    expect(t).toContain('Food ৳6,950');
    expect(t).toContain('Resort ৳7,000 (Sagar Da)');
    const after = t.split('\nExpenses\n')[1].split('\n').filter(Boolean);
    expect(after).toHaveLength(22);
    expect(t).toContain('Total ৳23,080 · ৳4,616 each (5 people)');
  });

  it('keeps Bangla names and the taka sign unchanged', () => {
    const members = bandarbanMembers.map((m) => (m.id === ids.sagar ? { ...m, name: 'সাগর দা' } : m));
    const t = full(summarise(members, bandarbanExpenses));
    expect(t).toContain('সাগর দা: gets ৳4,504');
    expect(t).toContain('Resort ৳7,000 (সাগর দা)');
  });

  it('has no markdown or html and never says fewest', () => {
    for (const t of [short(), full()]) {
      expect(t).not.toMatch(/[*_#`<>]/);
      expect(t).not.toMatch(/NaN|undefined|Infinity/);
      expect(t.toLowerCase()).not.toContain('fewest');
    }
  });

  it('keeps short text under 2000 chars for 200 expenses and lists none', () => {
    const many: Expense[] = Array.from({ length: 200 }, (_, i) => ({
      ...bandarbanExpenses[0], id: `x-${i}`, title: `Expense number ${i}`, amount: 10000 + i,
      shares: Object.fromEntries(bandarbanMembers.map((m) => [m.id, 2000 + Math.floor(i / 5)])),
    }));
    many.forEach((e) => { e.amount = Object.values(e.shares).reduce((a, b) => a + b, 0); });
    const s = summarise(bandarbanMembers, many);
    expect(short(s).length).toBeLessThan(2000);
    expect(short(s)).not.toContain('Expense number');
    const f = full(s);
    for (let i = 0; i < 200; i++) expect(f).toContain(`Expense number ${i} ৳`);
  });

  it('says No expenses or money yet for an empty tour', () => {
    const t = short(summarise(bandarbanMembers.slice(0, 2), [], []));
    expect(t).toContain('No expenses or money yet');
    expect(t).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('flags balances that do not add up and shows no payer', () => {
    const bad: Expense = { ...bandarbanExpenses[0], id: 'bad', title: 'Tea stall', amount: 1000, payerId: null, shares: { [ids.ayon]: 1000 } };
    const s = summarise(bandarbanMembers, [bad], []);
    expect(short(s)).toContain('Balances do not add up by ৳10');
    expect(full(s)).toContain('Tea stall ৳10 (no payer)');
  });

  it('says All settled when settled with no payments left', () => {
    const s = { ...summarise(bandarbanMembers.slice(0, 1), bandarbanExpenses.slice(0, 1).map((e) => ({ ...e, payerId: ids.nirob, shares: { [ids.nirob]: e.amount } })), []), settled: true };
    expect(short(s)).toContain('All settled');
  });

  it('omits each when not everyone shares every expense', () => {
    const one = { ...bandarbanExpenses[0], shares: { [ids.ayon]: bandarbanExpenses[0].amount } };
    const t = short(summarise(bandarbanMembers, [one], []));
    expect(t).toContain('Total ৳7,000');
    expect(t).not.toContain('each');
  });

  it('omits each for custom unequal shares across everyone', () => {
    const e = bandarbanExpenses[0];
    const unequal = { ...e, shares: Object.fromEntries(bandarbanMembers.map((m, i) => [m.id, i === 0 ? e.amount - 400 : 100])) };
    const t = short(summarise(bandarbanMembers, [unequal], []));
    expect(t).toContain('Total ৳7,000 (5 people)');
    expect(t).not.toContain('each');
  });

  it('omits each when the total does not divide exactly', () => {
    const e = { ...bandarbanExpenses[0], amount: 100, shares: { [ids.nirob]: 34, [ids.ayon]: 33, [ids.arif]: 33 } };
    const members = bandarbanMembers.filter((m) => [ids.nirob, ids.ayon, ids.arif].includes(m.id));
    const t = short(summarise(members, [e], []));
    expect(t).toContain('Total ৳1 (3 people)');
    expect(t).not.toContain('each');
  });

  it('keeps a title containing newlines and tabs on one line', () => {
    const e = { ...bandarbanExpenses[0], title: 'Boat\n  ride\tfun' };
    expect(full(summarise(bandarbanMembers, [e])).split('\n')).toContain('Boat ride fun ৳7,000 (Sagar Da)');
  });

  it('bounds short text for big groups with long names and never truncates full', () => {
    const ms: Member[] = Array.from({ length: 15 }, (_, i) => ({
      ...bandarbanMembers[1], id: `big-${i}`, name: `${String(i).padStart(2, '0')} ${'Longname'.repeat(4)}ab`, isOwner: i === 0, isPotHolder: false,
    }));
    const exps: Expense[] = ms.map((m, i) => ({
      ...bandarbanExpenses[0], id: `bx-${i}`, title: `Item ${i}`, payerId: m.id, amount: (i + 1) * 1000,
      shares: { [ms[(i + 1) % 15].id]: (i + 1) * 1000 },
    }));
    const s = summarise(ms, exps, []);
    expect(s.payments.length).toBeGreaterThan(8);
    const sh = short(s);
    expect(sh.length).toBeLessThan(2000);
    expect(sh).toMatch(/…and \d+ more \(copy full details to see all\)/);
    const f = full(s);
    expect(f).not.toContain('…and');
    for (const p of s.payments) expect(f).toContain(`${ms.find((m) => m.id === p.fromId)!.name} → ${ms.find((m) => m.id === p.toId)!.name}`);
  });
});

const member = (id: string, name: string, extra: Partial<Member> = {}): Member => ({
  id, tourId: 'x', name, isPotHolder: false, isOwner: false, removed: false, personalFund: 0, updatedAt: '', ...extra,
});
const expense = (id: string, payerId: string, amount: number, shares: Record<string, number>): Expense => ({
  id, tourId: 'x', title: id, category: 'Food', amount, payerId, shares, personalOf: null, date: '2026-01-02', updatedAt: '',
});

describe('contributions before any expense', () => {
  const members = [member('n', 'Nirob', { isOwner: true }), member('s', 'Sagar Da', { isPotHolder: true }), member('a', 'Ayon')];
  const transfers = [{ ...bandarbanTransfers[0], fromId: 'a', toId: 's', amount: 50000 }];
  const s = () => summarise(members, [], transfers);

  it('shows balances, payments and the pot instead of an empty tour', () => {
    const t = short(s());
    expect(t).not.toContain('No expenses');
    for (const l of ['Ayon: gets ৳500', 'Sagar Da: owes ৳500', 'Sagar Da → Ayon ৳500', 'Treasurer (Sagar Da): ৳500 left']) {
      expect(t.split('\n')).toContain(l);
    }
    expect(t).toContain('Total ৳0 (3 people)');
    expect(t).not.toMatch(/NaN|undefined|Infinity|each/);
  });
});

describe('perPersonFigure', () => {
  it('gives ৳4,616 each for Bandarban', () => {
    expect(perPersonFigure(bandarban())).toEqual({ activeCount: 5, each: 461600 });
  });

  it('gives no each figure once a 6th person joins who shares nothing', () => {
    const six = [...bandarbanMembers, member('m-new', 'Snigdha')];
    const sum = summarise(six, bandarbanExpenses);
    expect(perPersonFigure(sum)).toEqual({ activeCount: 6, each: null });
    const t = short(sum);
    expect(t).toContain('Total ৳23,080 (6 people)');
    expect(t).not.toContain('each');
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

describe('pot lines', () => {
  it('are hidden once the tour is settled', () => {
    const sum = { ...bandarban(), settled: true };
    expect(visiblePots(sum)).toEqual([]);
    expect(short(sum)).not.toContain('Treasurer (');
    expect(full(sum)).not.toContain('Treasurer (');
  });

  it('show before settling', () => {
    expect(visiblePots(bandarban()).map((p) => [p.member.name, p.pot])).toEqual([['Sagar Da', -912000]]);
  });

  it('are never shown for a removed pot holder', () => {
    const members = bandarbanMembers.map((m) => (m.id === ids.sagar ? { ...m, removed: true } : m));
    const sum = summarise(members, bandarbanExpenses);
    expect(visiblePots(sum)).toEqual([]);
    expect(short(sum)).not.toContain('Treasurer (');
  });
});
