import {
  cloudMessage, inviteUrl, joinMessage, joinTrip, linkingFor, mergePlan, newInviteToken, searchProfiles, shareInvite, stopInviteLinks, tokenFromUrl,
} from '../../src/cloud/people';

const GOOD = 'a'.repeat(32);

describe('invite tokens', () => {
  it('are 128 random bits from crypto.getRandomValues, as 32 hex characters', () => {
    const spy = jest.spyOn(crypto, 'getRandomValues');
    const t = newInviteToken();
    expect(spy).toHaveBeenCalledWith(expect.any(Uint8Array));
    expect((spy.mock.calls[0][0] as Uint8Array).length).toBe(16);
    expect(t).toMatch(/^[0-9a-f]{32}$/);
    expect(newInviteToken()).not.toBe(t);
    spy.mockRestore();
  });
});

describe('invite links', () => {
  it('use the web address when it is set, without a doubled slash', () => {
    expect(inviteUrl(GOOD, 'https://ghoraghuri.app/')).toBe(`https://ghoraghuri.app/j/${GOOD}`);
  });
  it('fall back to the app link while the web address is empty', () => {
    expect(inviteUrl(GOOD, '')).toBe(`ghoraghuri://j/${GOOD}`);
  });
});

describe('opening a link', () => {
  const base = 'https://ghoraghuri.app';
  it('reads the token from the app scheme and the web address', () => {
    expect(tokenFromUrl(`ghoraghuri://j/${GOOD}`, base)).toBe(GOOD);
    expect(tokenFromUrl(`https://ghoraghuri.app/j/${GOOD}/?x=1`, base)).toBe(GOOD);
  });
  it('rejects malformed tokens and other places', () => {
    for (const url of [
      'ghoraghuri://j/short', `ghoraghuri://j/${'a'.repeat(31)}!`, `ghoraghuri://x/${GOOD}`, `ghoraghuri://j/${GOOD}/more`,
      `https://evil.example/j/${GOOD}`, `https://ghoraghuri.app/j/${'a'.repeat(200)}`, '',
    ]) expect(tokenFromUrl(url, base)).toBeNull();
  });
  it('ignores the web address while it is empty', () => {
    expect(tokenFromUrl(`https://ghoraghuri.app/j/${GOOD}`, '')).toBeNull();
  });
  it('opens Join above Tours, and nothing for a bad link', () => {
    const linking = linkingFor('');
    expect(linking.prefixes).toEqual(['ghoraghuri://']);
    expect(linking.getStateFromPath(`j/${GOOD}`)).toEqual({ routes: [{ name: 'Tours' }, { name: 'Join', params: { token: GOOD } }] });
    expect(linking.getStateFromPath('j/bad')).toBeUndefined();
  });
});

/** A fake of the few Supabase calls the people screens make. */
function fakeClient(rows: Record<string, unknown>[] = [], rpc: (fn: string, args: Record<string, unknown>) => unknown = () => null) {
  const calls: { op: string; args: unknown[] }[] = [];
  type F = Promise<{ data: unknown; error: null }> & { eq: (c: string, v: string) => F; is: (c: string, v: null) => F };
  const filter = (op: string): F => {
    const f = Object.assign(Promise.resolve({ data: op === 'select' ? rows : null, error: null }), {
      eq: (...a: unknown[]) => (calls.push({ op: `${op}.eq`, args: a }), f),
      is: (...a: unknown[]) => (calls.push({ op: `${op}.is`, args: a }), f),
    }) as F;
    return f;
  };
  return {
    calls,
    rpc: jest.fn(async (fn: string, args: Record<string, unknown>) => ({ data: rpc(fn, args), error: null })),
    from: () => ({
      select: (c: string) => (calls.push({ op: 'select', args: [c] }), filter('select')),
      insert: async (v: unknown) => (calls.push({ op: 'insert', args: [v] }), { data: null, error: null }),
      update: (v: unknown) => (calls.push({ op: 'update', args: [v] }), filter('update')),
    }),
  };
}

describe('sharing an invite', () => {
  it('reuses the live link for that name', async () => {
    const c = fakeClient([{ token: GOOD }]);
    expect(await shareInvite(c, 't1', 'm1', '')).toBe(`ghoraghuri://j/${GOOD}`);
    expect(c.calls).toContainEqual({ op: 'select.eq', args: ['member_id', 'm1'] });
    expect(c.calls.some((x) => x.op === 'insert')).toBe(false);
  });
  it('makes a new general link when none is live', async () => {
    const c = fakeClient([]);
    const url = await shareInvite(c, 't1', null, 'https://g.app');
    expect(c.calls).toContainEqual({ op: 'select.is', args: ['member_id', null] });
    const insert = c.calls.find((x) => x.op === 'insert')!.args[0] as { token: string; tour_id: string; member_id: null };
    expect(insert).toEqual({ token: expect.stringMatching(/^[0-9a-f]{32}$/), tour_id: 't1', member_id: null });
    expect(url).toBe(`https://g.app/j/${insert.token}`);
  });
  it('stopping links revokes every live link of the trip', async () => {
    const c = fakeClient();
    await stopInviteLinks(c, 't1');
    expect(c.calls[0]).toEqual({ op: 'update', args: [{ revoked_at: expect.any(String) }] });
    expect(c.calls).toContainEqual({ op: 'update.eq', args: ['tour_id', 't1'] });
    expect(c.calls).toContainEqual({ op: 'update.is', args: ['revoked_at', null] });
  });
});

describe('joining', () => {
  it('passes the picked name and returns the server answer', async () => {
    const c = fakeClient([], () => 'claimed');
    expect(await joinTrip(c, GOOD, 'm2')).toBe('claimed');
    expect(c.rpc).toHaveBeenCalledWith('join_tour', { p_token: GOOD, p_member: 'm2' });
  });
  it('refuses an answer it does not know', async () => {
    await expect(joinTrip(fakeClient([], () => 'weird'), GOOD, null)).rejects.toThrow();
  });
  it('says what happened for each answer', () => {
    expect(joinMessage('joined', 'Bandarban')).toBe('You are in Bandarban. It is on your phone now.');
    expect(joinMessage('claimed', 'Bandarban')).toBe('Asked the owner of Bandarban. You will see the trip once they say yes.');
    expect(joinMessage('already', 'Bandarban')).toBe('You are already in Bandarban.');
  });
});

describe('search', () => {
  it('asks the server only from 2 characters', async () => {
    const c = fakeClient([], () => [{ id: 'u2', username: 'ayon', display_name: 'Ayon', avatar_url: null }]);
    expect(await searchProfiles(c, ' a ')).toEqual([]);
    expect(c.rpc).not.toHaveBeenCalled();
    expect(await searchProfiles(c, ' ay ')).toHaveLength(1);
    expect(c.rpc).toHaveBeenCalledWith('search_profiles', { q: 'ay' });
  });
});

describe('merge plan', () => {
  const m = (id: string, isOwner = false) => ({ id, name: id, isOwner });
  it('keeps the person whose page it is', () => {
    expect(mergePlan(m('a'), m('b'))).toEqual({ keep: m('a'), drop: m('b') });
  });
  it('always keeps the owner', () => {
    expect(mergePlan(m('a'), m('o', true))).toEqual({ keep: m('o', true), drop: m('a') });
  });
});

it('turns a network failure into "Needs internet"', () => {
  expect(cloudMessage(new TypeError('Network request failed'))).toBe('Needs internet. Try again when you are online.');
  expect(cloudMessage(new Error('Only the tour owner can do this.'))).toBe('Only the tour owner can do this.');
});
