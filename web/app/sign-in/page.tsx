'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { safeNext } from '@/lib/redirect';
import { NotSetUp } from '@/lib/session';
import { configured, db } from '@/lib/supabase';

export default function SignIn() {
  const router = useRouter();
  const [next, setNext] = useState('/');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => setNext(safeNext(new URLSearchParams(window.location.search).get('next'), window.location.origin)), []);
  if (!configured) return <NotSetUp />;

  async function google() {
    setError('');
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
    const { error: err } = await db().auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
    if (err) setError(err.message);
  }

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const { error: err } = await db().auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
    setBusy(false);
    if (err) return setError(err.message);
    setSent(true);
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const { error: err } = await db().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
    setBusy(false);
    if (err) return setError('That code did not work. Check it, or send a new one.');
    router.replace(next);
  }

  return (
    <div className="stack">
      <h1>Sign in</h1>
      <p className="sub">One account works on the phone and here.</p>
      <button className="btn teal wide" onClick={google}>Continue with Google</button>
      <p className="sub center" style={{ padding: 0 }}>or with your email</p>
      {!sent ? (
        <form onSubmit={sendCode}>
          <label>Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
          <button className="btn wide" disabled={busy}>Send me a code</button>
        </form>
      ) : (
        <form onSubmit={verify}>
          <p>We sent a code to <b>{email}</b>.</p>
          <label>Code<input inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(e) => setCode(e.target.value)} /></label>
          <button className="btn wide" disabled={busy}>Sign in</button>
          <button type="button" className="btn line wide" onClick={() => setSent(false)}>Use another email</button>
        </form>
      )}
      {error && <p className="note bad" role="alert">{error}</p>}
    </div>
  );
}
