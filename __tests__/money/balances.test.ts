import { computeBalances, potStatus, expensesNeedingPayer } from '../../src/money/balances';
import { categoryTotals, DEFAULT_CATEGORIES } from '../../src/money/categories';
import { equalSplit } from '../../src/money/split';
import type { Expense, Member } from '../../src/money/types';
import { bandarbanExpenses, bandarbanMembers, bandarbanTransfers, ids } from '../fixtures/bandarban';

function expense(over: Partial<Expense> & Pick<Expense, 'amount' | 'payerId' | 'shares'>): Expense {
  return { id: 'e', tourId: 't', title: 'x', category: 'Food', personalOf: null, date: '2026-01-01', status: 'approved', updatedAt: '2026-01-01T00:00:00.000Z', ...over };
}
function member(id: string, extra: Partial<Member> = {}): Member {
  return { id, tourId: 't', name: id, isPotHolder: false, isOwner: false, removed: false, personalFund: 0, updatedAt: '2026-01-01T00:00:00.000Z', ...extra };
}

describe('Bandarban fixture', () => {
  it('has 22 expenses totalling 2,308,000 paisa', () => {
    expect(bandarbanExpenses).toHaveLength(22);
    expect(bandarbanExpenses.reduce((s, e) => s + e.amount, 0)).toBe(2308000);
  });

  it('computes the corrected balances', () => {
    const { balances, addsUp } = computeBalances(bandarbanMembers, bandarbanExpenses, bandarbanTransfers);
    expect(balances).toEqual({
      [ids.nirob]: -105600,
      [ids.ayon]: -111600,
      [ids.arif]: -71600,
      [ids.sagar]: 450400,
      [ids.dip]: -161600,
    });
    expect(addsUp).toBe(true);
  });

  it('shows the pot holder 9,120 taka short once the tour has started (he paid as they went)', () => {
    expect(potStatus(ids.sagar, bandarbanExpenses, bandarbanTransfers, '2026-01-01')).toBe(-912000);
  });

  it('before the tour starts, what the treasurer pays is his own advance and leaves the treasure alone', () => {
    expect(potStatus(ids.sagar, bandarbanExpenses, bandarbanTransfers, null)).toBe(1396000);
    expect(potStatus(ids.sagar, bandarbanExpenses, bandarbanTransfers, '2026-01-03')).toBe(1396000);
  });
});

describe('computeBalances edge cases', () => {
  it('flags expenses without a payer and does not throw', () => {
    const e = expense({ amount: 1000, payerId: null, shares: equalSplit(1000, ['a', 'b']) });
    expect(expensesNeedingPayer([e, expense({ id: 'ok', amount: 100, payerId: 'a', shares: { a: 100 } })])).toEqual([e]);
    const { balances, addsUp } = computeBalances([member('a'), member('b')], [e], []);
    expect(addsUp).toBe(false);
    expect(balances).toEqual({ a: -500, b: -500 });
  });

  it('handles an empty tour', () => {
    const { balances, addsUp } = computeBalances([member('a'), member('b')], [], []);
    expect(balances).toEqual({ a: 0, b: 0 });
    expect(addsUp).toBe(true);
  });

  it('handles a one-member tour', () => {
    const e = expense({ amount: 500, payerId: 'a', shares: { a: 500 } });
    const { balances, addsUp } = computeBalances([member('a')], [e], []);
    expect(balances).toEqual({ a: 0 });
    expect(addsUp).toBe(true);
  });

  it('keeps a balance entry for a removed member in a past expense', () => {
    const e = expense({ amount: 300, payerId: 'a', shares: equalSplit(300, ['a', 'gone']) });
    const { balances } = computeBalances([member('a'), member('gone', { removed: true })], [e], []);
    expect(balances.gone).toBe(-150);
    expect(balances.a).toBe(150);
  });

  it('keeps entries for ids missing from the members list', () => {
    const e = expense({ amount: 300, payerId: 'a', shares: equalSplit(300, ['a', 'ghost']) });
    const { balances, addsUp } = computeBalances([member('a')], [e], []);
    expect(balances.ghost).toBe(-150);
    expect(addsUp).toBe(true);
  });
});

describe('categoryTotals', () => {
  it('groups, sums and sorts descending, counting non-default categories', () => {
    const mk = (category: string, amount: number) => expense({ category, amount, payerId: 'a', shares: { a: amount } });
    const result = categoryTotals([mk('Food', 100), mk('Transport', 500), mk('Food', 200), mk('Souvenirs', 400)]);
    expect(result).toEqual([
      { category: 'Transport', total: 500 },
      { category: 'Souvenirs', total: 400 },
      { category: 'Food', total: 300 },
    ]);
  });

  it('exposes the default categories', () => {
    expect(DEFAULT_CATEGORIES).toEqual(['Food', 'Transport', 'Stay', 'Activities', 'Other']);
  });
});
