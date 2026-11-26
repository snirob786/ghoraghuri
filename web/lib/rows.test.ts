import { describe, expect, it } from 'vitest';
import { expenseRow, expenseSnapshot, live, toActivity, toExpense, toMember, toTour, toTransfer } from './rows';

describe('rows from the database', () => {
  it('maps a tour', () => {
    expect(toTour({ id: 't1', name: 'Rangamati', start_date: '2026-01-01', end_date: null, owner_member_id: 'mo', updated_at: 'u', deleted_at: null }))
      .toEqual({ id: 't1', name: 'Rangamati', startDate: '2026-01-01', endDate: null, ownerMemberId: 'mo', updatedAt: 'u' });
  });

  it('maps a member, taking personal money from its own table (0 when not visible)', () => {
    const row = { id: 'ma', tour_id: 't1', name: 'Ayon', is_pot_holder: true, is_owner: false, removed: false, user_id: 'uid', updated_at: 'u', deleted_at: null };
    expect(toMember(row, { ma: 50000 })).toEqual({
      id: 'ma', tourId: 't1', name: 'Ayon', isPotHolder: true, isOwner: false, removed: false, personalFund: 50000, updatedAt: 'u', userId: 'uid',
    });
    expect(toMember(row, {}).personalFund).toBe(0);
  });

  it('maps an expense, with amounts as integer paisa even when sent as text', () => {
    const e = toExpense({
      id: 'e1', tour_id: 't1', title: 'Bus', category: 'Transport', amount: '9000', payer_id: 'mo', shares: { mo: 4500, ma: '4500' },
      personal_of: null, date: '2026-01-02', status: 'waiting', created_by: 'uid', updated_at: 'u', deleted_at: null,
    });
    expect(e).toEqual({
      id: 'e1', tourId: 't1', title: 'Bus', category: 'Transport', amount: 9000, payerId: 'mo', shares: { mo: 4500, ma: 4500 },
      personalOf: null, date: '2026-01-02', status: 'waiting', updatedAt: 'u', createdBy: 'uid',
    });
  });

  it('maps a transfer', () => {
    expect(toTransfer({
      id: 'x1', tour_id: 't1', from_id: 'ma', to_id: 'mo', amount: 1000, kind: 'payment', date: 'd', note: '', status: 'approved', created_by: null, updated_at: 'u', deleted_at: null,
    })).toEqual({ id: 'x1', tourId: 't1', fromId: 'ma', toId: 'mo', amount: 1000, kind: 'payment', date: 'd', note: '', status: 'approved', updatedAt: 'u', createdBy: null });
  });

  it('maps an activity entry', () => {
    expect(toActivity({ id: 'a1', tour_id: 't1', action: 'create', entity_type: 'expense', entity_id: 'e1', old_value: null, new_value: '{}', at: 'u', actor_user_id: 'uid' }))
      .toEqual({ id: 'a1', tourId: 't1', action: 'create', entityType: 'expense', entityId: 'e1', oldValue: null, newValue: '{}', at: 'u', actorUserId: 'uid' });
  });

  it('drops deleted rows', () => {
    expect(live([{ id: 'a', deleted_at: null }, { id: 'b', deleted_at: '2026' }, { id: 'c' }]).map((r) => r.id)).toEqual(['a', 'c']);
  });
});

describe('rows to the database', () => {
  const e = {
    id: 'e1', tourId: 't1', title: 'Bus', category: 'Transport', amount: 9000, payerId: 'mo', shares: { mo: 9000 },
    personalOf: null, date: '2026-01-02', status: 'waiting' as const, updatedAt: 'u', createdBy: 'uid',
  };

  it('writes snake_case and never the author (the server stamps it)', () => {
    expect(expenseRow(e)).toEqual({
      id: 'e1', tour_id: 't1', title: 'Bus', category: 'Transport', amount: 9000, payer_id: 'mo', shares: { mo: 9000 },
      personal_of: null, date: '2026-01-02', status: 'waiting', updated_at: 'u',
    });
  });

  it('logs an expense in the phone\'s own shape', () => {
    expect(JSON.parse(expenseSnapshot(e))).toEqual({
      id: 'e1', tourId: 't1', title: 'Bus', category: 'Transport', amount: 9000, payerId: 'mo', shares: { mo: 9000 },
      personalOf: null, date: '2026-01-02', status: 'waiting', updatedAt: 'u',
    });
  });
});

describe('expenses paid in parts (advance payments)', () => {
  const payments = [
    { payerId: 'ma', amount: 4000, date: '2026-01-01', kind: 'advance' as const },
    { payerId: 'mo', amount: 5000, date: '2026-01-03', kind: 'balance' as const },
  ];
  const row = {
    id: 'e1', tour_id: 't1', title: 'Boat', category: 'Transport', amount: 9000, payer_id: 'mo', shares: { mo: 4500, ma: 4500 },
    personal_of: null, date: '2026-01-02', status: 'approved', created_by: null, updated_at: 'u', deleted_at: null,
  };

  it('reads who paid what, with amounts as integer paisa', () => {
    const e = toExpense({ ...row, payments: [{ ...payments[0], amount: '4000' }, payments[1]] });
    expect(e.payments).toEqual(payments);
  });

  it('an older expense with no payments counts as paid in full by its payer', () => {
    expect(toExpense({ ...row, payments: null })).not.toHaveProperty('payments');
  });

  it('writes and logs the payments when there are some, and leaves the column alone when there are none', () => {
    const e = toExpense({ ...row, payments });
    expect(expenseRow(e).payments).toEqual(payments);
    expect(JSON.parse(expenseSnapshot(e)).payments).toEqual(payments);
    expect(expenseRow(toExpense(row))).not.toHaveProperty('payments');
  });
});
