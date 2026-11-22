import type { ActivityEntry } from '../../db/repo';
import { formatTaka } from '../../money/taka';
import type { Member } from '../../money/types';

/** Plain-language sentence for one activity entry. The owner is the only person who makes changes. */
export function describeActivity(entry: ActivityEntry, members: Member[]): string {
  const owner = members.find((m) => m.isOwner)?.name ?? 'The owner';
  const person = (id: unknown) => members.find((m) => m.id === id)?.name ?? 'a removed person';
  const read = (json: string | null): Record<string, unknown> | null => {
    if (!json) return null;
    try {
      return JSON.parse(json) as Record<string, unknown>;
    } catch {
      return null;
    }
  };
  const oldV = read(entry.oldValue);
  const newV = read(entry.newValue);
  const cur = newV ?? oldV ?? {};
  const taka = (v: Record<string, unknown> | null) => formatTaka(Math.abs(Number(v?.amount ?? 0)));

  switch (entry.entityType) {
    case 'tour':
      return `${owner} started the tour`;

    case 'member': {
      const name = String(cur.name ?? 'someone');
      if (entry.action === 'create') return `${owner} added ${name} to the tour`;
      if (oldV?.removed === false && newV?.removed === true) return `${owner} removed ${name}`;
      return `${owner} edited ${name}`;
    }

    case 'expense': {
      const title = String(cur.title ?? 'an expense');
      if (entry.action === 'create') return `${owner} added ${title} ${taka(newV)}`;
      if (entry.action === 'delete') return `${owner} deleted ${title} ${taka(oldV)}`;
      return oldV && newV && oldV.amount !== newV.amount
        ? `${owner} changed ${title} ${taka(oldV)} → ${taka(newV)}`
        : `${owner} edited ${title}`;
    }

    case 'transfer': {
      const route = `from ${person(cur.fromId)} to ${person(cur.toId)}`;
      const isPayment = cur.kind === 'payment';
      const noun = isPayment ? 'a payment' : 'a contribution';
      if (entry.action === 'create') {
        return isPayment ? `${owner} recorded a payment of ${taka(newV)} ${route}` : `${owner} recorded ${taka(newV)} ${route}`;
      }
      if (entry.action === 'delete') return `${owner} deleted ${noun} of ${taka(oldV)} ${route}`;
      return oldV && newV && oldV.amount !== newV.amount
        ? `${owner} changed ${noun} ${taka(oldV)} → ${taka(newV)} ${route}`
        : `${owner} edited ${noun} of ${taka(newV)} ${route}`;
    }
  }
}
