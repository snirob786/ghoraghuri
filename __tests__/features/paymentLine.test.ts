import { paymentLine } from '../../src/features/expenses/paymentLine';
import type { Expense } from '../../src/money/types';

const names = new Map([['p', 'Sagar'], ['a', 'Ayon'], ['z', 'Zeba']]);
const e = (over: Partial<Expense>): Expense => ({
  id: 'e', tourId: 't', title: 'Hotel', category: 'Stay', amount: 400000, payerId: 'p', shares: {}, personalOf: null, date: '2026-01-02', status: 'approved', updatedAt: '', ...over,
});
const pay = (payerId: string, amount: number) => ({ payerId, amount, date: '2026-01-02', kind: 'advance' as const });

describe('paymentLine', () => {
  it('keeps the old wording for an expense paid in full by one person', () => {
    expect(paymentLine(e({}), names)).toBe('Sagar paid');
    expect(paymentLine(e({ payerId: null }), names)).toBe('No payer paid');
  });
  it('shows how much is paid and still due on a part-paid expense', () => {
    expect(paymentLine(e({ payments: [pay('p', 200000)] }), names)).toBe('Sagar paid ৳2,000 of ৳4,000 · ৳2,000 due');
  });
  it('says nothing is paid yet for a booked expense', () => {
    expect(paymentLine(e({ payerId: null, payments: [] }), names)).toBe('Nothing paid yet · ৳4,000 due');
  });
  it('names the first payer and counts the rest when several paid', () => {
    expect(paymentLine(e({ payments: [pay('p', 100000), pay('a', 100000), pay('z', 200000)] }), names)).toBe('Sagar +2 paid in full');
    expect(paymentLine(e({ payments: [pay('p', 100000), pay('a', 100000)] }), names)).toBe('Sagar +1 paid ৳2,000 of ৳4,000 · ৳2,000 due');
  });
});
