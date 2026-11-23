import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { adoptAccount, checkUsername, forgetCloudTrips, localTripCount, saveUsername, suggestUsername, uploadLocalTrips } from '../cloud/account';
import { currentUserId, getClient, setCurrentUserId, subscribeUserId } from '../cloud/client';
import { cloudEnabled, googleWebClientId } from '../cloud/config';
import { useRouter } from '../navigation/router';
import { useDb, useSyncRunner } from '../providers/providers';
import { colors, fontFamily, fontSize, minTap, radius, space, text } from '../theme/tokens';
import { Button } from '../ui/Button';
import { FieldMessage } from '../ui/FieldMessage';
import { ScreenHeader } from '../ui/ScreenHeader';

interface Profile { username: string | null; display_name: string | null; email: string | null }

const trips = (n: number) => `${n} ${n === 1 ? 'trip' : 'trips'}`;
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.');

export default function Account() {
  const router = useRouter();
  const db = useDb();
  const runner = useSyncRunner();
  const status = useSyncExternalStore(runner.subscribe, runner.status);
  const userId = useSyncExternalStore(subscribeUserId, currentUserId);
  const client = getClient();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [username, setUsername] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploadLater, setUploadLater] = useState(false);
  const [local, setLocal] = useState(() => localTripCount(db));

  useEffect(() => {
    if (!client || !userId) {
      setProfile(null);
      return;
    }
    client.from('profiles').select('username, display_name, email').eq('id', userId).maybeSingle().then(({ data }) => {
      const p = (data as Profile | null) ?? { username: null, display_name: null, email: null };
      setProfile(p);
      setUsername(p.username ?? (suggestUsername(p.display_name) || suggestUsername(p.email?.split('@')[0])));
    });
  }, [client, userId]);

  /** Runs one server step; the message on failure is shown under the buttons. */
  const step = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }, []);

  const signedIn = (id: string | undefined) => {
    if (!id) throw new Error('Could not sign in. Try again.');
    // Before this account can sync or upload anything, another account's trips leave the phone.
    adoptAccount(db, id);
    setCurrentUserId(id);
  };

  const google = () => step(async () => {
    GoogleSignin.configure({ webClientId: googleWebClientId });
    await GoogleSignin.hasPlayServices();
    const res = await GoogleSignin.signIn();
    if (res.type !== 'success') return;
    if (!res.data.idToken) throw new Error('Google did not send a sign-in token. Try again.');
    const { data, error: e } = await client!.auth.signInWithIdToken({ provider: 'google', token: res.data.idToken });
    if (e) throw e;
    signedIn(data.user?.id);
  });

  const sendCode = () => step(async () => {
    const address = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(address)) throw new Error('Enter your email address.');
    const { error: e } = await client!.auth.signInWithOtp({ email: address });
    if (e) throw e;
    setEmail(address);
    setCodeSent(true);
  });

  const verify = () => step(async () => {
    if (!/^\d{6}$/.test(code.trim())) throw new Error('Enter the 6-digit code from the email.');
    const { data, error: e } = await client!.auth.verifyOtp({ email, token: code.trim(), type: 'email' });
    if (e) throw new Error('That code did not work. Check it, or send a new one.');
    signedIn(data.user?.id);
  });

  const pickUsername = () => step(async () => {
    const u = username.trim();
    const problem = checkUsername(u);
    if (problem) throw new Error(problem);
    await saveUsername(client!, userId!, u);
    setProfile((p) => (p ? { ...p, username: u } : p));
  });

  const upload = () => {
    uploadLocalTrips(db, userId!);
    setLocal(localTripCount(db));
    runner.runNow();
  };

  const signOut = () => step(async () => {
    // End the session on the server too, so a copied refresh token stops working; offline, at least end it here.
    try {
      const { error } = await client!.auth.signOut({ scope: 'global' });
      if (error) throw error;
    } catch {
      await client!.auth.signOut({ scope: 'local' }).catch(() => null);
    } finally {
      // Whatever the server says, signing out takes shared trips off this phone.
      await GoogleSignin.signOut().catch(() => null);
      forgetCloudTrips(db);
      setCurrentUserId(null);
    }
    setLocal(localTripCount(db));
    setCodeSent(false);
    setCode('');
  });

  let body;
  if (!cloudEnabled || !client) {
    body = <Text style={styles.help}>Cloud sign-in is not set up yet. Your trips stay on this phone.</Text>;
  } else if (!userId) {
    body = (
      <>
        <Text accessibilityRole="header" style={styles.title}>Sign in to share trips</Text>
        <Text style={styles.help}>Friends see the same trip on their phones and log what they paid. Needs internet.</Text>
        <Button title="Continue with Google" onPress={google} disabled={busy} />
        <Text style={styles.or}>or use your email</Text>
        {!codeSent ? (
          <>
            <Field label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" />
            <Button title="Email me a code" variant="outline" onPress={sendCode} disabled={busy} />
          </>
        ) : (
          <>
            <Text style={styles.help}>We sent a 6-digit code to {email}.</Text>
            <Field label="6-digit code" value={code} onChangeText={setCode} placeholder="123456" keyboardType="number-pad" maxLength={6} />
            <Button title="Sign in" onPress={verify} disabled={busy} />
            <Button title="Use another email" variant="quiet" onPress={() => { setCodeSent(false); setCode(''); setError(null); }} />
          </>
        )}
      </>
    );
  } else if (!profile) {
    body = <Text style={styles.help}>Loading your account…</Text>;
  } else if (!profile.username) {
    body = (
      <>
        <Text accessibilityRole="header" style={styles.title}>Pick a username</Text>
        <Text style={styles.help}>Friends find you by it. Small letters, numbers and _.</Text>
        <Field label="Username" value={username} onChangeText={(v) => setUsername(v.toLowerCase())} placeholder="e.g. ayonvai" />
        <Button title="Save username" onPress={pickUsername} disabled={busy} />
      </>
    );
  } else if (local > 0 && !uploadLater) {
    body = (
      <>
        <Text accessibilityRole="header" style={styles.title}>Upload your {trips(local)} to your account?</Text>
        <Text style={styles.help}>They are only on this phone now. Once uploaded, they are safe in the cloud and you can share them.</Text>
        <Button title={`Upload ${trips(local)}`} onPress={upload} />
        <Button title="Not now" variant="outline" onPress={() => setUploadLater(true)} />
      </>
    );
  } else {
    const waiting = status.pending;
    body = (
      <>
        <Text accessibilityRole="header" style={styles.title}>Signed in as @{profile.username}</Text>
        {profile.email ? <Text style={styles.help}>{profile.email}</Text> : null}
        <Text style={styles.status}>
          {status.syncing ? 'Syncing…' : waiting > 0 ? `${waiting} ${waiting === 1 ? 'change' : 'changes'} waiting to upload` : 'Everything is uploaded'}
          {status.offline && waiting > 0 ? ' · offline' : ''}
        </Text>
        <Button title="Sync now" variant="outline" onPress={() => runner.runNow()} disabled={status.syncing} />
        {local > 0 ? <Button title={`Upload ${trips(local)} from this phone`} variant="outline" onPress={upload} /> : null}
        <Button title="Sign out" variant="quiet" onPress={signOut} disabled={busy || waiting > 0} />
        {waiting > 0 ? <Text style={styles.help}>Sign out once everything is uploaded, so nothing is lost.</Text> : null}
        <Text style={styles.help}>Signing out takes shared trips off this phone. They stay safe in your account.</Text>
      </>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScreenHeader title="Account" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {body}
        <FieldMessage message={error} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

type FieldProps = {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
  keyboardType?: 'email-address' | 'number-pad';
  maxLength?: number;
};

function Field({ label, ...rest }: FieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        placeholderTextColor={colors.grey}
        style={styles.input}
        {...rest}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { padding: space.lg, gap: space.md },
  title: { ...text.title },
  help: { fontFamily: fontFamily.medium, fontSize: fontSize.callout, color: colors.muted },
  status: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.teal },
  or: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.muted, textAlign: 'center', paddingTop: space.sm },
  field: { gap: space.xs },
  label: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.forest },
  input: {
    minHeight: minTap,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: space.md,
    fontFamily: fontFamily.medium,
    fontSize: fontSize.body,
    color: colors.forest,
  },
});
