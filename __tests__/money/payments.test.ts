import { computeBalances, expensesNeedingPayer, potStatus } from '../../src/money/balances';
import { dueOf, paidTotal, paymentsOf, checkPayments } from '../../src/money/payments';
import { personBreakdown } from '../../src/money/person';
import { equalSplit } from '../../src/money/split';
import type { Expense, ExpensePayment, Member } from '../../src/money/types';

const member = (id: string, extra: Partial<Member> = {}): Member => ({
  id, tourId: 't', name: id, isPotHolder: false, isOwner: false, removed: false, personalFund: 0, updatedAt: 'u', ...extra,
});
const expense = (over: Partial<Expense> & Pick<Expense, 'amount' | 'shares'>): Expense => ({
  id: 'e', tourId: 't', title: 'x', category: 'Stay', payerId: null, personalOf: null, date: '2026-01-01', status: 'approved', updatedAt: 'u', ...over,
});
const pay = (payerId: string, amount: number, kind: ExpensePayment['kind'] = 'advance', date = '2026-01-01'): ExpensePayment => ({ payerId, amount, date, kind });

const five = ['me', 'p', 'x', 'y', 'z'];
const members = five.map((id) => member(id));
// Hotel A 4,000 with a 2,000 advance from P. Hotel B 10,000 with a 3,000 advance from me. Everyone shares both.
const hotelA = expense({ id: 'a', amount: 400000, payerId: 'p', payments: [pay('p', 200000)], shares: equalSplit(400000, five) });
const hotelB = expense({ id: 'b', amount: 1000000, payerId: 'me', payments: [pay('me', 300000)], shares: equalSplit(1000000, five) });

describe('advance payments', () => {
  it('shares the whole cost from day one and keeps the unpaid part as a debt to the hotels', () => {
    const { balances, due, addsUp } = computeBalances(members, [hotelA, hotelB], []);
    expect(balances).toEqual({ me: 20000, p: -80000, x: -280000, y: -280000, z: -280000 });
    expect(due).toBe(900000);
    expect(addsUp).toBe(true);
  });

  it('moves the balances when the rest is paid at the hotel', () => {
    const paidA = { ...hotelA, payments: [pay('p', 200000), pay('me', 200000, 'balance', '2026-01-05')] };
    const paidB = { ...hotelB, payments: [pay('me', 300000), pay('me', 700000, 'balance', '2026-01-05')] };
    const { balances, due, addsUp } = computeBalances(members, [paidA, paidB], []);
    expect(due).toBe(0);
    expect(addsUp).toBe(true);
    expect(balances).toEqual({ me: 1200000 - 280000, p: 200000 - 280000, x: -280000, y: -280000, z: -280000 });
  });

  it('credits every payer of one expense, as with transport paid by three people', () => {
    const transport = expense({ amount: 300000, payments: [pay('x', 100000, 'full'), pay('y', 100000, 'full'), pay('z', 100000, 'full')], shares: equalSplit(300000, five) });
    const { balances, due } = computeBalances(members, [transport], []);
    expect(due).toBe(0);
    expect(balances).toEqual({ me: -60000, p: -60000, x: 40000, y: 40000, z: 40000 });
  });

  it('treats an expense saved before payments existed as fully paid by its payer', () => {
    const old = expense({ amount: 1000, payerId: 'a', shares: { a: 500, b: 500 } });
    expect(paymentsOf(old)).toEqual([{ payerId: 'a', amount: 1000, date: '2026-01-01', kind: 'full' }]);
    expect(dueOf(old)).toBe(0);
    expect(computeBalances([member('a'), member('b')], [old], []).balances).toEqual({ a: 500, b: -500 });
  });

  it('an expense booked with nothing paid yet is a debt, not a missing payer', () => {
    const booked = expense({ amount: 1000, payments: [], shares: { a: 500, b: 500 } });
    expect(expensesNeedingPayer([booked])).toEqual([]);
    expect(dueOf(booked)).toBe(1000);
    const { balances, due, addsUp } = computeBalances([member('a'), member('b')], [booked], []);
    expect(balances).toEqual({ a: -500, b: -500 });
    expect(due).toBe(1000);
    expect(addsUp).toBe(true);
  });

  it('still flags an old expense that has no payer', () => {
    const lost = expense({ amount: 1000, payerId: null, shares: { a: 500, b: 500 } });
    expect(expensesNeedingPayer([lost])).toEqual([lost]);
    expect(computeBalances([member('a'), member('b')], [lost], []).addsUp).toBe(false);
  });

  it('ignores personal expenses', () => {
    const mine = expense({ amount: 500, payerId: 'a', personalOf: 'a', shares: {} });
    expect(computeBalances([member('a')], [mine], [])).toEqual({ balances: { a: 0 }, due: 0, addsUp: true });
  });

  it('the treasurer cash falls only by what the treasurer actually paid', () => {
    const e = expense({ amount: 1000000, payments: [pay('t1', 300000), pay('me', 100000)], shares: {} });
    expect(potStatus('t1', [e], [], '2026-01-01')).toBe(-300000);
  });

  it('a person breakdown counts what they paid across payments and still equals the balance', () => {
    const { balances } = computeBalances(members, [hotelA, hotelB], []);
    const me = personBreakdown('me', [hotelA, hotelB], []);
    expect(me.paid).toBe(300000);
    expect(me.share).toBe(280000);
    expect(me.balance).toBe(balances.me);
    expect(personBreakdown('p', [hotelA, hotelB], []).paid).toBe(200000);
  });
});

describe('checkPayments', () => {
  it('accepts payments up to the cost and reports what is left', () => {
    expect(checkPayments(400000, [pay('p', 200000)])).toEqual({ ok: true, due: 200000 });
    expect(checkPayments(400000, [])).toEqual({ ok: true, due: 400000 });
    expect(paidTotal(hotelA)).toBe(200000);
  });
  it('rejects more than the cost, zero, fractions and a missing payer', () => {
    expect(checkPayments(400000, [pay('p', 300000), pay('me', 200000)])).toEqual({ ok: false, reason: 'over' });
    expect(checkPayments(400000, [pay('p', 0)])).toEqual({ ok: false, reason: 'amount' });
    expect(checkPayments(400000, [pay('p', 10.5)])).toEqual({ ok: false, reason: 'amount' });
    expect(checkPayments(400000, [pay('', 100)])).toEqual({ ok: false, reason: 'payer' });
  });
});
