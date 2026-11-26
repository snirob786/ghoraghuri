import { describe, expect, it } from 'vitest';
import { oweView } from './owe';
import { tripSummary } from './summary';

// What invite_view returns for Ayon's personal link.
const invite = {
  kind: 'personal' as const,
  tour: { name: 'Rangamati', start_date: '2026-01-01', end_date: null },
  member_id: 'ma',
  linked: false,
  members: [
    { id: 'ma', name: 'Ayon', is_owner: false, is_pot_holder: false, removed: false },
    { id: 'mb', name: 'Dip', is_owner: false, is_pot_holder: false, removed: false },
    { id: 'mo', name: 'Nirob', is_owner: true, is_pot_holder: true, removed: false },
  ],
  expenses: [
    { id: 'e1', title: 'Bus', category: 'Transport', amount: 9000, payer_id: 'mo', shares: { mo: 3000, ma: 3000, mb: 3000 }, date: '2026-01-02' },
    { id: 'e2', title: null, category: 'Food', amount: 1000, payer_id: 'mb', shares: { mb: 500, mo: 500 }, date: '2026-01-02' },
  ],
  transfers: [{ id: 'x1', from_id: 'ma', to_id: 'mo', amount: 1000, kind: 'payment' as const, date: '2026-01-04' }],
};

describe('See what you owe', () => {
  const view = oweView(invite);

  it('shows the person\'s balance, the same number the trip summary gives them', () => {
    expect(view.name).toBe('Ayon');
    expect(view.balance).toBe(-2000);
    expect(view.balance).toBe(tripSummary(invite).balances.ma);
  });

  it('shows how it adds up', () => {
    expect(view.breakdown).toEqual({ paid: 0, given: 1000, received: 0, share: 3000 });
    expect(view.lines).toEqual([{ id: 'e1', title: 'Bus', date: '2026-01-02', paid: 0, share: 3000 }]);
  });

  it('says what to pay and to whom, with the plain amount for bKash', () => {
    expect(view.pay).toEqual([{ to: 'Nirob', amount: 2000, bkash: '20' }]);
    expect(view.get).toEqual([]);
  });

  it('shows the trip totals', () => {
    expect(view.totals).toEqual({ people: 3, spent: 10000, budget: 0, categories: [{ category: 'Transport', total: 9000 }, { category: 'Food', total: 1000 }] });
  });

  it('never carries anyone else\'s balance', () => {
    expect(JSON.stringify(view)).not.toContain('-2500');
    expect(JSON.stringify(view)).not.toContain('4500');
    expect(Object.keys(view)).not.toContain('balances');
  });

  it('lists who pays the person when they are owed', () => {
    const nirob = oweView({ ...invite, member_id: 'mo' });
    expect(nirob.balance).toBe(4500);
    expect(nirob.pay).toEqual([]);
    expect(nirob.get).toEqual([{ from: 'Dip', amount: 2500 }, { from: 'Ayon', amount: 2000 }]);
  });
});

describe('the trip summary on the web', () => {
  it('follows the phone: waiting entries and personal expenses stay out of tour figures', () => {
    const s = tripSummary({
      ...invite,
      expenses: [
        ...invite.expenses.map((e) => ({ ...e, status: 'approved' })),
        { id: 'ew', title: 'Boat', category: 'Transport', amount: 4000, payer_id: 'ma', shares: { ma: 4000 }, date: 'd', status: 'waiting' },
        { id: 'ep', title: 'Chips', category: 'Food', amount: 300, payer_id: 'ma', shares: {}, personal_of: 'ma', date: 'd', status: 'approved' },
      ],
    });
    expect(s.budget.spent).toBe(10000);
    expect(s.balances.ma).toBe(-2000);
    expect(s.waiting.expenses.map((e) => e.id)).toEqual(['ew']);
    expect(s.personalExpenses.map((e) => e.id)).toEqual(['ep']);
  });
});

describe('See what you owe, when an expense was paid in parts', () => {
  // Ayon paid a ৳40 advance on the ৳90 boat; Nirob paid the ৳50 balance.
  const parts = {
    ...invite,
    expenses: [{
      id: 'e3', title: 'Boat', category: 'Transport', amount: 9000, payer_id: 'mo', shares: { mo: 4500, ma: 4500 }, date: '2026-01-02',
      payments: [{ payerId: 'ma', amount: 4000, date: '2026-01-01', kind: 'advance' }, { payerId: 'mo', amount: 5000, date: '2026-01-03', kind: 'balance' }],
    }],
    transfers: [],
  };
  const view = oweView(parts);

  it('counts the advance Ayon paid', () => {
    expect(view.balance).toBe(4000 - 4500);
    expect(view.balance).toBe(tripSummary(parts).balances.ma);
    expect(view.lines).toEqual([{ id: 'e3', title: 'Boat', date: '2026-01-02', paid: 4000, share: 4500 }]);
  });
});
