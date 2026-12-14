import { useCallback, useRef, useState } from 'react';
import { PermissionsAndroid, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import RNFS from 'react-native-fs';
import Share from 'react-native-share';
import { captureRef } from 'react-native-view-shot';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from '../navigation/router';
import { useTourService } from '../providers/providers';
import { useSnackbar } from '../providers/snackbar';
import { summaryFigures, type SummaryFigures } from '../summary/format';
import { colors, fontFamily, fontSize, space } from '../theme/tokens';
import { Button } from '../ui/Button';
import { formatDate, formatDateRange } from '../ui/formatDate';
import { ScreenHeader } from '../ui/ScreenHeader';
import { ShareCard } from '../ui/ShareCard';

const pad = (n: number) => String(n).padStart(2, '0');
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
// A new name each time: a file left by an earlier install belongs to that install, and Android will not let this one overwrite it.
const stamp = () => {
  const d = new Date();
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
};

/** A preview of the summary picture, with the button that sends it. What you see here is what the group gets. */
export default function ShareImage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const service = useTourService();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const card = useRef<View>(null);
  const [data, setData] = useState<{ name: string; dates: string; figures: SummaryFigures } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const snackbar = useSnackbar();

  useFocusEffect(
    useCallback(() => {
      const tour = service.getTour(id);
      setData({
        name: tour?.name ?? '',
        dates: tour ? formatDateRange(tour.startDate, tour.endDate) : '',
        figures: summaryFigures(service.tourSummary(id)),
      });
    }, [service, id]),
  );

  const send = async () => {
    setError('');
    setBusy(true);
    try {
      const url = await captureRef(card, { format: 'png', quality: 1, result: 'data-uri' });
      // Internal cache: react-native-share's file provider has no root for the external cache, where it saves by default.
      await Share.open({ url, type: 'image/png', filename: `${data?.name ?? 'Tour'} summary`, failOnCancel: false, useInternalStorage: true });
    } catch {
      setError('Could not make the picture. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  // Pictures/Ghoraghuri, then a media scan so the Gallery shows it. Android 10 and older need the storage permission for that.
  const save = async () => {
    setError('');
    setBusy(true);
    try {
      if (Platform.OS === 'android' && Number(Platform.Version) <= 29) {
        const answer = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE);
        if (answer !== PermissionsAndroid.RESULTS.GRANTED) {
          setError('Allow storage access to save the picture.');
          return;
        }
      }
      const uri = await captureRef(card, { format: 'png', quality: 1, result: 'data-uri' });
      const dir = `${RNFS.PicturesDirectoryPath}/Ghoraghuri`;
      const path = `${dir}/${(data?.name || 'Tour').replace(/[\\/:*?"<>|]/g, '-')} summary ${stamp()}.png`;
      await RNFS.mkdir(dir);
      await RNFS.writeFile(path, uri.slice(uri.indexOf(',') + 1), 'base64');
      await RNFS.scanFile(path);
      snackbar.show('Saved to the Gallery, in Pictures/Ghoraghuri');
    } catch {
      setError('Could not save the picture. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Share as image" subtitle={data?.name} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 120 }]}>
        {data ? <ShareCard ref={card} tourName={data.name} dates={data.dates} figures={data.figures} madeOn={formatDate(today())} /> : null}
      </ScrollView>
      <View style={[styles.bar, { paddingBottom: insets.bottom + space.md }]}>
        <View accessibilityLiveRegion="polite">
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        </View>
        <View style={styles.actions}>
          <Button title="Save to phone" variant="outline" onPress={save} disabled={busy || !data} style={styles.action} />
          <Button title={busy ? 'Making…' : 'Share image'} variant="teal" onPress={send} disabled={busy || !data} style={styles.action} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { alignItems: 'center', padding: space.md },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.line },
  actions: { flexDirection: 'row', gap: space.sm },
  action: { flex: 1 },
  error: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.owes },
});
