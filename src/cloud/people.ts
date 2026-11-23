// Invites, joining, claims, search and merge (design §7-§9). Each call goes straight to Supabase, so each needs internet.

const SCHEME = 'ghoraghuri://';
const TOKEN = /^\/?j\/([A-Za-z0-9_-]{22,128})\/?(?:[?#].*)?$/;

type Res = { data: unknown; error: { message: string } | null };
interface Filter extends PromiseLike<Res> {
  eq(col: string, v: string): Filter;
  is(col: string, v: null): Filter;
}
/** The few parts of the Supabase client these screens use; tests pass a fake. */
export interface PeopleClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<Res>;
  from(table: 'invites'): {
    select(cols: string): Filter;
    insert(v: Record<string, unknown>): PromiseLike<Res>;
    update(v: Record<string, unknown>): Filter;
  };
}

export type JoinResult = 'joined' | 'claimed' | 'already';
export interface Profile { id: string; username: string | null; display_name: string | null; avatar_url: string | null }
export interface Claim { id: string; member_id: string; username: string | null; display_name: string | null }
export type InviteView =
  | { kind: 'general'; tour: { name: string }; unlinked: { id: string; name: string }[] }
  | { kind: 'personal'; tour: { name: string }; member_id: string; linked: boolean; members: { id: string; name: string }[] };

export const NEEDS_INTERNET = 'Needs internet. Try again when you are online.';

/** Supabase-js reports a lost connection as a TypeError from fetch; anything else is the server's own words. */
export function cloudMessage(e: unknown): string {
  if (e instanceof TypeError || (e instanceof Error && /network|fetch|timed? ?out/i.test(e.message))) return NEEDS_INTERNET;
  return e instanceof Error ? e.message : 'Something went wrong. Try again.';
}

function check({ data, error }: Res): unknown {
  if (error) throw new Error(error.message);
  return data;
}
const call = async (c: PeopleClient, fn: string, args: Record<string, unknown>) => check(await c.rpc(fn, args));

/** 128 random bits as 32 hex characters (the server refuses anything under 22). */
export function newInviteToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join('');
}

/** The link to send. Until the website's address is known it is the app's own link, which opens only where the app is installed. */
export function inviteUrl(token: string, webBaseUrl: string): string {
  return webBaseUrl ? `${webBaseUrl.replace(/\/+$/, '')}/j/${token}` : `${SCHEME}j/${token}`;
}

/** The invite token in a link the app was opened with, or null for anything else. */
export function tokenFromUrl(url: string, webBaseUrl: string): string | null {
  const base = webBaseUrl.replace(/\/+$/, '');
  const rest = url.startsWith(SCHEME) ? url.slice(SCHEME.length) : base && url.startsWith(`${base}/`) ? url.slice(base.length + 1) : null;
  return rest === null ? null : (TOKEN.exec(rest)?.[1] ?? null);
}

/** React Navigation's linking: an invite opens Join above Tours, so Back lands on the trips. Other links just open the app. */
export function linkingFor(webBaseUrl: string) {
  return {
    prefixes: webBaseUrl ? [SCHEME, webBaseUrl.replace(/\/+$/, '')] : [SCHEME],
    getStateFromPath(path: string) {
      const token = TOKEN.exec(path)?.[1];
      return token ? { routes: [{ name: 'Tours' }, { name: 'Join', params: { token } }] } : undefined;
    },
  };
}

/** The live link for a name (or the general link when memberId is null), made if there is none. */
export async function shareInvite(c: PeopleClient, tourId: string, memberId: string | null, webBaseUrl: string): Promise<string> {
  const q = c.from('invites').select('token').eq('tour_id', tourId);
  const rows = check(await (memberId ? q.eq('member_id', memberId) : q.is('member_id', null)).is('revoked_at', null)) as { token: string }[] | null;
  let token = rows?.[0]?.token;
  if (!token) {
    token = newInviteToken();
    check(await c.from('invites').insert({ token, tour_id: tourId, member_id: memberId }));
  }
  return inviteUrl(token, webBaseUrl);
}

/** Every link of the trip stops working; the next invite makes a new one. */
export async function stopInviteLinks(c: PeopleClient, tourId: string): Promise<void> {
  check(await c.from('invites').update({ revoked_at: new Date().toISOString() }).eq('tour_id', tourId).is('revoked_at', null));
}

export const inviteView = async (c: PeopleClient, token: string) => (await call(c, 'invite_view', { p_token: token })) as InviteView | null;

export async function joinTrip(c: PeopleClient, token: string, memberId: string | null): Promise<JoinResult> {
  const r = await call(c, 'join_tour', { p_token: token, p_member: memberId });
  if (r !== 'joined' && r !== 'claimed' && r !== 'already') throw new Error('Something went wrong. Try again.');
  return r;
}

export function joinMessage(r: JoinResult, trip: string): string {
  if (r === 'joined') return `You are in ${trip}. It is on your phone now.`;
  if (r === 'claimed') return `Asked the owner of ${trip}. You will see the trip once they say yes.`;
  return `You are already in ${trip}.`;
}

export const pendingClaims = async (c: PeopleClient, tourId: string) => ((await call(c, 'pending_claims', { p_tour: tourId })) ?? []) as Claim[];
export const answerClaim = async (c: PeopleClient, claimId: string, approve: boolean) => {
  await call(c, 'approve_claim', { p_claim: claimId, p_approve: approve });
};

export const MIN_SEARCH = 2;
export async function searchProfiles(c: PeopleClient, q: string): Promise<Profile[]> {
  const term = q.trim();
  if (term.length < MIN_SEARCH) return [];
  return ((await call(c, 'search_profiles', { q: term })) ?? []) as Profile[];
}

/** The owner links an account straight to an existing name: one person, no extra row. */
export const linkMember = async (c: PeopleClient, memberId: string, userId: string) => {
  await call(c, 'link_member', { p_member: memberId, p_user: userId });
};

export const mergeMembers = async (c: PeopleClient, keep: string, drop: string) => {
  await call(c, 'merge_members', { p_keep: keep, p_drop: drop });
};

/** Who stays when two rows become one: the person whose page it is, unless the other is the owner (the owner is never dropped). */
export function mergePlan<M extends { isOwner: boolean }>(page: M, other: M): { keep: M; drop: M } {
  return other.isOwner ? { keep: other, drop: page } : { keep: page, drop: other };
}

/** Name an account shows as. */
export const profileName = (p: Pick<Profile, 'display_name' | 'username'>) => p.display_name?.trim() || p.username || 'New person';
