import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatTaka } from '../src/money/taka';
import type { Paisa, Tour } from '../src/money/types';
import { useTourService } from '../src/providers/providers';
import { ownerSentence, visiblePots } from '../src/summary/format';
import { colors, fontFamily, fontSize, inset, radius, space, text } from '../src/theme/tokens';
import { Button } from '../src/ui/Button';
import { EmptyState } from '../src/ui/EmptyState';
import { formatDate } from '../src/ui/formatDate';
import { ListRow } from '../src/ui/ListRow';
import { Logo } from '../src/ui/Logo';
import { Money } from '../src/ui/Money';

interface TourRow {
  tour: Tour;
  balance: Paisa;
  subtitle: string;
  warnings: string[];
}

export default function Tours() {
  const router = useRouter();
  const service = useTourService();
  const insets = useSafeAreaInsets();
  const [rows, setRows] = useState<TourRow[]>([]);
  const [loaded, setLoaded] = useState(false);

  // Reload whenever the screen regains focus (e.g. back from a tour).
  useFocusEffect(
    useCallback(() => {
      setRows(
        service.listTours().map((tour) => {
          const s = service.tourSummary(tour.id);
          const owner = s.members.find((m) => m.isOwner);
          const balance = owner ? (s.balances[owner.id] ?? 0) : 0;
          const position = ownerSentence(s, owner?.id);
          const people = s.members.filter((m) => !m.removed).length;
          const warnings: string[] = [];
          if (s.needsPayer.length > 0) warnings.push('Needs a payer');
          if (visiblePots(s).some(({ pot }) => pot < 0)) warnings.push('Pot is short');
          if (!s.addsUp) warnings.push('Balances do not add up');
          const subtitle =
            position.kind === 'owe' && position.to
              ? `You owe ${position.to} · ${formatDate(tour.startDate)}`
              : `${people} ${people === 1 ? 'person' : 'people'} · ${formatDate(tour.startDate)}`;
          return { tour, balance, subtitle, warnings };
        }),
      );
      setLoaded(true);
    }, [service]),
  );

  const total = rows.reduce((sum, r) => sum + r.balance, 0);
  const sentence =
    total < 0
      ? `Across tours, you owe ${formatTaka(-total)}`
      : total > 0
        ? `Across tours, you are owed ${formatTaka(total)}`
        : 'You are all settled';

  const backupRow = (
    <View style={styles.card}>
      <ListRow
        title="Backup"
        subtitle="Export your trips or restore from a backup"
        accessibilityLabel="Backup"
        onPress={() => router.push('/backup')}
      />
    </View>
  );

  return (
    <View style={styles.screen}>
      <View testID="tours-header" style={[styles.header, { paddingTop: insets.top + space.md }]}>
        <Logo size={30} decorative />
        <Text accessibilityRole="header" style={text.title}>
          Ghoraghuri
        </Text>
      </View>
      {!loaded ? null : rows.length === 0 ? (
        <ScrollView contentContainerStyle={styles.list}>
          <EmptyState title="No tours yet" body="Start a tour to split costs with your friends.">
            <Button title="New tour" onPress={() => router.push('/new-tour')} />
          </EmptyState>
          {backupRow}
        </ScrollView>
      ) : (
        <>
          <ScrollView contentContainerStyle={[styles.list, { paddingBottom: inset.listBottom + insets.bottom }]}>
            <Text style={styles.say}>{sentence}</Text>
            {rows.map(({ tour, balance, subtitle, warnings }) => (
              <View key={tour.id} style={styles.card}>
                <ListRow
                  title={tour.name}
                  subtitle={subtitle}
                  right={<Money value={balance} signed />}
                  onPress={() => router.push(`/tour/${tour.id}`)}
                />
                {warnings.map((w) => (
                  <Text key={w} style={styles.warning}>
                    {w}
                  </Text>
                ))}
              </View>
            ))}
            {backupRow}
          </ScrollView>
          <View testID="tours-fab" style={[styles.fab, { bottom: insets.bottom + space.lg }]}>
            <Button title="+ New tour" onPress={() => router.push('/new-tour')} />
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
  },
  list: { paddingHorizontal: space.lg, paddingBottom: inset.listBottom, gap: space.md },
  say: text.say,
  card: { borderRadius: radius.card, overflow: 'hidden', backgroundColor: colors.surface },
  warning: { fontFamily: fontFamily.semibold, fontSize: fontSize.small, color: colors.owes, paddingHorizontal: space.lg, paddingBottom: space.sm },
  fab: { position: 'absolute', right: space.lg },
});
