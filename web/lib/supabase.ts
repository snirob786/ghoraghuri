import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** False until the owner adds the Supabase keys; pages then say "Not set up yet" instead of failing. */
export const configured = !!(url && key);

let client: SupabaseClient | null = null;

/** The browser client. Every read and write runs as the signed-in user, under the database's row rules. */
export function db(): SupabaseClient {
  if (!configured) throw new Error('Supabase is not set up');
  client ??= createBrowserClient(url!, key!);
  return client;
}

export const now = () => new Date().toISOString();
export const newId = () => crypto.randomUUID();

/** Postgres refuses a duplicate with this code (unique username, one account per trip). */
export const isDuplicate = (e: { code?: string } | null) => e?.code === '23505';
