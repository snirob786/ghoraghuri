import Clipboard from '@react-native-clipboard/clipboard';
import { errorCodes, isErrorWithCode, pick, types } from '@react-native-documents/picker';
import RNFS from 'react-native-fs';
import Share from 'react-native-share';
import { useRouter } from '../navigation/router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { BackupError, exportAll, importAll } from '../backup/backup';
import { todayIso } from '../features/expenses/dates';
import { useDb } from '../providers/providers';
import { colors, fontFamily, fontSize, minTap, radius, space, text } from '../theme/tokens';
import { Button } from '../ui/Button';
import { ScreenHeader } from '../ui/ScreenHeader';

const COPIED_MS = 2000;

type Result = { kind: 'ok'; tours: number; skipped: number; unreadable: number } | { kind: 'error'; message: string };

export default function Backup() {
  const router = useRouter();
  const db = useDb();
  const [pasted, setPasted] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [copied, setCopied] = useState(false);
  const [exportError, setExportError] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  async function copyBackup() {
    setExportError('');
    try {
      const backup = exportAll(db);
      Clipboard.setString(backup);
      // Android drops text that is too large without an error, so read it back before saying Copied.
      if ((await Clipboard.getString()) !== backup) throw new Error('The clipboard did not take the backup');
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), COPIED_MS);
    } catch {
      setCopied(false);
      setExportError('Could not copy the backup. Use Export backup instead.');
    }
  }

  async function shareBackup() {
    setExportError('');
    setCopied(false);
    try {
      const path = `${RNFS.CachesDirectoryPath}/ghoraghuri-backup-${todayIso()}.json`;
      await RNFS.writeFile(path, exportAll(db), 'utf8');
      await Share.open({ url: `file://${path}`, type: 'application/json', failOnCancel: false });
    } catch {
      setExportError('Could not open share. Please try again.');
    }
  }

  // importAll is synchronous (one db transaction), so a second restore cannot overlap the first and needs no guard.
  function restoreText(json: string): boolean {
    try {
      const { tours, skipped, unreadable } = importAll(db, json);
      setResult({ kind: 'ok', tours, skipped, unreadable });
      return tours > 0;
    } catch (e) {
      setResult({ kind: 'error', message: e instanceof BackupError ? e.message : 'Could not restore this backup. Nothing was changed.' });
      return false;
    }
  }

  function restore() {
    if (pasted.trim() && restoreText(pasted)) setPasted('');
  }

  async function restoreFile() {
    setResult(null);
    let json: string;
    try {
      // Any type: file managers and chat apps often label .json files as text or octet-stream; importAll checks the content.
      const [file] = await pick({ type: [types.allFiles] });
      json = await RNFS.readFile(file.uri, 'utf8');
    } catch (e) {
      if (isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED) return;
      setResult({ kind: 'error', message: 'Could not open that file. Nothing was changed.' });
      return;
    }
    restoreText(json);
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScreenHeader title="Backup" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={text.body}>
          Your trips are stored only on this phone. Export a backup file now and then and keep it somewhere safe, like Google Drive, so a lost phone doesn't lose them.
        </Text>
        <Text style={text.small}>Notes and packing lists are saved in the backup. Photos are not: they stay on this phone only.</Text>

        <View style={styles.actions}>
          <Button title="Export backup" style={styles.action} onPress={() => void shareBackup()} />
          <Button title="Copy backup" variant="outline" style={styles.action} onPress={() => void copyBackup()} />
        </View>
        <View accessibilityLiveRegion="polite">
          {copied ? <Text style={styles.ok}>Copied</Text> : null}
          {exportError ? <Text accessibilityRole="alert" style={styles.error}>{exportError}</Text> : null}
        </View>

        <Text accessibilityRole="header" style={styles.restoreTitle}>
          Restore from backup
        </Text>
        <Text style={text.small}>
          Choose a backup file you exported. Trips already on this phone are left as they are.
        </Text>
        <Button title="Choose backup file" variant="teal" onPress={() => void restoreFile()} />
        <Text style={text.small}>Or paste the backup text:</Text>
        <TextInput
          accessibilityLabel="Backup text"
          value={pasted}
          onChangeText={(v) => {
            setPasted(v);
            setResult(null);
          }}
          placeholder="Paste backup text"
          placeholderTextColor={colors.grey}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />
        <Button title="Restore" variant="outline" disabled={!pasted.trim()} onPress={restore} />

        <View accessibilityLiveRegion="polite" style={styles.results}>
          {result?.kind === 'ok' ? (
            <>
              <Text style={styles.ok}>{`Restored ${result.tours} ${result.tours === 1 ? 'tour' : 'tours'}`}</Text>
              {result.skipped > 0 ? <Text style={text.small}>{`${result.skipped} already on this phone were skipped`}</Text> : null}
              {result.unreadable > 0 ? (
                <Text style={text.small}>
                  {`${result.unreadable} history ${result.unreadable === 1 ? 'entry' : 'entries'} could not be read. Balances are not affected.`}
                </Text>
              ) : null}
            </>
          ) : null}
          {result?.kind === 'error' ? <Text accessibilityRole="alert" style={styles.error}>{result.message}</Text> : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { padding: space.lg, paddingBottom: space.xl, gap: space.md },
  restoreTitle: { ...text.title, paddingTop: space.lg },
  actions: { flexDirection: 'row', gap: space.sm },
  action: { flex: 1 },
  input: {
    minHeight: 140,
    maxHeight: 260,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: space.md,
    textAlignVertical: 'top',
    fontFamily: fontFamily.medium,
    fontSize: fontSize.callout,
    color: colors.forest,
  },
  results: { gap: space.xs, minHeight: minTap },
  ok: { fontFamily: fontFamily.semibold, fontSize: fontSize.callout, color: colors.gets },
  error: { backgroundColor: colors.owesTint, borderRadius: radius.button, padding: space.md, fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.owes },
});
