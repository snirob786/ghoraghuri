// Cloud sign-in and sync settings. Empty until the owner fills them in (see README, "Cloud sign-in and sync"):
// - supabaseUrl and supabaseAnonKey: Supabase dashboard > Project Settings > API ("Project URL" and the
//   "anon public" key). The anon key is public by design; row security protects the data. Never put the
//   service_role key here.
// - googleWebClientId: Google Cloud console > APIs & Services > Credentials, the OAuth client of type
//   "Web application" (the same id set in Supabase > Authentication > Providers > Google).
// While any is empty the app stays fully offline, as before.
export const supabaseUrl = '';
export const supabaseAnonKey = '';
export const googleWebClientId = '';

export const cloudEnabled = !!(supabaseUrl && supabaseAnonKey && googleWebClientId);
