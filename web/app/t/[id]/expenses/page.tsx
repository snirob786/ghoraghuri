'use client';
import { formatTaka } from '@core/money/taka';
import { formatDate } from '@core/ui/formatDate';
import Link from 'next/link';
import { canChange } from '@/lib/rules';
import { useTrip } from '@/lib/trip';
import { nameIn } from '@/lib/ui';

export default function Expenses() {
  const { tour, summary: s, data, role, userId } = useTrip();
  const name = nameIn(s.members);
  const author = new Map(data.expenses.map((e) => [e.id, e.createdBy]));
  const all = [...s.expenses, ...s.personalExpenses, ...s.waiting.expenses].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  return (
    <>
      {role.meId && <p><Link className="btn wide" href={`/t/${tour.id}/expense/new`}>Add expense</Link></p>}
      {all.length === 0 ? <p className="center sub">No expenses yet.</p> : (
        <ul className="list">
          {all.map((e) => {
            const body = (
              <>
                <div>
                  <b>{e.title}</b>
                  {e.status === 'waiting' && !e.personalOf && <span className="tag wait">Waiting for treasurer</span>}
                  {e.personalOf && <span className="tag">Personal</span>}
                  <small>{formatDate(e.date)} · {e.category} · {e.personalOf ? `${name(e.personalOf)}'s own money` : `paid by ${e.payerId ? name(e.payerId) : 'no one yet'}`}</small>
                </div>
                <span className="amt">{formatTaka(e.amount)}</span>
              </>
            );
            return (
              <li key={e.id}>
                {canChange(role, author.get(e.id) ?? null, userId)
                  ? <Link className="row" href={`/t/${tour.id}/expense/${e.id}`} aria-label={`Edit ${e.title}, ${formatTaka(e.amount)}`}>{body}</Link>
                  : <div className="row">{body}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
