'use client';
import { useCallback, useEffect, useState } from 'react';
import { memberSnapshot, type WebMember } from '@/lib/rows';
import { db, isDuplicate, newId, now } from '@/lib/supabase';
import { phoneService } from '@/lib/summary';
import { logActivity, message, useTrip } from '@/lib/trip';

type Claim = { id: string; member_id: string; username: string | null; display_name: string | null };
type Profile = { id: string; username: string | null; display_name: string | null };
type Invite = { token: string; member_id: string | null };

const ALREADY = 'They are already in this trip. Use Merge into one instead.';
/** 128 random bits as 22 URL-safe characters (the database refuses shorter tokens). */
const newToken = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function Owner() {
  const { tour, data, reload } = useTrip();
  const [claims, setClaims] = useState<Claim[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [newName, setNewName] = useState('');
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Profile[] | null>(null);
  const [linkTo, setLinkTo] = useState('');
  const [keep, setKeep] = useState('');
  const [drop, setDrop] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  const people = data.members.filter((m) => !m.removed);
  const unlinked = people.filter((m) => !m.userId);
  const name = (id: string) => people.find((m) => m.id === id)?.name ?? 'someone';

  const loadExtras = useCallback(async () => {
    const [c, i] = await Promise.all([
      db().rpc('pending_claims', { p_tour: tour.id }),
      db().from('invites').select('token, member_id').eq('tour_id', tour.id).is('revoked_at', null),
    ]);
    setClaims((c.data as Claim[]) ?? []);
    setInvites((i.data as Invite[]) ?? []);
  }, [tour.id]);
  useEffect(() => { loadExtras(); }, [loadExtras]);

  async function run(work: () => Promise<string>) {
    setError('');
    setDone('');
    setBusy(true);
    try {
      setDone(await work());
      await Promise.all([reload(), loadExtras()]);
    } catch (err) {
      setError(isDuplicate(err as { code?: string }) ? ALREADY : message(err));
    }
    setBusy(false);
  }

  const add = (who: string, userId: string | null) => run(async () => {
    const built = phoneService(data, tour).addMember(tour.id, who, false);
    const m = { ...built, id: newId(), personalFund: 0, updatedAt: now() };
    const { error: err } = await db().from('members').insert({
      id: m.id, tour_id: tour.id, name: m.name, is_pot_holder: false, is_owner: false, removed: false, user_id: userId, updated_at: m.updatedAt,
    });
    if (err) throw err;
    await logActivity(tour.id, 'create', 'member', m.id, null, memberSnapshot(m));
    setNewName('');
    return `${m.name} was added.`;
  });

  const link = (m: WebMember, p: Profile) => run(async () => {
    const at = now();
    const { error: err } = await db().from('members').update({ user_id: p.id, updated_at: at }).eq('id', m.id);
    if (err) throw err;
    await logActivity(tour.id, 'edit', 'member', m.id, memberSnapshot(m), memberSnapshot({ ...m, updatedAt: at }));
    return `${m.name} is now @${p.username}.`;
  });

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (q.trim().length < 2) return setError('Type at least 2 letters.');
    setError('');
    const { data: rows, error: err } = await db().rpc('search_profiles', { q });
    if (err) return setError(err.message);
    setFound(rows as Profile[]);
  }

  async function invite(memberId: string | null) {
    const existing = invites.find((i) => i.member_id === memberId);
    const token = existing?.token ?? newToken();
    if (!existing) {
      const { error: err } = await db().from('invites').insert({ token, tour_id: tour.id, member_id: memberId });
      if (err) return setError(err.message);
      await loadExtras();
    }
    const url = `${window.location.origin}/j/${token}`;
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    setDone(`Link copied: ${url}`);
  }

  return (
    <>
      {claims.length > 0 && (
        <>
          <h2>Asking to join</h2>
          <ul className="list">
            {claims.map((c) => (
              <li className="row" key={c.id} style={{ flexWrap: 'wrap' }}>
                <div><b>@{c.username ?? 'someone'}</b> {c.display_name && `(${c.display_name})`} says they are <b>{name(c.member_id)}</b></div>
                <div className="actions">
                  <button className="btn small teal" disabled={busy} onClick={() => run(async () => { const r = await db().rpc('approve_claim', { p_claim: c.id, p_approve: true }); if (r.error) throw r.error; return `${name(c.member_id)} is now linked.`; })}>Approve</button>
                  <button className="btn small danger" disabled={busy} onClick={() => run(async () => { const r = await db().rpc('approve_claim', { p_claim: c.id, p_approve: false }); if (r.error) throw r.error; return 'Request turned down.'; })}>Reject</button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2>Invite</h2>
      <div className="stack">
        <button className="btn line" onClick={() => invite(null)}>Copy the trip link</button>
        <p className="hint">Anyone with it can ask to join. Linking a name always needs your approval.</p>
        {unlinked.map((m) => (
          <button key={m.id} className="btn line small" onClick={() => invite(m.id)}>Copy {m.name}&apos;s own link</button>
        ))}
      </div>

      <h2>Add people</h2>
      <form onSubmit={(e) => { e.preventDefault(); add(newName, null); }}>
        <label>Add by name<input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Ayon" /></label>
        <button className="btn" disabled={busy || !newName.trim()}>Add</button>
      </form>
      <form onSubmit={search} style={{ marginTop: 14 }}>
        <label>Find someone with an account<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Username, name, email or phone" /></label>
        <button className="btn line">Search</button>
      </form>
      {found && (found.length === 0 ? <p className="sub">Nobody found.</p> : (
        <ul className="list">
          {found.map((p) => (
            <li className="row" key={p.id} style={{ flexWrap: 'wrap' }}>
              <div><b>{p.display_name ?? p.username}</b><small>@{p.username ?? '—'}</small></div>
              <div className="actions">
                <button className="btn small" disabled={busy} onClick={() => add(p.display_name || p.username || 'New person', p.id)}>Add as new</button>
                {unlinked.length > 0 && (
                  <>
                    <label className="sr-only" htmlFor={`link-${p.id}`}>Link to a name</label>
                    <select id={`link-${p.id}`} value={linkTo} onChange={(e) => setLinkTo(e.target.value)} style={{ width: 'auto' }}>
                      <option value="">Link to a name…</option>
                      {unlinked.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                    <button className="btn small line" disabled={busy || !linkTo} onClick={() => link(unlinked.find((m) => m.id === linkTo)!, p)}>Link</button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      ))}

      <h2>Merge into one</h2>
      <p className="hint">When one person is listed twice. Their expenses and money move to the person you keep; nobody else&apos;s balance changes.</p>
      <form onSubmit={(e) => {
        e.preventDefault();
        if (!window.confirm(`Merge ${name(drop)} into ${name(keep)}? This cannot be undone.`)) return;
        run(async () => { const r = await db().rpc('merge_members', { p_keep: keep, p_drop: drop }); if (r.error) throw r.error; return `${name(drop)} is now part of ${name(keep)}.`; });
      }}>
        <label>Keep<select value={keep} onChange={(e) => setKeep(e.target.value)} required><option value="">Choose</option>{people.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
        <label>Merge in<select value={drop} onChange={(e) => setDrop(e.target.value)} required><option value="">Choose</option>{people.filter((m) => m.id !== keep && !m.isOwner).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
        <button className="btn line" disabled={busy || !keep || !drop}>Merge into one</button>
      </form>

      <div aria-live="polite">
        {error && <p className="note bad" role="alert">{error}</p>}
        {done && <p className="note ok">{done}</p>}
      </div>
    </>
  );
}

export default function People() {
  const { data, role } = useTrip();
  const people = data.members.filter((m) => !m.removed);
  return (
    <>
      <ul className="list" style={{ marginTop: 14 }}>
        {people.map((m) => (
          <li className="row" key={m.id}>
            <div>
              {m.name}{m.id === role.meId && ' (you)'}
              {m.isOwner && <span className="tag">Owner</span>}
              {m.isPotHolder && <span className="tag">Treasurer</span>}
              <small>{m.userId ? 'Has an account' : 'Name only'}</small>
            </div>
          </li>
        ))}
      </ul>
      <p className="hint">Treasurers approve what others log and see everyone&apos;s personal money.</p>
      {role.isOwner && <Owner />}
    </>
  );
}
