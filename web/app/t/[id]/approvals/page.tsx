'use client';
import { formatTaka } from '@core/money/taka';
import { formatDate } from '@core/ui/formatDate';
import { useState } from 'react';
import { expenseSnapshot, transferSnapshot } from '@/lib/rows';
import { db, now } from '@/lib/supabase';
import { logActivity, message, useTrip } from '@/lib/trip';
import { nameIn } from '@/lib/ui';

/** "Waiting for treasurer": approve counts the entry; reject marks it deleted. Both are logged. */
export default function Approvals() {
  const { tour, summary: s, role, reload } = useTrip();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const name = nameIn(s.members);
  if (!role.runsMoney) return <p className="note">Only a treasurer or the owner approves entries.</p>;

  type Item = { table: 'expenses' | 'transfers'; id: string; label: string; detail: string; amount: number; old: string; approved: string };
  const items: Item[] = [
    ...s.waiting.expenses.map((e) => ({
      table: 'expenses' as const, id: e.id, label: e.title, detail: `${formatDate(e.date)} · paid by ${name(e.payerId)}`, amount: e.amount,
      old: expenseSnapshot(e), approved: expenseSnapshot({ ...e, status: 'approved' }),
    })),
    ...s.waiting.transfers.map((t) => ({
      table: 'transfers' as const, id: t.id, label: t.kind === 'payment' ? `${name(t.fromId)} paid ${name(t.toId)}` : `${name(t.fromId)} put money in`,
      detail: formatDate(t.date), amount: t.amount, old: transferSnapshot(t), approved: transferSnapshot({ ...t, status: 'approved' }),
    })),
  ];

  async function decide(it: Item, approve: boolean) {
    setError('');
    setBusy(true);
    try {
      const at = now();
      const res = await db().from(it.table).update(approve ? { status: 'approved', updated_at: at } : { deleted_at: at, updated_at: at }).eq('id', it.id).select('id');
      if (res.error) throw res.error;
      if (res.data.length === 0) throw new Error('Could not change this entry.');
      await logActivity(tour.id, approve ? 'edit' : 'delete', it.table === 'expenses' ? 'expense' : 'transfer', it.id, it.old, approve ? it.approved : null);
      await reload();
    } catch (err) {
      setError(message(err));
    }
    setBusy(false);
  }

  return (
    <>
      <p className="say">{items.length === 0 ? 'Nothing is waiting' : `${items.length} waiting for you`}</p>
      {error && <p className="note bad" role="alert">{error}</p>}
      <ul className="list">
        {items.map((it) => (
          <li className="row" key={it.id} style={{ flexWrap: 'wrap' }}>
            <div><b>{it.label}</b> <span className="amt">{formatTaka(it.amount)}</span><small>{it.detail}</small></div>
            <div className="actions">
              <button className="btn small teal" disabled={busy} onClick={() => decide(it, true)} aria-label={`Approve ${it.label}`}>Approve</button>
              <button className="btn small danger" disabled={busy} onClick={() => decide(it, false)} aria-label={`Reject ${it.label}`}>Reject</button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
