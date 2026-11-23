import { equalSplit } from '../../src/money/split';
import type { Expense, Member, Transfer } from '../../src/money/types';

const TOUR_ID = 'tour-bandarban';
const UPDATED_AT = '2026-01-01T00:00:00.000Z';

export const ids = {
  nirob: 'm-nirob',
  ayon: 'm-ayon',
  arif: 'm-arif',
  sagar: 'm-sagar',
  dip: 'm-dip',
};

function member(id: string, name: string, extra: Partial<Member> = {}): Member {
  return { id, tourId: TOUR_ID, name, isPotHolder: false, isOwner: false, removed: false, personalFund: 0, updatedAt: UPDATED_AT, ...extra };
}

export const bandarbanMembers: Member[] = [
  member(ids.nirob, 'Nirob', { isOwner: true }),
  member(ids.ayon, 'Ayon'),
  member(ids.arif, 'Arif'),
  member(ids.sagar, 'Sagar Da', { isPotHolder: true }),
  member(ids.dip, 'Dip'),
];

const contributions: [string, number][] = [
  [ids.nirob, 3560],
  [ids.ayon, 3500],
  [ids.arif, 3900],
  [ids.dip, 3000],
];

export const bandarbanTransfers: Transfer[] = contributions.map(([fromId, taka], i) => ({
  id: `t-${i + 1}`,
  tourId: TOUR_ID,
  fromId,
  toId: ids.sagar,
  amount: taka * 100,
  kind: 'contribution',
  status: 'approved',
  date: '2026-01-01',
  note: '',
  updatedAt: UPDATED_AT,
}));

const rows: [string, string, number][] = [
  ['Resort', 'Stay', 7000],
  ['Cng to sangu', 'Transport', 200],
  ['Sangu boat', 'Transport', 1600],
  ['Restaurant auto', 'Transport', 50],
  ['Sangu river snacks', 'Food', 220],
  ['Lunch', 'Food', 2100],
  ['Transport to Nilachol', 'Transport', 400],
  ['Morning breakfast', 'Food', 380],
  ['Meghla to resort', 'Transport', 100],
  ['Food in resort', 'Food', 3000],
  ['Debotakhum form', 'Activities', 50],
  ['guide fee', 'Activities', 1100],
  ['lunch fee', 'Food', 1200],
  ['Bazar to Debotakhum', 'Transport', 800],
  ['Debotakhum transport', 'Transport', 2700],
  ['boat and life jacket', 'Activities', 1000],
  ['Meghla ticket and food', 'Activities', 460],
  ['Nilachol to resort', 'Transport', 220],
  ['Nilachol swing', 'Activities', 200],
  ['Nilachol chips', 'Food', 50],
  ['Meghla to resort', 'Transport', 100],
  ['Debotakhum', 'Other', 150],
];

const everyone = bandarbanMembers.map((m) => m.id);

export const bandarbanExpenses: Expense[] = rows.map(([title, category, taka], i) => ({
  id: `e-${i + 1}`,
  tourId: TOUR_ID,
  title,
  category,
  amount: taka * 100,
  payerId: ids.sagar,
  shares: equalSplit(taka * 100, everyone),
  status: 'approved',
  personalOf: null,
  date: '2026-01-02',
  updatedAt: UPDATED_AT,
}));
