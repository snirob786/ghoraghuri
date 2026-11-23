import 'react-native-url-polyfill/auto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as Keychain from 'react-native-keychain';
import { cloudEnabled, supabaseAnonKey, supabaseUrl } from './config';

// The session (access and refresh tokens) lives in the Android Keystore through react-native-keychain,
// never in the SQLite file or plain storage, so a backup or a copied database carries no login.
const keychainStorage = {
  getItem: async (key: string) => {
    const c = await Keychain.getGenericPassword({ service: key });
    return c ? c.password : null;
  },
  setItem: async (key: string, value: string) => {
    // This device only, and only while unlocked: the login is never copied into a phone backup.
    await Keychain.setGenericPassword('session', value, { service: key, accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  },
  removeItem: async (key: string) => {
    await Keychain.resetGenericPassword({ service: key });
  },
};

let client: SupabaseClient | null = null;

/** The Supabase client, or null while cloud settings are empty. */
export function getClient(): SupabaseClient | null {
  if (!cloudEnabled) return null;
  client ??= createClient(supabaseUrl, supabaseAnonKey, {
    auth: { storage: keychainStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  return client;
}

// Who is signed in, read synchronously by the repo to stamp writes (null when signed out).
let userId: string | null = null;
const listeners = new Set<() => void>();
export const currentUserId = () => userId;
export function setCurrentUserId(id: string | null) {
  if (id === userId) return;
  userId = id;
  listeners.forEach((l) => l());
}
export function subscribeUserId(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
