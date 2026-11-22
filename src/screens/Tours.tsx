import { useFocusEffect, useRouter } from '../navigation/router';
import { useCallback, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatTaka } from '../money/taka';
import type { Paisa, Tour } from '../money/types';
import { useTourService } from '../providers/providers';
import { ownerSentence, visiblePots } from '../summary/format';
import { colors, fontFamily, fontSize, inset, radius, space, text } from '../theme/tokens';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { formatDate } from '../ui/formatDate';
import { SummaryHeadline, SummaryPanel } from '../ui/Summary';
import { ListRow } from '../ui/ListRow';
import { Logo } from '../ui/Logo';
import { Money } from '../ui/Money';

interface TourRow {
  tour: Tour;
  balance: Paisa;
  settled: boolean;
  subtitle: string;
  money: string | null;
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
          if (visiblePots(s).some(({ pot }) => pot < 0)) warnings.push('Treasurer is short');
          if (!s.addsUp) warnings.push('Balances do not add up');
          const subtitle =
            position.kind === 'owe' && position.to
              ? `You owe ${position.to} · ${formatDate(tour.startDate)}`
              : `${people} ${people === 1 ? 'person' : 'people'} · ${formatDate(tour.startDate)}`;
          const { total: budget, spent } = s.budget;
          const money = budget > 0 ? `Spent ${formatTaka(spent)} of ${formatTaka(budget)}` : spent > 0 ? `Spent ${formatTaka(spent)}` : null;
          return { tour, balance, settled: s.settled, subtitle, money, warnings };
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
        : rows.length > 0 && rows.every((r) => r.settled)
          ? 'You are all settled'
          : 'You are even';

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
        <Logo size={36} decorative />
        <Text accessibilityRole="header" style={styles.brand}>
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
          <ScrollView contentContainerStyle={{ paddingBottom: inset.listBottom + insets.bottom }}>
            <SummaryPanel>
              <SummaryHeadline>{sentence}</SummaryHeadline>
            </SummaryPanel>
            <Text accessibilityRole="header" style={styles.section}>Your tours</Text>
            {rows.map(({ tour, balance, settled, subtitle, money, warnings }) => (
              <View key={tour.id} style={styles.card}>
                <ListRow
                  title={tour.name}
                  subtitle={subtitle}
                  right={<Money value={balance} signed settled={settled} />}
                  detail={
                    <>
                      {money ? <Text style={styles.money}>{money}</Text> : null}
                      {warnings.map((w) => (
                        <Text key={w} style={styles.warning}>
                          {w}
                        </Text>
                      ))}
                    </>
                  }
                  onPress={() => router.push(`/tour/${tour.id}`)}
                />
              </View>
            ))}
            <View style={styles.backup}>{backupRow}</View>
          </ScrollView>
          <View testID="tours-fab" style={[styles.fab, { bottom: insets.bottom + space.lg }]}>
            <Button title="+ New tour" style={styles.fabButton} onPress={() => router.push('/new-tour')} />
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
    backgroundColor: colors.teal,
  },
  list: { paddingHorizontal: space.lg, paddingBottom: inset.listBottom, gap: space.md },
  brand: { ...text.title, fontSize: fontSize.large, color: colors.surface },
  section: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.forest, paddingHorizontal: space.lg, paddingTop: space.xl, paddingBottom: space.sm },
  money: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.teal },
  backup: { marginTop: space.xl },
  fabButton: { minHeight: 56, borderRadius: radius.card, elevation: 3 },
  card: { backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.line },
  warning: { fontFamily: fontFamily.semibold, fontSize: fontSize.small, color: colors.owes },
  fab: { position: 'absolute', right: space.lg },
});
