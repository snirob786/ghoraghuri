import { useFocusEffect, useRouter } from '../navigation/router';
import { useCallback, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNow } from '../features/tourClock/JourneyCard';
import { tourClock } from '../features/tourClock/tourClock';
import { formatTaka } from '../money/taka';
import type { Paisa, Tour } from '../money/types';
import { useTourService } from '../providers/providers';
import { ownerSentence, treasureLeft, visiblePots } from '../summary/format';
import { colors, fontFamily, fontSize, inset, radius, space, text } from '../theme/tokens';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { formatDateRange } from '../ui/formatDate';
import { Figures, SummaryHeadline, SummaryPanel } from '../ui/Summary';
import { ListRow } from '../ui/ListRow';
import { Logo } from '../ui/Logo';

interface TourRow {
  tour: Tour;
  balance: Paisa;
  settled: boolean;
  subtitle: string;
  money: string | null;
  /** The tour's cash book: total cost, the part still due to sellers, and the treasure the treasurers hold. */
  cost: { total: Paisa; due: Paisa; treasure: Paisa };
  warnings: string[];
  departure: { title: string; departsAt: string } | null;
}

/** The row's figure: the tour money in hand while there is some, else what is still due to sellers. */
function TourFigure({ cost, settled }: { cost: TourRow['cost']; settled: boolean }) {
  if (cost.treasure > 0) {
    const amount = formatTaka(cost.treasure);
    return <Text accessibilityLabel={`${amount} in treasure`} style={styles.figure}>{`${amount} in hand`}</Text>;
  }
  if (cost.due > 0) {
    const amount = formatTaka(cost.due);
    return <Text accessibilityLabel={`${amount} still due`} style={[styles.figure, styles.figureOver]}>{`Due ${amount}`}</Text>;
  }
  if (cost.total > 0) return <Text accessibilityLabel="Paid in full" style={styles.figure}>Paid in full</Text>;
  return settled ? <Text style={styles.figure}>Settled</Text> : null;
}

/** One line under the row: how long until the start, or how the journey stands. Nothing for tours never timed. */
function Countdown({ tour, departure }: Pick<TourRow, 'tour' | 'departure'>) {
  // Ticks here, so a second passing redraws this line and not the whole list.
  const { kind, headline, detail } = tourClock(tour, useNow(), departure);
  if (kind === 'idle') return null;
  // A running or finished tour says when it began on its own page.
  return (
    <>
      <Text style={styles.money}>{headline}</Text>
      {kind === 'upcoming' || kind === 'due' ? <Text style={styles.money}>{detail}</Text> : null}
    </>
  );
}

export default function Tours() {
  const router = useRouter();
  const service = useTourService();
  const insets = useSafeAreaInsets();
  const [rows, setRows] = useState<TourRow[]>([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(() => {
      setRows(
        service.listTours().map((tour) => {
          const s = service.tourSummary(tour.id);
          const owner = s.members.find((m) => m.isOwner);
          const balance = owner ? (s.balances[owner.id] ?? 0) : 0;
          const position = ownerSentence(s, owner?.id);
          const people = s.members.filter((m) => !m.removed).length;
          const warnings: string[] = [];
          if (s.needsPayer.length > 0) warnings.push('Needs a payer');
          // A treasurer below zero paid from their own money; the balances already pay them back, so this is a note, not missing money.
          const extra = visiblePots(s).reduce((sum, { pot }) => sum + Math.max(0, -pot), 0);
          if (extra > 0) warnings.push(`Treasurer paid ${formatTaka(extra)} extra`);
          if (!s.addsUp) warnings.push('Balances do not add up');
          const dates = formatDateRange(tour.startDate, tour.endDate);
          const subtitle =
            position.kind === 'owe' && position.to
              ? `You owe ${position.to} · ${dates}`
              : position.kind === 'owe'
                ? `You owe ${formatTaka(position.amount)} · ${dates}`
              : position.kind === 'owed'
                ? `You are owed ${formatTaka(position.amount)} · ${dates}`
              : `${people} ${people === 1 ? 'person' : 'people'} · ${dates}`;
          const total = s.budget.spent;
          const money = total > 0 && s.due > 0 ? `Paid ${formatTaka(total - s.due)} of ${formatTaka(total)}` : null;
          const cost = { total, due: s.due, treasure: treasureLeft(s) };
          return { tour, balance, settled: s.settled, subtitle, money, cost, warnings, departure: service.firstDeparture(tour.id) };
        }),
      );
      setLoaded(true);
  }, [service]);
  // Reload whenever the screen regains focus (e.g. back from a tour).
  useFocusEffect(load);

  const total = rows.reduce((sum, r) => sum + r.balance, 0);
  // Across tours, the same cash book as each tour's page: what everything costs, what is paid, and what is still due to sellers.
  const money = {
    total: rows.reduce((sum, r) => sum + r.cost.total, 0),
    due: rows.reduce((sum, r) => sum + r.cost.due, 0),
  };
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
              {money.total > 0 ? (
                <>
                  <Figures
                    items={[
                      { label: 'Total cost', value: formatTaka(money.total) },
                      { label: 'Paid', value: formatTaka(money.total - money.due) },
                      { label: 'Due', value: formatTaka(money.due) },
                    ]}
                  />
                  <Text style={styles.across}>{sentence}</Text>
                </>
              ) : (
                <SummaryHeadline>{sentence}</SummaryHeadline>
              )}
            </SummaryPanel>
            <Text accessibilityRole="header" style={styles.section}>Your tours</Text>
            {rows.map(({ tour, settled, subtitle, money, cost, warnings, departure }) => (
              <View key={tour.id} style={[styles.card, styles.tourCard]}>
                <ListRow
                  title={tour.name}
                  subtitle={subtitle}
                  right={<TourFigure cost={cost} settled={settled} />}
                  detail={
                    <>
                      <Countdown tour={tour} departure={departure} />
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
  brand: { ...text.title, flex: 1, fontSize: fontSize.large, color: colors.surface },
  section: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.forest, paddingHorizontal: space.lg, paddingTop: space.xl, paddingBottom: space.sm },
  across: { fontFamily: fontFamily.semibold, fontSize: fontSize.callout, color: colors.onTeal },
  figure: { flexShrink: 1, textAlign: 'right', fontFamily: fontFamily.extrabold, fontSize: 15, color: colors.forest, fontVariant: ['tabular-nums'] },
  figureOver: { color: colors.owes },
  money: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.teal },
  backup: { marginTop: space.lg, marginHorizontal: space.lg },
  fabButton: { minHeight: 56, borderRadius: radius.card, elevation: 3 },
  // Same card as Overview's Packing row: rounded, outlined, clipped so the press ripple stays inside.
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.card, overflow: 'hidden' },
  tourCard: { marginHorizontal: space.lg, marginBottom: space.md },
  warning: { fontFamily: fontFamily.semibold, fontSize: fontSize.small, color: colors.owes },
  fab: { position: 'absolute', right: space.lg },
});
