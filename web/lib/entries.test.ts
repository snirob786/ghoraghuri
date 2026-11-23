import { describe, expect, it } from 'vitest';
import { expenseToSave, paymentToSave } from './entries';
import { roleOf } from './rules';
import { tripData } from './summary';

const tour = { id: 't1', name: 'Rangamati', startDate: '2026-01-01', endDate: null, ownerMemberId: 'mo', updatedAt: 'u' };
const d = tripData({
  members: [
    { id: 'mo', tour_id: 't1', name: 'Nirob', is_owner: true, is_pot_holder: false, removed: false, user_id: 'u-owner' },
    { id: 'mt', tour_id: 't1', name: 'Sagar', is_owner: false, is_pot_holder: true, removed: false, user_id: 'u-treasurer' },
    { id: 'mm', tour_id: 't1', name: 'Ayon', is_owner: false, is_pot_holder: false, removed: false, user_id: 'u-member' },
  ],
  expenses: [
    { id: 'e1', tour_id: 't1', title: 'Bus', category: 'Transport', amount: 900, payer_id: 'mm', shares: { mm: 900 }, date: 'd', status: 'approved', created_by: 'u-member' },
  ],
  transfers: [],
});
const member = roleOf(d.members, 'u-member');
const treasurer = roleOf(d.members, 'u-treasurer');
const input = { tourId: 't1', title: 'Lunch', category: 'Food', amount: 1000, payerId: 'mm', sharedBy: ['mo', 'mt', 'mm'], date: '2026-01-02' };

describe('saving an expense from the web', () => {
  it('a member\'s new tour expense is split the phone\'s way and waits for a treasurer', () => {
    const e = expenseToSave(d, tour, member, input, null, 'now', 'new-id');
    expect(e).toMatchObject({ id: 'new-id', status: 'waiting', personalOf: null, updatedAt: 'now', shares: { mo: 334, mt: 333, mm: 333 } });
  });

  it('a member editing an approved tour expense sends it back to waiting', () => {
    const e = expenseToSave(d, tour, member, { ...input, title: 'Bus ride', amount: 900, sharedBy: ['mm'] }, d.expenses[0], 'now', 'unused');
    expect(e).toMatchObject({ id: 'e1', title: 'Bus ride', status: 'waiting' });
  });

  it('a personal expense counts at once and is not split', () => {
    const e = expenseToSave(d, tour, member, { ...input, personal: true }, null, 'now', 'p1');
    expect(e).toMatchObject({ status: 'approved', personalOf: 'mm', shares: {} });
  });

  it('a treasurer\'s expense is approved', () => {
    expect(expenseToSave(d, tour, treasurer, input, null, 'now', 'x').status).toBe('approved');
  });

  it('keeps the phone\'s checks', () => {
    expect(() => expenseToSave(d, tour, member, { ...input, title: ' ' }, null, 'now', 'x')).toThrow('Title is required.');
    expect(() => expenseToSave(d, tour, member, { ...input, customShares: { mo: 1, mt: 1, mm: 1 } }, null, 'now', 'x'))
      .toThrow('Custom shares must add up to the expense amount.');
  });
});

describe('recording a payment from the web', () => {
  it('waits when a member records it, counts when a treasurer does', () => {
    const p = { fromId: 'mm', toId: 'mt', amount: 500 };
    expect(paymentToSave(d, tour, member, p, '2026-01-03', 'now', 'x1')).toMatchObject({ id: 'x1', kind: 'payment', status: 'waiting', amount: 500, note: '' });
    expect(paymentToSave(d, tour, treasurer, p, '2026-01-03', 'now', 'x1').status).toBe('approved');
  });
});
