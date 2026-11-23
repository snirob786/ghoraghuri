import { useCallback, useEffect, useState } from 'react';
import { Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { getClient } from '../../cloud/client';
import { webBaseUrl } from '../../cloud/config';
import {
  answerClaim, cloudMessage, mergeMembers, mergePlan, MIN_SEARCH, NEEDS_INTERNET, pendingClaims, profileName, searchProfiles, shareInvite, stopInviteLinks,
  type Claim, type PeopleClient, type Profile,
} from '../../cloud/people';
import { isOnline } from '../../cloud/runner';
import type { Member } from '../../money/types';
import { useSyncRunner, useTourService } from '../../providers/providers';
import { colors, fontFamily, fontSize, minTap, radius, space, text } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { FieldMessage } from '../../ui/FieldMessage';

type Person = Pick<Member, 'id' | 'name'>;
const SEARCH_DELAY_MS = 400;
// shortcut: the narrow PeopleClient type is what these calls use; Supabase's generic client does not spell it the same way.
export const peopleClient = () => getClient() as unknown as PeopleClient | null;

/** Owner tools on a shared trip; null on a phone-only trip, signed out, or for anyone but the owner. */
export function useOwnerTools(tourId: string) {
  const service = useTourService();
  const access = service.access(tourId);
  const client = peopleClient();
  return access.cloud && access.isOwner && client ? { client, accounts: access.accounts } : null;
}

/** Unlinked names that may still be linked or invited (not the owner, not removed). */
export const unlinkedOf = (members: Member[], accounts: Record<string, string>) =>
  members.filter((m) => !m.removed && !m.isOwner && !accounts[m.id]);

/** Merging needs the server and moves money rows, so it runs only after a sync that reached it, and syncs again after. */
function useMerge() {
  const runner = useSyncRunner();
  return useCallback(async (keep: string, drop: string) => {
    const client = peopleClient();
    if (!client || !(await isOnline(runner))) throw new Error(NEEDS_INTERNET);
    await mergeMembers(client, keep, drop);
    await runner.runNow();
  }, [runner]);
}

/** Says what a merge will do before it happens. */
export function MergeConfirm({ keep, drop, onDone, onCancel }: { keep: Person; drop: Person; onDone: () => void; onCancel: () => void }) {
  const merge = useMerge();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function yes() {
    setBusy(true);
    setError(null);
    try {
      await merge(keep.id, drop.id);
      onDone();
    } catch (e) {
      setError(cloudMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View accessibilityLiveRegion="polite" style={styles.box}>
      <Text style={text.body}>{`${drop.name} becomes part of ${keep.name}.`}</Text>
      <Text style={styles.help}>
        {`Everything ${drop.name} paid, shared and put in moves to ${keep.name}, and money between the two of them is removed. Other balances do not change. This cannot be undone and needs internet.`}
      </Text>
      <View style={styles.buttons}>
        <Button title="Cancel" variant="outline" onPress={onCancel} disabled={busy} />
        <Button title="Yes, merge" variant="danger" onPress={yes} disabled={busy} />
      </View>
      <FieldMessage message={error} />
    </View>
  );
}

/** "Merge into one" on a person's page (owner only): pick the other row, confirm, merge. */
export function MergeSection({ tourId, member, members, onDone }: { tourId: string; member: Member; members: Member[]; onDone: () => void }) {
  const tools = useOwnerTools(tourId);
  const [open, setOpen] = useState(false);
  const [other, setOther] = useState<Member | null>(null);
  if (!tools || member.removed) return null;
  const others = members.filter((m) => m.id !== member.id && !m.removed);
  if (others.length === 0) return null;
  if (other) {
    return <View style={styles.section}><MergeConfirm {...mergePlan(member, other)} onDone={onDone} onCancel={() => setOther(null)} /></View>;
  }
  return (
    <View style={styles.section}>
      {!open ? (
        <Button title="Merge into one" variant="outline" onPress={() => setOpen(true)} />
      ) : (
        <View style={styles.box}>
          <Text style={text.body}>{`Which name is the same person as ${member.name}?`}</Text>
          {others.map((m) => (
            <Button key={m.id} title={m.name} variant="outline" accessibilityLabel={`Same person as ${m.name}`} onPress={() => setOther(m)} />
          ))}
          <Button title="Cancel" variant="quiet" onPress={() => setOpen(false)} />
        </View>
      )}
    </View>
  );
}

/** Search in Add person (owner only): add an account as a new person, or link it to a name already here. */
export function FindPerson({ tourId, members, onChanged }: { tourId: string; members: Member[]; onChanged: () => void }) {
  const service = useTourService();
  const runner = useSyncRunner();
  const merge = useMerge();
  const tools = useOwnerTools(tourId);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Profile[]>([]);
  const [linking, setLinking] = useState<string | null>(null);
  const [mergeAsk, setMergeAsk] = useState<{ keep: Person; drop: Person } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const client = tools?.client;

  useEffect(() => {
    setResults([]);
    if (!client || q.trim().length < MIN_SEARCH) return;
    let live = true;
    // Waits for a pause in typing, so the server is asked once per word, not per letter.
    const timer = setTimeout(() => {
      searchProfiles(client, q).then((r) => live && setResults(r), (e) => live && setError(cloudMessage(e)));
    }, SEARCH_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [client, q]);

  if (!tools) return null;
  const nameOf = (userId: string) => members.find((m) => tools.accounts[m.id] === userId && !m.removed);
  const unlinked = unlinkedOf(members, tools.accounts);
  const finish = () => {
    setQ('');
    setLinking(null);
    setMergeAsk(null);
    onChanged();
  };

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(cloudMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const add = (p: Profile) => act(async () => {
    service.addMember(tourId, profileName(p), false, p.id);
    finish();
  });

  // The server lets an account be set only on a new row, so linking adds the account as a row and merges it into the name.
  const link = (p: Profile, target: Member) => act(async () => {
    const here = nameOf(p.id);
    if (here) return setMergeAsk({ keep: here, drop: target });
    if (!(await isOnline(runner))) throw new Error(NEEDS_INTERNET);
    const added = service.addMember(tourId, `@${p.username ?? profileName(p)}`, false, p.id);
    try {
      await runner.runNow();
      await merge(target.id, added.id);
    } catch (e) {
      onChanged();
      throw new Error(`${cloudMessage(e)} ${profileName(p)} was added but not linked to ${target.name} yet: merge them on ${target.name}'s page.`);
    }
    finish();
  });

  return (
    <View style={styles.find}>
      <Text style={styles.label}>Find someone with the app</Text>
      <TextInput
        accessibilityLabel="Find someone with the app"
        value={q}
        onChangeText={(v) => {
          setQ(v);
          setError(null);
          setLinking(null);
        }}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="Username, name, email or phone"
        placeholderTextColor={colors.grey}
        style={styles.input}
      />
      <Text style={styles.help}>Phone numbers are not verified — check with the person first.</Text>
      {mergeAsk ? <MergeConfirm {...mergeAsk} onDone={finish} onCancel={() => setMergeAsk(null)} /> : null}
      {!mergeAsk && results.map((p) => {
        const name = profileName(p);
        const here = nameOf(p.id);
        return (
          <View key={p.id} style={styles.result}>
            <View style={styles.resultHead}>
              <View style={styles.grow}>
                <Text style={text.body}>{name}</Text>
                {p.username ? <Text style={text.small}>{`@${p.username}`}</Text> : null}
                {here ? <Text style={text.small}>{`Already in this trip as ${here.name}`}</Text> : null}
              </View>
              {!here ? <Button title="Add" variant="teal" accessibilityLabel={`Add ${name}`} onPress={() => add(p)} disabled={busy} /> : null}
              {unlinked.length > 0 ? (
                <Button title="Link…" variant="outline" accessibilityLabel={`Link ${name} to a name`} onPress={() => setLinking(linking === p.id ? null : p.id)} disabled={busy} />
              ) : null}
            </View>
            {linking === p.id ? (
              <View style={styles.buttons}>
                {unlinked.map((m) => (
                  <Button key={m.id} title={`${m.name} → @${p.username ?? name}`} variant="quiet" accessibilityLabel={`Link ${name} to ${m.name}`} onPress={() => link(p, m)} disabled={busy} />
                ))}
              </View>
            ) : null}
          </View>
        );
      })}
      <FieldMessage message={error} />
    </View>
  );
}

/** Owner only: send links, stop old ones, and answer people asking to be a name. */
export function InvitesAndClaims({ tourId, tourName, members, onChanged }: { tourId: string; tourName: string; members: Member[]; onChanged: () => void }) {
  const runner = useSyncRunner();
  const tools = useOwnerTools(tourId);
  const client = tools?.client;
  const [claims, setClaims] = useState<Claim[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadClaims = useCallback(() => {
    if (!client) return;
    // Offline the list just stays empty; it is asked again the next time People opens.
    pendingClaims(client, tourId).then(setClaims, (e) => console.warn('pending claims', e));
  }, [client, tourId]);
  useEffect(loadClaims, [loadClaims]);

  if (!tools || !client) return null;
  const nameOf = (memberId: string) => members.find((m) => m.id === memberId)?.name ?? 'someone';
  const who = (c: Claim) => (c.username ? `@${c.username}` : c.display_name || 'Someone');

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await fn();
    } catch (e) {
      setError(cloudMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const invite = (memberId: string | null) => act(async () => {
    const url = await shareInvite(client!, tourId, memberId, webBaseUrl);
    await Share.share({ message: `Join ${tourName} on Ghoraghuri: ${url}` });
  });
  const stop = () => act(async () => {
    await stopInviteLinks(client!, tourId);
    setNote('Old links no longer work. The next invite makes a new link.');
  });
  const answer = (c: Claim, yes: boolean) => act(async () => {
    await answerClaim(client!, c.id, yes);
    loadClaims();
    await runner.runNow();
    onChanged();
  });

  return (
    <View style={styles.panel}>
      {claims.length > 0 ? (
        <View style={styles.box}>
          <Text accessibilityRole="header" style={styles.label}>Asking to join</Text>
          {claims.map((c) => (
            <View key={c.id} style={styles.claim}>
              <Text style={[text.body, styles.grow]}>{`${who(c)} says they are ${nameOf(c.member_id)}`}</Text>
              <View style={styles.buttons}>
                <Button title="Reject" variant="outline" accessibilityLabel={`Reject ${who(c)} as ${nameOf(c.member_id)}`} onPress={() => answer(c, false)} disabled={busy} />
                <Button title="Approve" variant="teal" accessibilityLabel={`Approve ${who(c)} as ${nameOf(c.member_id)}`} onPress={() => answer(c, true)} disabled={busy} />
              </View>
            </View>
          ))}
        </View>
      ) : null}
      <Text accessibilityRole="header" style={styles.label}>Invite friends</Text>
      <Text style={styles.help}>Anyone with the trip link can pick their name. You say yes before a name is linked.</Text>
      <View style={styles.buttons}>
        <Button title="Invite link" variant="teal" onPress={() => invite(null)} disabled={busy} />
        {unlinkedOf(members, tools.accounts).map((m) => (
          <Button key={m.id} title={`Invite ${m.name}`} variant="outline" onPress={() => invite(m.id)} disabled={busy} />
        ))}
      </View>
      <Button title="Stop old links" variant="quiet" onPress={stop} disabled={busy} style={styles.start} />
      {note ? <Text accessibilityLiveRegion="polite" style={styles.help}>{note}</Text> : null}
      <FieldMessage message={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.surface, padding: space.lg, gap: space.sm },
  section: { paddingHorizontal: space.lg, paddingTop: space.xl },
  find: { gap: space.sm, paddingTop: space.sm },
  box: { gap: space.sm, backgroundColor: colors.surface, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line, padding: space.md },
  label: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.forest },
  help: { fontFamily: fontFamily.medium, fontSize: fontSize.small, color: colors.muted },
  input: {
    minHeight: minTap,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    fontFamily: fontFamily.medium,
    fontSize: 15,
    color: colors.forest,
  },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'flex-end' },
  result: { gap: space.xs, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: space.sm },
  resultHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  claim: { gap: space.xs },
  grow: { flexGrow: 1, flexBasis: 140, gap: 2 },
  start: { alignSelf: 'flex-start' },
});
