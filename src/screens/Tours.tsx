import { useFocusEffect, useRouter } from '../navigation/router';
import { CircleUserRound } from 'lucide-react-native';
import { useCallback, useState, useSyncExternalStore } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { currentUserId, subscribeUserId } from '../cloud/client';
import { cloudEnabled } from '../cloud/config';
import { formatTaka } from '../money/taka';
import type { Paisa, Tour } from '../money/types';
import { useSyncRunner, useTourService } from '../providers/providers';
import { ownerSentence, visiblePots } from '../summary/format';
import { colors, fontFamily, fontSize, inset, minTap, radius, space, text } from '../theme/tokens';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { Icon } from '../ui/Icon';
import { formatDate } from '../ui/formatDate';
import { Figures, SummaryHeadline, SummaryPanel } from '../ui/Summary';
import { ListRow } from '../ui/ListRow';
import { Logo } from '../ui/Logo';

interface TourRow {
  tour: Tour;
  balance: Paisa;
  settled: boolean;
  subtitle: string;
  money: string | null;
  budget: { total: Paisa; spent: Paisa; left: Paisa };
  warnings: string[];
}

/** The row's figure: what is left of the budget (or over it), else what has been spent. Nothing before any money. */
function TourFigure({ budget, settled }: { budget: TourRow['budget']; settled: boolean }) {
  const { total, spent, left } = budget;
  if (total > 0) {
    const over = left < 0;
    // Once settled, what is left has been handed back; at exactly zero it is just left.
    const unused = settled && left > 0;
    const word = over ? 'Over' : unused ? 'Unused' : 'Left';
    return (
      <Text accessibilityLabel={`Budget ${over ? 'over' : unused ? 'unused' : 'left'} ${formatTaka(Math.abs(left))}`} style={[styles.figure, over && styles.figureOver]}>
        {`${word} ${formatTaka(Math.abs(left))}`}
      </Text>
    );
  }
  if (spent > 0) return <Text accessibilityLabel={`Spent ${formatTaka(spent)}`} style={styles.figure}>{`Spent ${formatTaka(spent)}`}</Text>;
  return settled ? <Text style={styles.figure}>Settled</Text> : null;
}

