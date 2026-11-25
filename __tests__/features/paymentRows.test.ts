import { paymentRowStatus, rowsToPayments, type PaymentRow } from '../../src/features/expenses/paymentRows';

const row = (payerId: string, amountText: string, date = '2026-01-02', key = payerId + amountText): PaymentRow => ({ key, payerId, amountText, date });

describe('rowsToPayments', () => {
  it('calls the first part an advance and later ones balance', () => {
    expect(rowsToPayments([row('p', '2000'), row('me', '7000', '2026-01-05')], 1000000)).toEqual([
      { payerId: 'p', amount: 200000, date: '2026-01-02', kind: 'advance' },
      { payerId: 'me', amount: 700000, date: '2026-01-05', kind: 'balance' },
    ]);
  });
  it('calls a single payment of the whole cost full', () => {
    expect(rowsToPayments([row('p', '4000')], 400000)).toEqual([{ payerId: 'p', amount: 400000, date: '2026-01-02', kind: 'full' }]);
  });
  it('returns null when a row cannot be read', () => {
    expect(rowsToPayments([row('p', 'abc')], 400000)).toBeNull();
    expect(rowsToPayments([row('p', '0')], 400000)).toBeNull();
    expect(rowsToPayments([row('', '100')], 400000)).toBeNull();
  });
  it('no rows means booked, nothing paid yet', () => {
    expect(rowsToPayments([], 400000)).toEqual([]);
  });
});

describe('paymentRowStatus', () => {
  it('shows what is still due', () => {
    expect(paymentRowStatus([row('p', '2000')], 400000)).toEqual({ kind: 'due', due: 200000 });
    expect(paymentRowStatus([], 400000)).toEqual({ kind: 'due', due: 400000 });
  });
  it('shows fully paid, and how much is over', () => {
    expect(paymentRowStatus([row('p', '4000')], 400000)).toEqual({ kind: 'paid' });
    expect(paymentRowStatus([row('p', '3000'), row('me', '1500')], 400000)).toEqual({ kind: 'over', over: 50000 });
  });
  it('waits while an amount is unreadable or the cost is not entered', () => {
    expect(paymentRowStatus([row('p', '20x')], 400000)).toEqual({ kind: 'unreadable' });
    expect(paymentRowStatus([row('p', '2000')], null)).toEqual({ kind: 'unreadable' });
  });
});
