'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { safeNext } from '@/lib/redirect';
import { Loading, NotSetUp } from '@/lib/session';
import { configured, db } from '@/lib/supabase';

/** Google sends people back here with a one-time code, which the client swaps for a session. */
export default function Callback() {
  const router = useRouter();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!configured) return;
    const params = new URLSearchParams(window.location.search);
    const next = safeNext(params.get('next'), window.location.origin);
    const code = params.get('code');
    if (params.get('error_description')) return setError(params.get('error_description')!);
    (async () => {
      const { data } = await db().auth.getSession();
      if (data.session) return router.replace(next);
      if (!code) return setError('Sign-in did not finish.');
      const { error: err } = await db().auth.exchangeCodeForSession(code);
      if (err) return setError(err.message);
      router.replace(next);
    })();
  }, [router]);
  if (!configured) return <NotSetUp />;
  if (!error) return <Loading />;
  return (
    <div className="center stack">
      <p className="note bad" role="alert">{error}</p>
      <Link className="btn" href="/sign-in">Try again</Link>
    </div>
  );
}
