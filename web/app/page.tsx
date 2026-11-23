'use client';
import { formatTaka } from '@core/money/taka';
import { formatDateRange } from '@core/ui/formatDate';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Loading, SignedIn } from '@/lib/session';
import { roleOf } from '@/lib/rules';
import { tripData, tripSummary } from '@/lib/summary';
import { db } from '@/lib/supabase';

type Row = Record<string, unknown>;
type TourLine = { id: string; name: string; dates: string; mine: number | null };

function Tours({ userId }: { userId: string }) {
  const [tours, setTours] = useState<TourLine[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      const t = await db().from('tours').select('id, name, start_date, end_date').is('deleted_at', null).order('start_date', { ascending: false });
      if (t.error) return setError(t.error.message);
      const ids = t.data.map((r) => r.id as string);
      if (ids.length === 0) return setTours([]);
      const [m, e, x] = await Promise.all(['members', 'expenses', 'transfers'].map((table) => db().from(table).select('*').in('tour_id', ids)));
      const err = m.error ?? e.error ?? x.error;
      if (err) return setError(err.message);
      const of = (rows: Row[], id: string) => rows.filter((r) => r.tour_id === id);
      setTours(t.data.map((r) => {
        const rows = { members: of(m.data!, r.id), expenses: of(e.data!, r.id), transfers: of(x.data!, r.id) };
        const { meId } = roleOf(tripData(rows).members, userId);
        return { id: r.id, name: r.name, dates: formatDateRange(r.start_date, r.end_date), mine: meId ? (tripSummary(rows).balances[meId] ?? 0) : null };
      }));
    })();
  }, [userId]);

  if (error) return <p className="note bad" role="alert">Could not load your trips: {error}</p>;
  if (!tours) return <Loading />;
  const total = tours.reduce((s, t) => s + (t.mine ?? 0), 0);
  return (
    <>
      <h1 className="say">
        {tours.length === 0 ? 'No trips yet' : total < 0 ? <>Across trips, you owe <span className="neg">{formatTaka(-total)}</span></>
          : total > 0 ? <>Across trips, you are owed <span className="pos">{formatTaka(total)}</span></> : 'You are even across trips'}
      </h1>
      {tours.length === 0 && <p className="sub">Trips are made in the Ghoraghuri app. Open an invite link from a friend to join theirs.</p>}
      <ul className="list">
        {tours.map((t) => (
          <li key={t.id}>
            <Link className="row" href={`/t/${t.id}`}>
              <div><b>{t.name}</b><small>{t.dates}</small></div>
              {t.mine !== null && t.mine !== 0 && <span className={`amt ${t.mine < 0 ? 'neg' : 'pos'}`}>{t.mine < 0 ? formatTaka(t.mine) : `+${formatTaka(t.mine)}`}</span>}
            </Link>
          </li>
        ))}
      </ul>
      <button className="btn line small" onClick={() => db().auth.signOut()}>Sign out</button>
    </>
  );
}

export default function Home() {
  return <SignedIn>{(user) => <Tours userId={user.id} />}</SignedIn>;
}
