import { useEffect, useState, useSyncExternalStore } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { currentUserId, subscribeUserId } from '../cloud/client';
import { cloudMessage, inviteView, joinMessage, joinTrip, tokenFromUrl, type InviteView } from '../cloud/people';
import { peopleClient } from '../features/people/CloudPeople';
import { useLocalSearchParams, useRouter } from '../navigation/router';
import { useSyncRunner } from '../providers/providers';
import { colors, fontFamily, fontSize, space, text } from '../theme/tokens';
import { Button } from '../ui/Button';
import { FieldMessage } from '../ui/FieldMessage';
import { ScreenHeader } from '../ui/ScreenHeader';

/** Opened from an invite link: pick your name (or join as someone new), then the server links or asks the owner. */
export default function Join() {
  const router = useRouter();
  const runner = useSyncRunner();
  const client = peopleClient();
  const signedIn = !!useSyncExternalStore(subscribeUserId, currentUserId);
  const { token = '' } = useLocalSearchParams<{ token?: string }>();
  // The same check as the link itself, so a hand-made route cannot send junk to the server.
  const valid = tokenFromUrl(`ghoraghuri://j/${token}`, '') === token;
  const [view, setView] = useState<InviteView | null | undefined>(undefined);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!valid || !signedIn || !client) return;
    inviteView(client, token).then(setView, (e) => setError(cloudMessage(e)));
  }, [valid, signedIn, client, token]);

  async function join(memberId: string | null) {
    if (!client || !view) return;
    setBusy(true);
    setError(null);
    try {
      const r = await joinTrip(client, token, memberId);
      setDone(joinMessage(r, view.tour.name));
      if (r !== 'claimed') runner.runNow();
    } catch (e) {
      setError(cloudMessage(e));
    } finally {
      setBusy(false);
    }
  }

  let body;
  if (!valid) body = <Text style={styles.help}>This link does not look right. Ask for a new one.</Text>;
  else if (!signedIn) {
    body = (
      <>
        <Text accessibilityRole="header" style={text.title}>Sign in to join</Text>
        <Text style={styles.help}>Sign in, then open the link again.</Text>
        <Button title="Sign in" onPress={() => router.push('/account')} />
      </>
    );
  } else if (done) {
    body = (
      <>
        <Text accessibilityLiveRegion="polite" style={styles.done}>{done}</Text>
        <Button title="Go to my trips" onPress={() => router.push('/')} />
      </>
    );
  } else if (view === null) body = <Text style={styles.help}>This invite link is no longer valid. Ask for a new one.</Text>;
  else if (view === undefined) body = error ? null : <Text style={styles.help}>Opening the invite…</Text>;
  else if (view.kind === 'general') {
    body = (
      <>
        <Text accessibilityRole="header" style={text.title}>Which one is you?</Text>
        <Text style={styles.help}>{`Pick your name in ${view.tour.name}. The owner says yes before it is linked to you.`}</Text>
        {view.unlinked.map((m) => (
          <Button key={m.id} title={m.name} variant="outline" accessibilityLabel={`I am ${m.name}`} onPress={() => join(m.id)} disabled={busy} />
        ))}
        <Button title="I'm not on the list" variant="quiet" onPress={() => join(null)} disabled={busy} />
      </>
    );
  } else {
    const name = view.members.find((m) => m.id === view.member_id)?.name ?? 'this person';
    body = view.linked ? (
      <Text style={styles.help}>{`${name} in ${view.tour.name} is already linked to an account.`}</Text>
    ) : (
      <>
        <Text accessibilityRole="header" style={text.title}>{`Join ${view.tour.name} as ${name}`}</Text>
        <Text style={styles.help}>The owner says yes before it is linked to you.</Text>
        <Button title={`I am ${name}`} onPress={() => join(null)} disabled={busy} />
      </>
    );
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Join a trip" onBack={() => router.push('/')} backLabel="Back to tours" />
      <ScrollView contentContainerStyle={styles.content}>
        {body}
        <FieldMessage message={error} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { padding: space.lg, gap: space.md },
  help: { fontFamily: fontFamily.medium, fontSize: fontSize.callout, color: colors.muted },
  done: { ...text.body, fontSize: fontSize.large, lineHeight: 28 },
});
