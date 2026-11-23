// Cloud sign-in and sync settings. Empty until the owner fills them in (see README, "Cloud sign-in and sync"):
// - supabaseUrl and supabaseAnonKey: Supabase dashboard > Project Settings > API ("Project URL" and the
//   "anon public" key). The anon key is public by design; row security protects the data. Never put the
//   service_role key here.
// - googleWebClientId: Google Cloud console > APIs & Services > Credentials, the OAuth client of type
//   "Web application" (the same id set in Supabase > Authentication > Providers > Google).
// - webBaseUrl: the website's address, e.g. 'https://ghoraghuri.example' (no trailing slash). Invite links are
//   <webBaseUrl>/j/<token>; while it is empty they are the app's own link (ghoraghuri://j/<token>), which only opens
//   on phones that have the app. Not needed for cloudEnabled.
// While any of the first three is empty the app stays fully offline, as before.
export const supabaseUrl = '';
export const supabaseAnonKey = '';
export const googleWebClientId = '';
export const webBaseUrl = '';

export const cloudEnabled = !!(supabaseUrl && supabaseAnonKey && googleWebClientId);
