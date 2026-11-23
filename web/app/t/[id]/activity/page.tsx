'use client';
import { describeActivity } from '@core/features/activity/describe';
import { formatDateTime } from '@core/ui/formatDate';
import { useTrip } from '@/lib/trip';

export default function Activity() {
  const { data } = useTrip();
  // The phone's sentences name the owner as the one making each change; here the person is whoever made it.
  const lines = [...data.activity].reverse().map((a) => {
    const actor = data.members.find((m) => a.actorUserId && m.userId === a.actorUserId);
    const members = actor ? data.members.map((m) => ({ ...m, isOwner: m.id === actor.id })) : data.members;
    return { id: a.id, text: describeActivity(a, members), at: a.at };
  });
  if (lines.length === 0) return <p className="center sub">No changes yet.</p>;
  return (
    <ul className="list">
      {lines.map((l) => <li className="row" key={l.id}><div>{l.text}<small>{formatDateTime(l.at)}</small></div></li>)}
    </ul>
  );
}
