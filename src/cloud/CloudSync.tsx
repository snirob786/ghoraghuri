import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useDb, useSyncRunner } from '../providers/providers';
import { adoptAccount } from './account';
import { getClient, setCurrentUserId } from './client';

/** Follows the sign-in and syncs on app start and on every return to the foreground. Renders nothing. */
export function CloudSync() {
  const runner = useSyncRunner();
  const db = useDb();
  useEffect(() => {
    const client = getClient();
    if (!client) return;
    // An account change is a new person: the last account's trips leave the phone before anything syncs.
    const follow = (id: string | null) => {
      adoptAccount(db, id);
      setCurrentUserId(id);
    };
    client.auth.getSession().then(({ data }) => {
      follow(data.session?.user.id ?? null);
      runner.runNow();
    });
    const { data: auth } = client.auth.onAuthStateChange((_event, session) => follow(session?.user.id ?? null));
    const app = AppState.addEventListener('change', (state) => {
      // Token refresh only while the app is in front, as Supabase recommends for React Native.
      if (state === 'active') {
        client.auth.startAutoRefresh();
        runner.runNow();
      } else client.auth.stopAutoRefresh();
    });
    return () => {
      auth.subscription.unsubscribe();
      app.remove();
    };
  }, [runner, db]);
  return null;
}
