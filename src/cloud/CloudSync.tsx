import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useSyncRunner } from '../providers/providers';
import { getClient, setCurrentUserId } from './client';

/** Follows the sign-in and syncs on app start and on every return to the foreground. Renders nothing. */
export function CloudSync() {
  const runner = useSyncRunner();
  useEffect(() => {
    const client = getClient();
    if (!client) return;
    client.auth.getSession().then(({ data }) => {
      setCurrentUserId(data.session?.user.id ?? null);
      runner.runNow();
    });
    const { data: auth } = client.auth.onAuthStateChange((_event, session) => setCurrentUserId(session?.user.id ?? null));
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
  }, [runner]);
  return null;
}
