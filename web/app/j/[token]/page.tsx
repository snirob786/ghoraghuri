'use client';
import { formatTaka } from '@core/money/taka';
import { formatDate, formatDateRange } from '@core/ui/formatDate';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { oweView, type InviteView } from '@/lib/owe';
import { Loading, NotSetUp, useUser } from '@/lib/session';
import { configured, db } from '@/lib/supabase';
import { message } from '@/lib/trip';

const NONE = 'none';

function Owe({ invite }: { invite: Extract<InviteView, { kind: 'personal' }> }) {
  const v = oweView(invite);
  const [copied, setCopied] = useState('');
  const copy = async (text: string) => {
    await navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopied(text);
  };
  return (
    <>
      <p className="say">
        {v.balance < 0 ? <>{v.name}, you owe <span className="neg">{formatTaka(-v.balance)}</span></>
          : v.balance > 0 ? <>{v.name}, you get back <span className="pos">{formatTaka(v.balance)}</span></>
          : <>{v.name}, you are even</>}
      </p>

      {v.pay.length > 0 && (
        <ul className="list">
          {v.pay.map((p) => (
            <li className="row" key={p.to}>
              <div><b>Pay {p.to} {formatTaka(p.amount)}</b><small>bKash amount: <b>{p.bkash}</b></small></div>
              <button className="btn small" onClick={() => copy(p.bkash)} aria-label={`Copy the bKash amount ${p.bkash}`}>{copied === p.bkash ? 'Copied' : 'Copy amount'}</button>
            </li>
          ))}
        </ul>
      )}
      {v.get.length > 0 && (
        <ul className="list">
          {v.get.map((g) => <li className="row" key={g.from}><div>{g.from} pays you</div><span className="amt pos">{formatTaka(g.amount)}</span></li>)}
        </ul>
      )}

      <h2>How it adds up</h2>
      <ul className="list">
        <li className="row"><div>You paid for the group</div><span className="amt">{formatTaka(v.breakdown.paid)}</span></li>
        {v.breakdown.given > 0 && <li className="row"><div>Money you put in or paid back</div><span className="amt">{formatTaka(v.breakdown.given)}</span></li>}
        {v.breakdown.received > 0 && <li className="row"><div>Money paid to you</div><span className="amt">−{formatTaka(v.breakdown.received)}</span></li>}
        <li className="row"><div>Your share of the expenses</div><span className="amt">−{formatTaka(v.breakdown.share)}</span></li>
        <li className="row"><div><b>Your balance</b></div><b className={`amt ${v.balance < 0 ? 'neg' : v.balance > 0 ? 'pos' : ''}`}>{formatTaka(v.balance)}</b></li>
      </ul>
      {v.lines.length > 0 && (
        <ul className="list">
          {v.lines.map((l) => (
            <li className="row" key={l.id}>
              <div>{l.title}<small>{formatDate(l.date)}{l.paid > 0 && ` · you paid ${formatTaka(l.paid)}`}</small></div>
              <span className="amt">{formatTaka(l.share)}</span>
            </li>
          ))}
        </ul>
      )}

      <h2>The trip</h2>
      <p>{v.totals.people} people · total spent <b>{formatTaka(v.totals.spent)}</b>{v.totals.budget > 0 && <> · budget {formatTaka(v.totals.budget)}</>}</p>
      <ul className="legend">{v.totals.categories.map((c) => <li key={c.category}>{c.category} {formatTaka(c.total)}</li>)}</ul>
    </>
  );
}

export default function InvitePage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const user = useUser();
  const [invite, setInvite] = useState<InviteView | null | undefined>();
  const [pick, setPick] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!configured) return;
    setPick(new URLSearchParams(window.location.search).get('pick') ?? '');
    db().rpc('invite_view', { p_token: token }).then(({ data, error: err }) => (err ? setError(err.message) : setInvite((data as InviteView) ?? null)));
  }, [token]);

  if (!configured) return <NotSetUp />;
  if (error) return <p className="note bad" role="alert">{error}</p>;
  if (invite === undefined) return <Loading />;
  if (invite === null) return <div className="center"><h1>This link no longer works</h1><p className="sub">Ask the trip owner for a new one.</p></div>;

  async function join() {
    if (!user) {
      const back = `/j/${token}${pick ? `?pick=${encodeURIComponent(pick)}` : ''}`;
      return router.push(`/sign-in?next=${encodeURIComponent(back)}`);
    }
    setBusy(true);
    setError('');
    const member = invite?.kind === 'general' && pick && pick !== NONE ? pick : null;
    const { data, error: err } = await db().rpc('join_tour', { p_token: token, p_member: member });
    setBusy(false);
    if (err) return setError(message(err));
    if (data === 'claimed') return setResult('Done. The trip owner will check it is you, then the trip shows up in your list.');
    router.push('/');
  }

  const canJoin = invite.kind === 'personal' ? !invite.linked : pick !== '';
  return (
    <>
      <h1>{invite.tour.name}</h1>
      <p className="sub">{formatDateRange(invite.tour.start_date, invite.tour.end_date)}</p>
      {invite.kind === 'personal' ? <Owe invite={invite} /> : (
        <fieldset style={{ marginTop: 14 }}>
          <legend>Which one is you?</legend>
          {invite.unlinked.map((m) => (
            <label className="check" key={m.id}><input type="radio" name="pick" value={m.id} checked={pick === m.id} onChange={() => setPick(m.id)} />{m.name}</label>
          ))}
          <label className="check"><input type="radio" name="pick" value={NONE} checked={pick === NONE} onChange={() => setPick(NONE)} />I&apos;m not on the list</label>
        </fieldset>
      )}

      <div className="stack" style={{ marginTop: 18 }}>
        {result ? <p className="note ok" role="status">{result}</p> : invite.kind === 'personal' && invite.linked ? (
          <p className="note ok">This name already has an account. <Link href="/">Sign in to see the trip</Link>.</p>
        ) : (
          <>
            <button className="btn wide" onClick={join} disabled={busy || !canJoin}>Join this trip</button>
            <p className="hint">Joining lets you log your own expenses. {invite.kind === 'personal' || pick !== NONE ? 'The owner checks it is you first.' : ''}</p>
          </>
        )}
        {error && <p className="note bad" role="alert">{error}</p>}
        <Link href="/how-it-works">How Ghoraghuri works</Link>
      </div>
    </>
  );
}
