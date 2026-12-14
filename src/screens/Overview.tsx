import { useFocusEffect, useLocalSearchParams, useRouter } from '../navigation/router';
import { useCallback, useState } from 'react';
import { BookOpen, Check, ChevronRight, Clock, HandCoins, Receipt, ShoppingBag, UserPlus, Wallet } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { JourneyCard } from '../features/tourClock/JourneyCard';
import { categoryTotals } from '../money/categories';
import { paidFromOf } from '../money/balances';
import { paymentsOf } from '../money/payments';
import { formatTaka } from '../money/taka';
import type { Tour } from '../money/types';
import { useTourService } from '../providers/providers';
import { useSnackbar } from '../providers/snackbar';
import type { TourSummary } from '../services/tourService';
import {
  formatTourText,
  isEmptyTour,
  paymentLine,
  perPersonFigure,
  type TextMode,
} from '../summary/format';
import { colors, fontFamily, fontSize, inset, radius, space, text } from '../theme/tokens';
import { AddMenu } from '../ui/AddMenu';
import { ChartCard, DailyChart, GistLink, GistSummary, PeopleChart } from '../ui/Gist';
import { buildLedger, spendingByDay } from '../summary/ledger';
import { Button } from '../ui/Button';
import { CategoryBar } from '../ui/CategoryBar';
import { Icon } from '../ui/Icon';
import { formatDateRange } from '../ui/formatDate';
import { ListRow } from '../ui/ListRow';
import { ripple, withPressed } from '../ui/press';
import { ScreenHeader } from '../ui/ScreenHeader';
import { ShareBar } from '../ui/ShareBar';
import { SummaryPanel } from '../ui/Summary';

/**
 * The tour at a glance: the treasure with জমা and খরচ, the next payments and anything wrong, four doors into the money
 * (treasure, advances, dues, balance sheet), then charts of who paid what, spending by day and by category. The
 * details live one tap away; put-in and personal money live on the person page.
 */
