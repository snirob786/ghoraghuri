import type { ActivityEntry } from '../../db/repo';
import { formatTaka } from '../../money/taka';
import type { Member } from '../../money/types';
import { formatDateRange } from '../../ui/formatDate';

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
    case 'tour': {
      if (entry.action !== 'edit' || !oldV || !newV) return `${owner} started the tour`;
      const renamed = oldV.name !== newV.name;
      // Only an undo sets a start and an end at once.
      if (!oldV.startedAt && newV.startedAt && newV.stoppedAt) return `${owner} restored the finished journey`;
      if (!oldV.startedAt && newV.startedAt) return `${owner} started the journey`;
      if (oldV.startedAt && !newV.startedAt) return `${owner} marked the tour as not started`;
      if (!oldV.stoppedAt && newV.stoppedAt) return `${owner} ended the journey`;
      if (oldV.stoppedAt && !newV.stoppedAt) return `${owner} resumed the tour`;
      const moved = oldV.startDate !== newV.startDate || oldV.endDate !== newV.endDate;
      const dates = formatDateRange(String(newV.startDate), newV.endDate ? String(newV.endDate) : null);
      const rename = `${owner} renamed the tour from ${String(oldV.name)} to ${String(newV.name)}`;
      if (renamed && moved) return `${rename} and changed the dates to ${dates}`;
      if (renamed) return rename;
      if (!moved && (oldV.startTime ?? null) !== (newV.startTime ?? null)) return `${owner} changed the start time`;
      return `${owner} changed the tour dates to ${dates}`;
    }

    case 'member': {
      const name = String(cur.name ?? 'someone');
      if (entry.action === 'create') return `${owner} added ${name} to the tour`;
      if (oldV?.removed === false && newV?.removed === true) return `${owner} removed ${name}`;
      if (oldV && newV && oldV.name !== newV.name) return `${owner} renamed ${String(oldV.name)} to ${String(newV.name)}`;
      if (oldV && newV && oldV.personalFund !== newV.personalFund) {
        return `${owner} set ${name}'s personal money to ${formatTaka(Number(newV.personalFund ?? 0))}`;
      }
      if (oldV && newV && oldV.isPotHolder !== newV.isPotHolder) {
        return newV.isPotHolder ? `${owner} made ${name} a treasurer` : `${owner} removed ${name} as treasurer`;
      }
      return `${owner} edited ${name}`;
    }

    case 'expense': {
      const title = String(cur.title ?? 'an expense');
      const tag = cur.personalOf ? ' (personal)' : '';
      if (entry.action === 'create') return `${owner} added ${title} ${taka(newV)}${tag}`;
      if (entry.action === 'delete') return `${owner} deleted ${title} ${taka(oldV)}${tag}`;
      if (oldV && newV && oldV.amount !== newV.amount) return `${owner} changed ${title} ${taka(oldV)} → ${taka(newV)}`;
      type Pay = { amount?: unknown; kind?: unknown; from?: unknown };
      const pays = (v: Record<string, unknown> | null): Pay[] => (Array.isArray(v?.payments) ? (v!.payments as Pay[]) : []);
      const before = pays(oldV);
      const after = pays(newV);
      // A refund added, or a payment switched between the treasure and an advance, says so in words.
      const refunds = (list: Pay[]) => list.filter((p) => p.kind === 'refund').reduce((s, p) => s + Math.abs(Number(p.amount ?? 0)), 0);
      if (refunds(after) > refunds(before)) return `${owner} added a refund of ${formatTaka(refunds(after) - refunds(before))} to ${title}`;
      const sources = (list: Pay[]) => list.map((p) => (p.from === 'tour' || p.from === 'own' ? p.from : '')).join(',');
      if (sources(before) !== sources(after)) {
        const now = after.map((p) => p.from).filter((f) => f === 'tour' || f === 'own');
        if (now.length > 0 && now.every((f) => f === 'tour')) return `${owner} marked ${title} as paid from the treasure`;
        if (now.length > 0 && now.every((f) => f === 'own')) return `${owner} marked ${title} as paid as an advance`;
        return `${owner} changed where ${title} was paid from`;
      }
      return `${owner} edited ${title}`;
    }

    case 'transfer': {
      const route = `from ${person(cur.fromId)} to ${person(cur.toId)}`;
      const isPayment = cur.kind === 'payment';
      const noun = isPayment ? 'a payment' : 'a contribution';
      if (entry.action === 'create' && !isPayment && cur.fromId === cur.toId) {
        return `${owner} added ${taka(newV)} of ${person(cur.fromId)}'s own money to the treasure`;
      }
      if (entry.action === 'delete' && !isPayment && cur.fromId === cur.toId) {
        return `${owner} removed ${taka(oldV)} of ${person(cur.fromId)}'s own money from the treasure`;
      }
      if (entry.action === 'create') {
        return isPayment ? `${owner} recorded a payment of ${taka(newV)} ${route}` : `${owner} added ${taka(newV)} to the treasure ${route}`;
      }
      if (entry.action === 'delete') return `${owner} deleted ${noun} of ${taka(oldV)} ${route}`;
      return oldV && newV && oldV.amount !== newV.amount
        ? `${owner} changed ${noun} ${taka(oldV)} → ${taka(newV)} ${route}`
        : `${owner} edited ${noun} of ${taka(newV)} ${route}`;
    }
  }
}
