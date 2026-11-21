import { formatTourText } from '../../src/summary/format';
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
    members, expenses, transfers, balances, addsUp, pots,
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
      'Pot (Sagar Da): short ৳9,120',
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

  it('says No expenses yet for an empty tour', () => {
    const t = short(summarise(bandarbanMembers.slice(0, 2), [], []));
    expect(t).toContain('No expenses yet');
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