export default function Overview() {
  const router = useRouter();
  const service = useTourService();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [summary, setSummary] = useState<TourSummary | null>(null);
  const [name, setName] = useState('');
  const [dates, setDates] = useState('');
  const [journey, setJourney] = useState<Tour | null>(null);
  const [packing, setPacking] = useState({ packed: 0, total: 0 });
  const snackbar = useSnackbar();
  // Once content slides under the header, the header lifts and the expense button folds to a plus.
  const [scrolled, setScrolled] = useState(false);
  // Asks first when marking the tour not started would turn spending from the treasure back into advances.
  const [confirmNotStarted, setConfirmNotStarted] = useState(false);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => setScrolled(e.nativeEvent.contentOffset.y > 4);

  useFocusEffect(
    useCallback(() => {
      const tour = service.getTour(id);
      setSummary(service.tourSummary(id));
      setName(tour?.name ?? '');
      setDates(tour ? formatDateRange(tour.startDate, tour.endDate) : '');
      setJourney(tour ?? null);
      const items = service.packingList(id);
      setPacking({ packed: items.filter((i) => i.packed).length, total: items.length });
      // An Undo left on screen would act on a tour that is no longer showing.
      return snackbar.dismissAction;
    }, [service, id, snackbar]),
  );

  const getText = (mode: TextMode) => {
    const tour = service.getTour(id);
    return formatTourText(service.tourSummary(id), tour?.name ?? name, tour ? formatDateRange(tour.startDate, tour.endDate) : '', mode);
  };

  /** Runs a journey change and shows the tour as it now stands. */
  const change = (run: () => void) => {
    try {
      run();
    } catch (e) {
      console.error(e);
      snackbar.show('Could not save that. Nothing was changed. Please try again.');
    }
    setJourney(service.getTour(id) ?? null);
  };
  const notStarted = () => {
    setConfirmNotStarted(false);
    const { startedAt, stoppedAt } = service.getTour(id) ?? {};
    change(() => service.markNotStarted(id));
    if (startedAt) snackbar.show('Marked as not started', { label: 'Undo', onPress: () => change(() => service.restoreJourney(id, startedAt, stoppedAt ?? null)) });
  };

  if (!summary) return <View style={styles.screen} />;

  const { members, expenses, balances, due, addsUp, needsPayer, reopened, budget, settled, payments, contributed, advances } = summary;
  const active = members.filter((m) => !m.removed);
  const owner = members.find((m) => m.isOwner);
  const subtitle = [dates, `${active.length} ${active.length === 1 ? 'person' : 'people'}`].filter(Boolean).join(' · ');
  const empty = isEmptyTour(summary);
  const added = active.filter((m) => !m.isOwner).length;
  const packingLine = packing.total ? `${packing.packed} of ${packing.total} packed` : 'Your own list of things to bring';

  const openMoneyIn = () => router.push(`/tour/${id}/money-in`);
  const openExpenseForm = () => router.push(`/tour/${id}/expense-form`);
  const openPeople = () => router.push(`/tour/${id}/people`);
  const openSettle = () => router.push(`/tour/${id}/settle`);
  const openExpenses = () => router.push(`/tour/${id}/expenses?category=&at=${Date.now()}`);
  // `at` makes a repeat tap on the same category count as a new request for the Expenses tab.
  const openCategory = (category: string) => router.push(`/tour/${id}/expenses?category=${encodeURIComponent(category)}&at=${Date.now()}`);
  // The owner's own payments come first: those are the ones they act on.
  const involvesOwner = (p: { fromId: string; toId: string }) => p.fromId === owner?.id || p.toId === owner?.id;
  const nextPayments = !settled && addsUp ? [...payments].sort((a, b) => Number(involvesOwner(b)) - Number(involvesOwner(a))) : [];
  // Without a payment preview the books need attention and Settle up is the one teal action.
  const settleFallback = !settled && nextPayments.length === 0 && (!addsUp || needsPayer.length > 0);

  const total = expenses.reduce((sum, e) => sum + e.amount, 0);
  const { each } = perPersonFigure(summary);
  const imbalance = Math.abs(Object.values(balances).reduce((sum, b) => sum + b, 0) + due);
  const rows = members
    .filter((m) => !m.removed || (balances[m.id] ?? 0) !== 0)
    .sort((a, b) => Math.abs(balances[b.id] ?? 0) - Math.abs(balances[a.id] ?? 0));
  const shareOf = (memberId: string) => expenses.reduce((sum, e) => sum + (e.shares[memberId] ?? 0), 0);
  // What someone has put toward the tour: what they paid sellers themselves plus what they handed into the treasure.
  const paidOf = (memberId: string) => (advances[memberId] ?? 0) + (contributed[memberId] ?? 0);
  // The tour's balance sheet: money in and out, the treasure's cash, advances and dues all come from here.
  const ledger = buildLedger(summary);
  const days = spendingByDay(ledger);
  const openLedger = (view: 'all' | 'treasure' | 'advances' | 'due') => router.push(`/tour/${id}/ledger?view=${view}`);
  // Treasurer payments that are from the treasure only because the tour started (nobody chose): they flip if it un-starts.
  const holderIds = new Set(members.filter((m) => m.isPotHolder).map((m) => m.id));
  const flipsToAdvance = summary.treasureSince === null ? 0 : expenses.reduce(
    (sum, e) => sum + paymentsOf(e)
      .filter((p) => holderIds.has(p.payerId) && paidFromOf(p, true, summary.treasureSince, summary.enteredBeforeStart.includes(e.id)) === 'tour' && !p.from)
      .reduce((a, p) => a + p.amount, 0),
    0,
  );

  return (
    <View style={styles.screen}>
      {/* Headers are hidden and iPhones have no back button, so the tour always offers a way out. */}
      <ScreenHeader title={name} subtitle={subtitle} onBack={() => router.replace('/')} backLabel="Back to tours" backText="Tours"
        right={<Button title="Edit" accessibilityLabel="Edit tour" variant="onTeal" onPress={() => router.push(`/tour/${id}/edit`)} />}
        raised={scrolled}
      />
      <ScrollView
        testID="overview-scroll"
        style={styles.screen}
        contentContainerStyle={!empty && styles.roomForButton}
        onScroll={onScroll}
        scrollEventThrottle={32}
      >
        {/* The tour's cash book: the balance leads (the treasure, or what is due when it is empty), then advance in, paid, due and total cost. The owner's own position lives in the Balances list. */}
        <SummaryPanel>
          <GistSummary
            cash={ledger.cash}
            moneyIn={ledger.in}
            moneyOut={ledger.out}
            cost={budget.spent}
            due={due}
            onTreasure={() => openLedger('treasure')}
            onSheet={() => openLedger('all')}
          />
        </SummaryPanel>
        {journey ? (
          <JourneyCard
            tour={journey}
            departure={service.firstDeparture(id)}
            onStart={() => change(() => service.startNow(id))}
            onStop={() => change(() => service.stopTour(id))}
            onResume={() => change(() => service.resumeTour(id))}
            onNotStarted={() => (flipsToAdvance > 0 ? setConfirmNotStarted(true) : notStarted())}
          />
        ) : null}
        {confirmNotStarted ? (
          <View style={styles.confirmCard} accessibilityLiveRegion="polite">
            <Text style={text.body}>
              {`${formatTaka(flipsToAdvance)} paid from the treasure since the start will count as the treasurer's own advances again, and the treasure goes up by that much.`}
            </Text>
            <View style={styles.confirmButtons}>
              <Button title="Keep started" variant="outline" style={styles.grow} onPress={() => setConfirmNotStarted(false)} />
              <Button title="Mark not started" variant="teal" style={styles.grow} onPress={notStarted} />
            </View>
          </View>
        ) : null}
        <View style={styles.packing}>
          <ListRow
            title="Packing list"
            subtitle={packingLine}
            accessibilityLabel={`Packing list, ${packingLine}`}
            right={<Icon icon={ChevronRight} color={colors.muted} />}
            onPress={() => router.push(`/tour/${id}/packing`)}
          />
        </View>
        {empty ? (
          <View style={styles.start}>
            <Text accessibilityRole="header" style={styles.startTitle}>
              {added === 0 ? 'Who is coming along?' : 'Add your first expense'}
            </Text>
            <Text style={styles.startBody}>
              {added === 0
                ? 'Add your friends first, then record what you spend to see who owes whom.'
                : `${added} ${added === 1 ? 'friend is' : 'friends are'} in. Record what you spend to see who owes whom.`}
            </Text>
            <View style={styles.progress}>
              {added > 0 ? (
                <View style={styles.progressMark}>
                  <Icon icon={Check} size={16} color={colors.surface} />
                </View>
              ) : null}
              <Text style={styles.progressText}>{`${added} added`}</Text>
            </View>
            <Button
              title={added === 0 ? 'Add people' : 'Add first expense'}
              onPress={added === 0 ? openPeople : openExpenseForm}
            />
            <View style={styles.row}>
              <Button
                title={added === 0 ? 'Add first expense' : 'Add people'}
                variant="outline"
                style={styles.action}
                onPress={added === 0 ? openExpenseForm : openPeople}
              />
              <Button title="Add to treasure" variant="outline" style={styles.action} onPress={openMoneyIn} />
            </View>
          </View>
        ) : (
          <>
            {nextPayments.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Settle up"
                accessibilityValue={{ text: nextPayments.map((p) => paymentLine(p, members)).join(', ') }}
                onPress={openSettle}
                android_ripple={ripple}
                style={withPressed(styles.card, styles.settleCard)}
              >
                <View style={styles.cardHead}>
                  <Text style={styles.cardTitle}>Settle up</Text>
                  <Icon icon={ChevronRight} color={colors.muted} />
                </View>
                {nextPayments.slice(0, 2).map((p) => (
                  <Text key={`${p.fromId}-${p.toId}`} style={text.body}>{paymentLine(p, members)}</Text>
                ))}
                {nextPayments.length > 2 ? <Text style={text.small}>{`+${nextPayments.length - 2} more`}</Text> : null}
              </Pressable>
            ) : settleFallback ? (
              // Without a payment preview the books need attention; Settle explains what, so keep it one tap away.
              <View style={styles.actions}>
                <Button title="Settle up" variant="teal" onPress={openSettle} />
              </View>
            ) : null}
            <View style={styles.alerts}>
              <View accessibilityLiveRegion="polite">
                {!addsUp && <Text accessibilityRole="alert" style={styles.banner}>{`Balances do not add up by ${formatTaka(imbalance)}`}</Text>}
              </View>
              {needsPayer.length > 0 && (
                <View style={styles.banner}>
                  <Text style={styles.bannerTitle}>Needs a payer</Text>
                  <Text style={styles.bannerText}>{needsPayer.map((e) => e.title).join(', ')}</Text>
                </View>
              )}
              {reopened && (
                <Text style={styles.notice}>Payments were recorded, but balances changed. A few payments are needed again.</Text>
              )}
            </View>

            {/* The gist: four doors into the money, then three charts. Details live one tap away. */}
            <View style={styles.links}>
              <GistLink
                icon={Wallet}
                title="Treasure"
                value={`${ledger.cash < 0 ? '−' : ''}${formatTaka(Math.abs(ledger.cash))}`}
                caption={`${formatTaka(ledger.treasureIn)} handed in · ${formatTaka(ledger.treasureOut)} paid out`}
                tone={ledger.cash < 0 ? 'due' : 'plain'}
                onPress={() => openLedger('treasure')}
              />
              <GistLink
                icon={HandCoins}
                title="Advances"
                value={formatTaka(ledger.advances)}
                caption="Paid to sellers directly"
                onPress={() => openLedger('advances')}
              />
              <GistLink
                icon={Clock}
                title="Still due"
                value={formatTaka(due)}
                caption={ledger.dues.length === 0 ? 'Every seller is paid' : `${ledger.dues.length} ${ledger.dues.length === 1 ? 'booking' : 'bookings'} to pay`}
                tone={due > 0 ? 'due' : 'plain'}
                onPress={() => openLedger('due')}
              />
              <GistLink
                icon={BookOpen}
                title="Balance sheet"
                value={`${formatTaka(ledger.in)} / ${formatTaka(ledger.out)}`}
                caption="জমা and খরচ, in order"
                accessibilityLabel={`Balance sheet, money in ${formatTaka(ledger.in)}, money out ${formatTaka(ledger.out)}`}
                onPress={() => openLedger('all')}
              />
            </View>

            <ChartCard title="Paid and cost by person" caption="Tap a name for their history">
              <PeopleChart
                people={rows.map((m) => ({
                  id: m.id,
                  name: m.name,
                  label: m.isOwner ? 'You' : m.name,
                  paid: paidOf(m.id),
                  cost: shareOf(m.id),
                  balance: balances[m.id] ?? 0,
                }))}
                settled={settled}
                onOpen={(memberId) => router.push(`/tour/${id}/person?memberId=${memberId}`)}
              />
            </ChartCard>

            {days.length > 0 ? (
              <ChartCard title="Spending by day" caption={`Paid to sellers · ${formatTaka(ledger.out)} in all`}>
                <DailyChart days={days} startDay={summary.treasureSince} />
              </ChartCard>
            ) : null}

            <ChartCard
              title="By category"
              caption={each !== null ? `Total ${formatTaka(total)} · ${formatTaka(each)} each` : `Total ${formatTaka(total)}`}
              onPress={openExpenses}
            >
              <CategoryBar data={categoryTotals(expenses)} onSelect={openCategory} />
            </ChartCard>

            <Text accessibilityRole="header" style={styles.section}>Send to the group</Text>
            <View style={styles.share}>
              <Text style={text.small}>Tour totals and expenses only. No one's individual figures are sent.</Text>
              <ShareBar getText={getText} onShareImage={() => router.push(`/tour/${id}/share-image`)} />
            </View>
          </>
        )}

        <View style={styles.log}>
          <ListRow
            title="Activity log"
            subtitle="See every change, newest first"
            accessibilityLabel="Activity log"
            onPress={() => router.push(`/tour/${id}/activity`)}
          />
        </View>
      </ScrollView>
      {empty ? null : (
        <AddMenu
          compact={scrolled}
          options={[
            {
              key: 'expense', title: 'Shared expense', icon: Receipt,
              where: 'A tour cost split between everyone. During the tour the treasurer pays it from the treasure.',
              onPress: openExpenseForm,
            },
            {
              key: 'treasure', title: 'Add to treasure', icon: HandCoins,
              where: 'Cash someone hands the treasurer. Goes into the treasure and counts toward their share.',
              onPress: openMoneyIn,
            },
            {
              key: 'personal', title: 'Personal expense', icon: ShoppingBag,
              where: "Paid from someone's personal money. Not split, never from the treasure.",
              onPress: () => router.push(`/tour/${id}/expense-form?personal=1${owner ? `&payerId=${owner.id}` : ''}`),
            },
            { key: 'person', title: 'Add person', icon: UserPlus, where: 'Someone joining the tour.', onPress: openPeople },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginHorizontal: space.lg },
  paidCost: { fontFamily: fontFamily.bold, fontSize: fontSize.callout, color: colors.forest },
  totalRow: { backgroundColor: colors.sand },
  totalTitle: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.forest },
  confirmCard: {
    marginHorizontal: space.lg, marginTop: space.sm, padding: space.md, gap: space.sm,
    backgroundColor: colors.surface, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line,
  },
  confirmButtons: { flexDirection: 'row', gap: space.sm },
  dueTotal: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.owes },
  dueRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48, paddingVertical: space.xs },
  dueAmounts: { alignItems: 'flex-end' },
  dueLeft: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.owes },
  screen: { flex: 1, backgroundColor: colors.sand },
  roomForButton: { paddingBottom: inset.listBottom },
  packing: { marginHorizontal: space.lg, marginTop: space.lg, borderWidth: 1, borderColor: colors.line, borderRadius: radius.card, overflow: 'hidden' },
  start: { padding: space.lg, paddingTop: space.xl, gap: space.md },
  startTitle: { ...text.say, fontSize: fontSize.large },
  startBody: { fontFamily: fontFamily.medium, fontSize: fontSize.body, lineHeight: 22, color: colors.muted },
  progress: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  progressMark: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center' },
  progressText: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.forest },
  row: { flexDirection: 'row', gap: space.sm },
  actions: { alignItems: 'flex-end', paddingHorizontal: space.lg },
  card: { marginHorizontal: space.lg, marginTop: space.lg, backgroundColor: colors.surface, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line, padding: space.lg, gap: space.sm, overflow: 'hidden' },
  settleCard: { borderColor: colors.teal },
  cardTap: { gap: space.xs },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.forest },
  action: { flex: 1, paddingHorizontal: space.sm },
  alerts: { paddingHorizontal: space.lg, gap: space.sm },
  banner: { backgroundColor: colors.owesTint, borderRadius: radius.button, padding: space.md, fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.owes },
  bannerTitle: { fontFamily: fontFamily.extrabold, fontSize: fontSize.callout, color: colors.owes },
  bannerText: { fontFamily: fontFamily.medium, fontSize: fontSize.label, color: colors.owes },
  notice: { backgroundColor: colors.warnTint, borderRadius: radius.button, padding: space.md, fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.forest },
  shortBlock: { gap: space.xs },
  holding: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.muted },
  short: { backgroundColor: colors.owesTint, borderRadius: radius.button, paddingHorizontal: space.md, paddingVertical: space.sm, fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.owes },
  moneyHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  moneyIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.tealTint, alignItems: 'center', justifyContent: 'center' },
  section: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.forest, paddingHorizontal: space.lg, paddingTop: space.xl, paddingBottom: space.sm },
  list: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.card, marginHorizontal: space.lg, overflow: 'hidden' },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  grow: { flex: 1, minWidth: 96, gap: 2 },
  share: { paddingHorizontal: space.lg, gap: space.sm },
  log: { marginTop: space.xl, borderTopWidth: 1, borderTopColor: colors.line },
});
