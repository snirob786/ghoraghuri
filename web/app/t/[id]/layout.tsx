'use client';
import { formatDateRange } from '@core/ui/formatDate';
import Link from 'next/link';
import { useParams, usePathname } from 'next/navigation';
import { Loading, SignedIn } from '@/lib/session';
import { TripProvider, useLoadTrip } from '@/lib/trip';

function Trip({ id, userId, children }: { id: string; userId: string; children: React.ReactNode }) {
  const { trip, error } = useLoadTrip(id, userId);
  const path = usePathname();
  if (error) return <p className="note bad" role="alert">{error} <Link href="/">Back to trips</Link></p>;
  if (!trip) return <Loading />;
  const base = `/t/${id}`;
  const tabs = [['', 'Overview'], ['/expenses', 'Expenses'], ['/people', 'People'], ['/settle', 'Settle'], ['/activity', 'Activity']];
  if (trip.role.runsMoney) tabs.push(['/approvals', `Waiting (${trip.summary.waiting.expenses.length + trip.summary.waiting.transfers.length})`]);
  const active = trip.summary.members.filter((m) => !m.removed).length;
  return (
    <TripProvider trip={trip}>
      <p className="sub" style={{ marginTop: 4 }}><Link href="/">← Trips</Link></p>
      <h1>{trip.tour.name}</h1>
      <p className="sub">{formatDateRange(trip.tour.startDate, trip.tour.endDate)} · {active} {active === 1 ? 'person' : 'people'}</p>
      <nav className="tabs" aria-label="Trip">
        {tabs.map(([href, label]) => (
          <Link key={href} href={base + href} aria-current={path === base + href ? 'page' : undefined}>{label}</Link>
        ))}
      </nav>
      {children}
    </TripProvider>
  );
}

export default function TripLayout({ children }: { children: React.ReactNode }) {
  const { id } = useParams<{ id: string }>();
  return <SignedIn>{(user) => <Trip id={id} userId={user.id}>{children}</Trip>}</SignedIn>;
}
