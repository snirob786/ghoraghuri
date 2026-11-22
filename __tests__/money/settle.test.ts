import { computeBalances } from '../../src/money/balances';
import { settlePayments } from '../../src/money/settle';
import { bandarbanExpenses, bandarbanMembers, bandarbanTransfers, ids } from '../fixtures/bandarban';

const bandarbanBalances = () =>
  computeBalances(bandarbanMembers, bandarbanExpenses, bandarbanTransfers).balances;

describe('settlePayments', () => {
  it('settles Bandarban with 4 payments, all to Sagar', () => {
    expect(settlePayments(bandarbanBalances())).toEqual([
      { fromId: ids.dip, toId: ids.sagar, amount: 161600 },
      { fromId: ids.ayon, toId: ids.sagar, amount: 111600 },
      { fromId: ids.nirob, toId: ids.sagar, amount: 105600 },
      { fromId: ids.arif, toId: ids.sagar, amount: 71600 },
    ]);
  });

  it('leaves every balance at 0 once payments are applied', () => {
    const balances = bandarbanBalances();
    const after = { ...balances };
    for (const p of settlePayments(balances)) {
      after[p.fromId] += p.amount;
      after[p.toId] -= p.amount;
    }
    expect(Object.values(after).every((v) => v === 0)).toBe(true);
  });

  it('pairs largest creditor with largest debtor greedily', () => {
    expect(settlePayments({ a: 7000, b: 3000, c: -6000, d: -4000 })).toEqual([
      { fromId: 'c', toId: 'a', amount: 6000 },
      { fromId: 'd', toId: 'b', amount: 3000 },
      { fromId: 'd', toId: 'a', amount: 1000 },
    ]);
  });

  it('breaks ties by id ascending', () => {
    expect(settlePayments({ z: 500, a: 500, y: -500, b: -500 })).toEqual([
      { fromId: 'b', toId: 'a', amount: 500 },
      { fromId: 'y', toId: 'z', amount: 500 },
    ]);
  });

  it('returns [] for all-zero balances', () => {
    expect(settlePayments({ a: 0, b: 0 })).toEqual([]);
  });

  it('throws naming the difference when balances do not sum to 0', () => {
    expect(() => settlePayments({ a: 1000, b: -400 })).toThrow(/600/);
  });

  it('is deterministic and does not mutate its input', () => {
    const balances = bandarbanBalances();
    const copy = { ...balances };
    const first = settlePayments(balances);
    expect(settlePayments(balances)).toEqual(first);
    expect(balances).toEqual(copy);
  });
});