export default function Tours() {
  const router = useRouter();
  const service = useTourService();
  const insets = useSafeAreaInsets();
  const [rows, setRows] = useState<TourRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const runner = useSyncRunner();
  const sync = useSyncExternalStore(runner.subscribe, runner.status);
  const signedIn = !!useSyncExternalStore(subscribeUserId, currentUserId);
  const [refreshing, setRefreshing] = useState(false);

  // `_runs` (syncs finished so far) only makes a finished sync count as a reason to reload.
  const load = useCallback((_runs?: number) => {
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
              : position.kind === 'owe'
                ? `You owe ${formatTaka(position.amount)} · ${formatDate(tour.startDate)}`
              : position.kind === 'owed'
                ? `You are owed ${formatTaka(position.amount)} · ${formatDate(tour.startDate)}`
              : `${people} ${people === 1 ? 'person' : 'people'} · ${formatDate(tour.startDate)}`;
          const { total: budget, spent } = s.budget;
          const money = budget > 0 ? `Spent ${formatTaka(spent)} of ${formatTaka(budget)}` : spent > 0 ? `Spent ${formatTaka(spent)}` : null;
          return { tour, balance, settled: s.settled, subtitle, money, budget: s.budget, warnings };
        }),
      );
      setLoaded(true);
  }, [service]);
  // Reload whenever the screen regains focus (e.g. back from a tour) and after each sync.
  const { runs } = sync;
  useFocusEffect(useCallback(() => load(runs), [load, runs]));
  const refresh = async () => {
    setRefreshing(true);
    await runner.runNow();
    setRefreshing(false);
  };
  const refreshControl = signedIn ? <RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[colors.teal]} /> : undefined;

  const total = rows.reduce((sum, r) => sum + r.balance, 0);
  // Across tours. Budget, spent and left cover the same trips (those with a budget) so they add up; spending on
  // trips without a budget is said separately. With no budget anywhere, spent is everything.
  const budgeted = rows.filter((r) => r.budget.total > 0);
  const money = {
    budget: budgeted.reduce((sum, r) => sum + r.budget.total, 0),
    spent: (budgeted.length > 0 ? budgeted : rows).reduce((sum, r) => sum + r.budget.spent, 0),
    left: budgeted.reduce((sum, r) => sum + r.budget.left, 0),
    unbudgeted: budgeted.length > 0 ? rows.filter((r) => r.budget.total === 0).reduce((sum, r) => sum + r.budget.spent, 0) : 0,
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
      {cloudEnabled ? (
        <ListRow
          title="How it works"
          subtitle="Sharing a trip with friends, in four steps"
          accessibilityLabel="How it works"
          onPress={() => router.push('/how-it-works')}
        />
      ) : null}
    </View>
  );
  const notes = (
    <>
      {!cloudEnabled ? <Text style={styles.note}>Cloud sign-in is not set up yet</Text> : null}
      {signedIn && sync.pending > 0 ? (
        <Text style={styles.note} accessibilityLiveRegion="polite">
          {sync.pending} {sync.pending === 1 ? 'change' : 'changes'} waiting to upload{sync.offline ? ' · offline' : ''}
        </Text>
      ) : null}
    </>
  );

  return (
    <View style={styles.screen}>
      <View testID="tours-header" style={[styles.header, { paddingTop: insets.top + space.md }]}>
        <Logo size={36} decorative />
        <Text accessibilityRole="header" style={styles.brand}>
          Ghoraghuri
        </Text>
        {cloudEnabled ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Account"
            onPress={() => router.push('/account')}
            android_ripple={{ color: colors.tealDeep, borderless: true }}
            style={({ pressed }) => [styles.account, pressed && styles.pressed]}
          >
            <Icon icon={CircleUserRound} size={26} color={colors.surface} />
          </Pressable>
        ) : null}
      </View>
      {!loaded ? null : rows.length === 0 ? (
        <ScrollView contentContainerStyle={styles.list} refreshControl={refreshControl}>
          <EmptyState title="No tours yet" body="Start a tour to split costs with your friends.">
            <Button title="New tour" onPress={() => router.push('/new-tour')} />
          </EmptyState>
          {backupRow}
          {notes}
        </ScrollView>
      ) : (
        <>
          <ScrollView contentContainerStyle={{ paddingBottom: inset.listBottom + insets.bottom }} refreshControl={refreshControl}>
            <SummaryPanel>
              {money.budget > 0 || money.spent > 0 ? (
                <>
                  <Figures
                    items={[
                      { label: 'Budget', value: money.budget > 0 ? formatTaka(money.budget) : 'Not set' },
                      { label: 'Spent', value: formatTaka(money.spent) },
                      ...(money.budget > 0 ? [{ label: money.left < 0 ? 'Over by' : 'Left', value: formatTaka(Math.abs(money.left)) }] : []),
                    ]}
                  />
                  {money.unbudgeted > 0 ? <Text style={styles.across}>{`Another ${formatTaka(money.unbudgeted)} spent on trips without a budget`}</Text> : null}
                  <Text style={styles.across}>{sentence}</Text>
                </>
              ) : (
                <SummaryHeadline>{sentence}</SummaryHeadline>
              )}
            </SummaryPanel>
            <Text accessibilityRole="header" style={styles.section}>Your tours</Text>
            {rows.map(({ tour, settled, subtitle, money, budget, warnings }) => (
              <View key={tour.id} style={styles.card}>
                <ListRow
                  title={tour.name}
                  subtitle={subtitle}
                  right={<TourFigure budget={budget} settled={settled} />}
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
            <View style={styles.notes}>{notes}</View>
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
  account: { minWidth: minTap, minHeight: minTap, alignItems: 'center', justifyContent: 'center', marginRight: -space.md },
  pressed: { opacity: 0.85 },
  note: { fontFamily: fontFamily.medium, fontSize: fontSize.label, color: colors.muted, paddingHorizontal: space.lg },
  notes: { paddingTop: space.md, gap: space.xs },
  section: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.forest, paddingHorizontal: space.lg, paddingTop: space.xl, paddingBottom: space.sm },
  across: { fontFamily: fontFamily.semibold, fontSize: fontSize.callout, color: colors.onTeal },
  figure: { flexShrink: 1, textAlign: 'right', fontFamily: fontFamily.extrabold, fontSize: 15, color: colors.forest, fontVariant: ['tabular-nums'] },
  figureOver: { color: colors.owes },
  money: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.teal },
  backup: { marginTop: space.xl },
  fabButton: { minHeight: 56, borderRadius: radius.card, elevation: 3 },
  card: { backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.line },
  warning: { fontFamily: fontFamily.semibold, fontSize: fontSize.small, color: colors.owes },
  fab: { position: 'absolute', right: space.lg },
});
