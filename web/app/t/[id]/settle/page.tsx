'use client';
import { plainTaka, formatTaka } from '@core/money/taka';
import type { Payment } from '@core/money/settle';
import { paymentLine } from '@core/summary/format';
import { useState } from 'react';
import { paymentToSave } from '@/lib/entries';
import { transferRow, transferSnapshot } from '@/lib/rows';
import { db, newId, now } from '@/lib/supabase';
import { logActivity, message, useTrip } from '@/lib/trip';
import { nameIn } from '@/lib/ui';

export default function Settle() {
  const { tour, data, summary: s, role, reload } = useTrip();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  // paymentLine says "You" for the owner on the phone; here "you" is whoever is signed in.
  const asMe = s.members.map((m) => ({ ...m, isOwner: m.id === role.meId }));
  const name = nameIn(s.members);
  const waiting = s.waiting.transfers.filter((t) => t.kind === 'payment');

  async function record(p: Payment) {
    setError('');
    setBusy(`${p.fromId}-${p.toId}`);
    try {
      const t = paymentToSave(data, tour, role, p, new Date().toLocaleDateString('en-CA'), now(), newId());
      const res = await db().from('transfers').insert(transferRow(t));
      if (res.error) throw res.error;
      await logActivity(tour.id, 'create', 'transfer', t.id, null, transferSnapshot(t));
      await reload();
    } catch (err) {
      setError(message(err));
    }
    setBusy('');
  }

  return (
    <>
      {s.payments.length === 0 ? (
        <p className="say">{s.settled ? 'All settled' : 'Nothing to settle'}</p>
      ) : (
        <>
          <p className="say">{s.payments.length} {s.payments.length === 1 ? 'payment settles' : 'payments settle'} the trip</p>
          <ul className="list">
            {s.payments.map((p) => (
              <li className="row" key={`${p.fromId}-${p.toId}`}>
                <div>
                  <b>{paymentLine(p, asMe)}</b>
                  {p.fromId === role.meId && <small>bKash amount: <b>{plainTaka(p.amount)}</b></small>}
                </div>
                {role.meId && (
                  <button className="btn small" onClick={() => record(p)} disabled={!!busy} aria-label={`Record that ${name(p.fromId)} paid ${name(p.toId)} ${formatTaka(p.amount)}`}>
                    Record paid
                  </button>
                )}
              </li>
            ))}
          </ul>
          {role.meId && !role.runsMoney && <p className="hint">A payment you record waits for a treasurer before it counts.</p>}
        </>
      )}
      {error && <p className="note bad" role="alert">{error}</p>}
      {waiting.length > 0 && (
        <>
          <h2>Waiting for treasurer</h2>
          <ul className="list">
            {waiting.map((t) => (
              <li className="row" key={t.id}><div>{name(t.fromId)} paid {name(t.toId)}</div><span className="amt">{formatTaka(t.amount)}</span></li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
