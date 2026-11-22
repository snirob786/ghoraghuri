import type { ActivityEntry } from '../../src/db/repo';
import { describeActivity } from '../../src/features/activity/describe';
import type { Member } from '../../src/money/types';

const member = (id: string, name: string, isOwner = false): Member => ({
  id, tourId: 't', name, isPotHolder: false, isOwner, removed: false, personalFund: 0, updatedAt: '',
});
const members = [member('o', 'Nirob', true), member('a', 'Ayon')];

const entry = (e: Omit<Partial<ActivityEntry>, 'oldValue' | 'newValue'> & { oldValue?: unknown; newValue?: unknown }): ActivityEntry => ({
  id: 'x', tourId: 't', action: 'create', entityType: 'transfer', entityId: 'e', at: '2026-01-01T00:00:00.000Z',
  ...e,
  oldValue: e.oldValue == null ? null : JSON.stringify(e.oldValue),
  newValue: e.newValue == null ? null : JSON.stringify(e.newValue),
});

const pay = (amount: number) => ({ fromId: 'a', toId: 'o', amount, kind: 'payment' });
const contrib = (amount: number) => ({ fromId: 'a', toId: 'o', amount, kind: 'contribution' });

describe('describeActivity', () => {
  it('describes transfer edits with and without an amount change', () => {
    expect(describeActivity(entry({ action: 'edit', oldValue: pay(50000), newValue: pay(60000) }), members)).toBe(
      'Nirob changed a payment ৳500 → ৳600 from Ayon to Nirob',
    );
    expect(describeActivity(entry({ action: 'edit', oldValue: contrib(50000), newValue: contrib(50000) }), members)).toBe(
      'Nirob edited a contribution of ৳500 from Ayon to Nirob',
    );
  });

  it('describes transfer deletes', () => {
    expect(describeActivity(entry({ action: 'delete', oldValue: pay(50000) }), members)).toBe(
      'Nirob deleted a payment of ৳500 from Ayon to Nirob',
    );
    expect(describeActivity(entry({ action: 'delete', oldValue: contrib(120000) }), members)).toBe(
      'Nirob deleted a contribution of ৳1,200 from Ayon to Nirob',
    );
  });

  it('says edited for a member change that is not a removal', () => {
    const old = { name: 'Ayon', removed: false, isPotHolder: false };
    expect(describeActivity(entry({ entityType: 'member', action: 'edit', oldValue: old, newValue: { ...old, isPotHolder: true } }), members)).toBe(
      'Nirob edited Ayon',
    );
  });
});
