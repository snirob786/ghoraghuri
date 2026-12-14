import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Share from 'react-native-share';
import { captureRef } from 'react-native-view-shot';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from '../navigation/router';
import { useTourService } from '../providers/providers';
import { summaryFigures, type SummaryFigures } from '../summary/format';
import { colors, fontFamily, fontSize, space } from '../theme/tokens';
import { Button } from '../ui/Button';
import { formatDate, formatDateRange } from '../ui/formatDate';
import { ScreenHeader } from '../ui/ScreenHeader';
import { ShareCard } from '../ui/ShareCard';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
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
        <Button title={busy ? 'Making the picture…' : 'Share image'} variant="teal" onPress={send} disabled={busy || !data} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { alignItems: 'center', padding: space.md },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.line },
  error: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.owes },
});
