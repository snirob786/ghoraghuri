// The trip rules as the web offers them (design §6). The database enforces the same rules; this only keeps the
// UI from offering what would be refused.
import type { EntryStatus } from '@core/money/types';

type Person = { id: string; userId: string | null; isOwner: boolean; isPotHolder: boolean; removed: boolean };
export type Role = { meId: string | null; isOwner: boolean; runsMoney: boolean };

export function roleOf(members: Person[], userId: string | null): Role {
  const me = userId ? members.find((m) => m.userId === userId && !m.removed) : undefined;
  if (!me) return { meId: null, isOwner: false, runsMoney: false };
  return { meId: me.id, isOwner: me.isOwner, runsMoney: me.isOwner || me.isPotHolder };
}

/** A member's tour entry waits for a treasurer, new or edited; personal expenses and treasurer entries count at once. */
export const statusFor = ({ runsMoney, personal }: { runsMoney: boolean; personal: boolean }): EntryStatus =>
  runsMoney || personal ? 'approved' : 'waiting';

/** The owner and treasurers change anything; a member changes only what they added. */
export const canChange = (role: Role, createdBy: string | null, userId: string | null) =>
  role.meId !== null && (role.runsMoney || (createdBy !== null && createdBy === userId));

/** Delete is a mark, so phones can sync it. A member's write to a tour entry must leave it waiting. */
export function deletePatch({ runsMoney, personal }: { runsMoney: boolean; personal: boolean }, now: string) {
  const patch: { deleted_at: string; updated_at: string; status?: EntryStatus } = { deleted_at: now, updated_at: now };
  if (statusFor({ runsMoney, personal }) === 'waiting') patch.status = 'waiting';
  return patch;
}
