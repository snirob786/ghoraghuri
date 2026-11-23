'use client';
import type { User } from '@supabase/supabase-js';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { configured, db, isDuplicate } from './supabase';

export function NotSetUp() {
  return (
    <div className="center">
      <h1>Not set up yet</h1>
      <p className="sub">The website is waiting for its database keys. The trip owner adds them when sharing starts.</p>
    </div>
  );
}

export const Loading = () => <p className="center sub" role="status">Loading…</p>;

/** The signed-in user: undefined while checking, null when signed out. */
export function useUser(): User | null | undefined {
  const [user, setUser] = useState<User | null | undefined>(configured ? undefined : null);
  useEffect(() => {
    if (!configured) return;
    db().auth.getUser().then(({ data }) => setUser(data.user ?? null));
    const { data } = db().auth.onAuthStateChange((_e, s) => setUser(s?.user ?? null));
    return () => data.subscription.unsubscribe();
  }, []);
  return user;
}

/** Only a same-site path, so a crafted link cannot send someone elsewhere after sign-in. */
export const safeNext = (next: string | null) => (next && next.startsWith('/') && !next.startsWith('//') ? next : '/');

const USERNAME = /^[a-z0-9_]{3,20}$/;
const suggest = (name: string | null | undefined) => (name ?? '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20);

function UsernameForm({ user, onDone }: { user: User; onDone: () => void }) {
  const [name, setName] = useState(suggest(user.user_metadata?.full_name ?? user.email?.split('@')[0]));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const username = name.trim().toLowerCase();
    if (!USERNAME.test(username)) return setError('Use 3 to 20 small letters, numbers or _.');
    setBusy(true);
    const { error: err } = await db().from('profiles').update({ username }).eq('id', user.id);
    setBusy(false);
    if (isDuplicate(err)) return setError('That username is taken. Try another one.');
    if (err) return setError(err.message);
    onDone();
  }
  return (
    <form onSubmit={save}>
      <h1>Pick a username</h1>
      <p className="sub">Friends find you by it when they add you to a trip.</p>
      <label>Username<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" autoCapitalize="none" aria-describedby="uhint" /></label>
      <span id="uhint" className="hint">3 to 20 small letters, numbers or _</span>
      {error && <p className="note bad" role="alert">{error}</p>}
      <button className="btn" disabled={busy}>Save</button>
    </form>
  );
}

/** Pages that need an account: sign-in first, then a username on the first visit. */
export function SignedIn({ children }: { children: (user: User) => React.ReactNode }) {
  const user = useUser();
  const [hasName, setHasName] = useState<boolean | undefined>();
  useEffect(() => {
    if (!user) return;
    db().from('profiles').select('username').eq('id', user.id).maybeSingle().then(({ data }) => setHasName(!!data?.username));
  }, [user]);

  if (!configured) return <NotSetUp />;
  if (user === undefined || (user && hasName === undefined)) return <Loading />;
  if (!user) {
    const next = typeof window === 'undefined' ? '/' : window.location.pathname;
    return (
      <div className="center stack">
        <h1>Sign in to see your trips</h1>
        <Link className="btn" href={`/sign-in?next=${encodeURIComponent(next)}`}>Sign in</Link>
      </div>
    );
  }
  if (!hasName) return <UsernameForm user={user} onDone={() => setHasName(true)} />;
  return <>{children(user)}</>;
}
