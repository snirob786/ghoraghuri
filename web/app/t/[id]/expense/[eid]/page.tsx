'use client';
import { DEFAULT_CATEGORIES } from '@core/money/categories';
import { checkCustomSplit, equalSplit } from '@core/money/split';
import { formatTaka, parseTaka, plainTaka } from '@core/money/taka';
import type { Paisa } from '@core/money/types';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { expenseToSave } from '@/lib/entries';
import { expenseRow, expenseSnapshot } from '@/lib/rows';
import { canChange, deletePatch, statusFor } from '@/lib/rules';
import { db, newId, now } from '@/lib/supabase';
import { logActivity, message, useTrip } from '@/lib/trip';

const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in the viewer's time zone
const sameShares = (a: Record<string, Paisa>, b: Record<string, Paisa>) =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => b[k] === v);

export default function ExpenseForm() {
  const { eid } = useParams<{ eid: string }>();
  const router = useRouter();
  const { tour, data, role, userId, reload } = useTrip();
  const existing = eid === 'new' ? null : data.expenses.find((e) => e.id === eid) ?? null;
  const onIt = new Set(existing ? [...Object.keys(existing.shares), existing.payerId, existing.personalOf] : []);
  const people = data.members.filter((m) => !m.removed || onIt.has(m.id));
  const active = people.filter((m) => !m.removed).map((m) => m.id);
  const sharedAtStart = existing && !existing.personalOf ? Object.keys(existing.shares) : active;
  const wasCustom = !!existing && !existing.personalOf && !sameShares(existing.shares, equalSplit(existing.amount, sharedAtStart));

  const [title, setTitle] = useState(existing?.title ?? '');
  const [amountText, setAmountText] = useState(existing ? plainTaka(existing.amount) : '');
  const [category, setCategory] = useState(existing?.category ?? DEFAULT_CATEGORIES[0]);
  const [date, setDate] = useState(existing?.date ?? today());
  const [personal, setPersonal] = useState(!!existing?.personalOf);
  const [payerId, setPayerId] = useState(existing?.payerId ?? role.meId ?? '');
  const [sharedBy, setSharedBy] = useState<string[]>(sharedAtStart);
  const [custom, setCustom] = useState(wasCustom);
  const [shareText, setShareText] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(existing?.shares ?? {}).map(([k, v]) => [k, plainTaka(v)])),
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!role.meId) return <p className="note">Only people in this trip can add expenses.</p>;
  if (existing === null && eid !== 'new') return <p className="note">This expense is not here any more.</p>;
  if (existing && !canChange(role, existing.createdBy, userId)) return <p className="note">Only the person who added this, a treasurer or the owner can change it.</p>;

  const amount = parseTaka(amountText);
  // A member's personal expense is always their own money.
  const payer = personal && !role.runsMoney ? role.meId : payerId;
  const categories = [...new Set([...DEFAULT_CATEGORIES, ...data.expenses.map((e) => e.category)])];
  const customShares = custom && !personal ? Object.fromEntries(sharedBy.map((id) => [id, shareText[id]?.trim() ? parseTaka(shareText[id]) ?? -1 : 0])) : undefined;
  const left = customShares && amount ? amount - Object.values(customShares).reduce((s, v) => s + Math.max(v, 0), 0) : 0;
  const waits = statusFor({ runsMoney: role.runsMoney, personal }) === 'waiting';

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    setError('');
    if (!amount) return setError('Enter an amount, like 250 or 99.50.');
    if (customShares && Object.values(customShares).some((v) => v < 0)) return setError('Each share must be an amount, like 250.');
    if (customShares && !checkCustomSplit(amount, customShares).ok) return setError(`The shares must add up to ${formatTaka(amount)}.`);
    setBusy(true);
    try {
      const e = expenseToSave(data, tour, role, { tourId: tour.id, title, category, amount, payerId: payer, sharedBy, customShares, personal, date }, existing, now(), newId());
      const table = db().from('expenses');
      const res = existing ? await table.update(expenseRow(e)).eq('id', e.id).select('id') : await table.insert(expenseRow(e)).select('id');
      if (res.error) throw res.error;
      if (res.data.length === 0) throw new Error('You cannot change this expense.');
      await logActivity(tour.id, existing ? 'edit' : 'create', 'expense', e.id, existing ? expenseSnapshot(existing) : null, expenseSnapshot(e), e.personalOf);
      await reload();
      router.push(`/t/${tour.id}/expenses`);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }

  async function remove() {
    if (!existing || !window.confirm(`Delete ${existing.title}?`)) return;
    setBusy(true);
    try {
      const res = await db().from('expenses').update(deletePatch({ runsMoney: role.runsMoney, personal: !!existing.personalOf }, now())).eq('id', existing.id).select('id');
      if (res.error) throw res.error;
      if (res.data.length === 0) throw new Error('You cannot delete this expense.');
      await logActivity(tour.id, 'delete', 'expense', existing.id, expenseSnapshot(existing), null, existing.personalOf);
      await reload();
      router.push(`/t/${tour.id}/expenses`);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }

  const toggle = (id: string) => setSharedBy((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <form onSubmit={save} style={{ marginTop: 14 }}>
      <h2 style={{ margin: 0 }}>{existing ? 'Edit expense' : 'Add expense'}</h2>
      <label>Amount (৳)<input className="big" inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} placeholder="0" required /></label>
      <label>What was it?<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Lunch at the market" required /></label>
      <label>Category<select value={category} onChange={(e) => setCategory(e.target.value)}>{categories.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label>Date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>

      <fieldset>
        <legend>Whose money?</legend>
        <div className="seg">
          <label><input type="radio" name="kind" checked={!personal} onChange={() => setPersonal(false)} />Tour budget</label>
          <label><input type="radio" name="kind" checked={personal} onChange={() => setPersonal(true)} />{role.runsMoney ? 'Personal' : 'My own money'}</label>
        </div>
        <p className="hint">{personal ? 'Personal expenses are not split and never change who owes whom.' : 'Split between the people below.'}</p>
      </fieldset>

      {!(personal && !role.runsMoney) && (
        <label>{personal ? 'Whose money?' : 'Who paid?'}
          <select value={payerId} onChange={(e) => setPayerId(e.target.value)} required>
            <option value="" disabled>Choose a person</option>
            {people.map((m) => <option key={m.id} value={m.id}>{m.id === role.meId ? `${m.name} (you)` : m.name}</option>)}
          </select>
        </label>
      )}

      {!personal && (
        <fieldset>
          <legend>Shared by</legend>
          {people.map((m) => (
            <div key={m.id} className={custom ? 'share' : undefined}>
              <label className="check"><input type="checkbox" checked={sharedBy.includes(m.id)} onChange={() => toggle(m.id)} />{m.name}</label>
              {custom && sharedBy.includes(m.id) && (
                <input aria-label={`${m.name}'s share in taka`} inputMode="decimal" value={shareText[m.id] ?? ''} onChange={(e) => setShareText({ ...shareText, [m.id]: e.target.value })} />
              )}
            </div>
          ))}
          <label className="check"><input type="checkbox" checked={custom} onChange={(e) => setCustom(e.target.checked)} />Split unevenly</label>
          {custom && amount && <p className="hint" aria-live="polite">{left === 0 ? 'Adds up.' : left > 0 ? `${formatTaka(left)} still to share` : `${formatTaka(-left)} too much`}</p>}
        </fieldset>
      )}

      {waits && <p className="note">This will wait for a treasurer to approve it before it counts.</p>}
      {error && <p className="note bad" role="alert">{error}</p>}
      <button className="btn wide" disabled={busy}>{existing ? 'Save changes' : 'Add expense'}</button>
      {existing && <button type="button" className="btn danger wide" onClick={remove} disabled={busy}>Delete expense</button>}
      <Link className="btn line wide" href={`/t/${tour.id}/expenses`}>Cancel</Link>
    </form>
  );
}
