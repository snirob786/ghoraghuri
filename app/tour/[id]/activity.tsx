import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { describeActivity } from '../../../src/features/activity/describe';
import { useTourService } from '../../../src/providers/providers';
import { colors, radius, space, text } from '../../../src/theme/tokens';
import { EmptyState } from '../../../src/ui/EmptyState';
import { formatDateTime } from '../../../src/ui/formatDate';
import { ListRow } from '../../../src/ui/ListRow';
import { ScreenHeader } from '../../../src/ui/ScreenHeader';

interface Line {
  id: string;
  sentence: string;
  when: string;
}

export default function Activity() {
  const router = useRouter();
  const service = useTourService();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [lines, setLines] = useState<Line[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      const { members } = service.tourSummary(id);
      // The log is kept in the order things happened; show the latest first.
      setLines(
        service
          .listActivity(id)
          .map((e) => ({ id: e.id, sentence: describeActivity(e, members), when: formatDateTime(e.at) }))
          .reverse(),
      );
    }, [service, id]),
  );

  if (!lines) return <View style={styles.screen} />;

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <ScreenHeader title="Activity log" onBack={() => router.back()} />
      </View>
      {lines.length === 0 ? (
        <EmptyState title="Nothing has happened yet" body="Changes to this tour will show up here, newest first." />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={text.small}>Every change is kept here so you can see why a number moved.</Text>
          <View style={styles.card}>
            {lines.map((l) => (
              <ListRow key={l.id} title={l.sentence} subtitle={l.when} />
            ))}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  header: { paddingHorizontal: space.lg },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.md },
  card: { borderRadius: radius.card, overflow: 'hidden' },
});
