import { useFocusEffect, useLocalSearchParams, useRouter } from '../navigation/router';
import { useCallback, useState } from 'react';
import { Check, ChevronRight, HandCoins, Receipt, ShoppingBag, UserPlus, Wallet } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { JourneyCard } from '../features/tourClock/JourneyCard';
import { categoryTotals } from '../money/categories';
import { paidFromOf } from '../money/balances';
import { dueOf, paymentsOf } from '../money/payments';
import { formatTaka } from '../money/taka';
import type { Tour } from '../money/types';
import { useTourService } from '../providers/providers';
import { useSnackbar } from '../providers/snackbar';
import type { TourSummary } from '../services/tourService';
import {
  balanceWords,
  formatTourText,
  isEmptyTour,
  paymentLine,
  perPersonFigure,
  personalMoneyText,
  tourMoney,
  visiblePots,
  type TextMode,
} from '../summary/format';
import { colors, fontFamily, fontSize, inset, radius, space, text } from '../theme/tokens';
import { AddMenu } from '../ui/AddMenu';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { CategoryBar } from '../ui/CategoryBar';
import { Icon } from '../ui/Icon';
import { formatDateRange } from '../ui/formatDate';
import { ListRow } from '../ui/ListRow';
import { ripple, withPressed } from '../ui/press';
import { Money } from '../ui/Money';
import { ScreenHeader } from '../ui/ScreenHeader';
import { ShareBar } from '../ui/ShareBar';
import { CostSummary, SummaryPanel } from '../ui/Summary';

/** Summary first (tour balance, then the cash-book rows), then the next payments and anything wrong, then the details. Put-in and personal money live on the person page. */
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

  const { members, expenses, balances, due, addsUp, needsPayer, reopened, budget, settled, payments, contributed, personal, advances, treasureSpent, pots } = summary;
  const active = members.filter((m) => !m.removed);
  const owner = members.find((m) => m.isOwner);
  const subtitle = [dates, `${active.length} ${active.length === 1 ? 'person' : 'people'}`].filter(Boolean).join(' · ');
  const empty = isEmptyTour(summary);
  const added = active.filter((m) => !m.isOwner).length;
  const packingLine = packing.total ? `${packing.packed} of ${packing.total} packed` : 'Your own list of things to bring';
  const givers = Object.values(contributed).filter((v) => v > 0).length;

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
  // Settle-up payments between people (not money into the treasure) move balances too.
  const paidBack = (memberId: string) =>
    summary.transfers.reduce((sum, t) => sum + (t.kind === 'payment' && t.fromId === memberId && t.toId !== memberId ? t.amount : 0), 0);
  const gotBack = (memberId: string) =>
    summary.transfers.reduce((sum, t) => sum + (t.kind === 'payment' && t.toId === memberId && t.fromId !== memberId ? t.amount : 0), 0);
  /**
   * Each row adds up on screen. Anyone: advance + into treasure (+ paid back - got back) - share = balance. A treasurer
   * also holds the treasure: the cash they keep for everyone counts against them, so their line ends "holds ৳X".
   * (For a treasurer, settle-up payments move through the treasure and so sit inside "holds".)
   */
  // What someone has put toward the tour: what they paid sellers themselves plus what they handed into the treasure.
  const paidOf = (memberId: string) => (advances[memberId] ?? 0) + (contributed[memberId] ?? 0);
  // The first line: their total paid against their cost (their share of the tour's shared expenses).
  const paidCostLine = (memberId: string) => `Paid ${formatTaka(paidOf(memberId))} · Cost ${formatTaka(shareOf(memberId))}`;
  // The second line: where the paid figure comes from, and what else moves the balance.
  const moneyLine = (memberId: string) => {
    const holds = pots[memberId];
    const isHolder = holds !== undefined;
    return [
      `advance ${formatTaka(advances[memberId] ?? 0)}`,
      `into treasure ${formatTaka(contributed[memberId] ?? 0)}`,
      !isHolder && paidBack(memberId) > 0 && `paid back ${formatTaka(paidBack(memberId))}`,
      !isHolder && gotBack(memberId) > 0 && `got back ${formatTaka(gotBack(memberId))}`,
      isHolder && holds !== 0 && (holds > 0 ? `holds ${formatTaka(holds)}` : `treasure short ${formatTaka(-holds)}`),
    ].filter(Boolean).join(' · ');
  };
  // Bookings with money still owed to the seller, biggest first.
  const dues = expenses.map((e) => ({ e, left: dueOf(e) })).filter((d) => d.left > 0).sort((a, b) => b.left - a.left);
  const advancesTotal = Object.values(advances).reduce((sum, v) => sum + v, 0);
  // The whole group: everything put in, and the shared cost. The gap is the treasure's cash less what is still due.
  const everyonePaid = advancesTotal + budget.total;
  const everyoneCost = members.reduce((sum, m) => sum + shareOf(m.id), 0);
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
          <CostSummary
            treasure={tourMoney(summary)}
            treasureIn={budget.total}
            treasureSpent={treasureSpent}
            advances={advancesTotal}
            spent={budget.spent}
            due={due}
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

            <View style={styles.card}>
              <View style={styles.moneyHead}>
                <View style={styles.moneyIcon}>
                  <Icon icon={Wallet} size={20} color={colors.teal} />
                </View>
                <View style={styles.grow}>
                  <Text accessibilityRole="header" style={styles.cardTitle}>Treasure</Text>
                  <Text style={text.small}>
                    {givers > 0
                      ? `From ${givers} ${givers === 1 ? 'person' : 'people'} · ${formatTaka(budget.total)} in · ${formatTaka(treasureSpent)} spent`
                      : 'Friends hand cash to the treasurer, who pays from it during the tour.'}
                  </Text>
                </View>
              </View>
              {visiblePots(summary).map(({ member: m, pot }) =>
                pot < 0 ? (
                  <View key={m.id} style={styles.shortBlock}>
                    <Text style={styles.short}>{`Treasurer ${m.name} paid ${formatTaka(-pot)} more than the treasure held`}</Text>
                    <Text style={text.small}>Record every amount friends hand over with Add to treasure. If a payment came from their own pocket, choose Advance on that expense.</Text>
                  </View>
                ) : (
                  <Text key={m.id} style={styles.holding}>{`Treasurer ${m.name} holds ${formatTaka(pot)}`}</Text>
                ),
              )}
              <Button title="Add to treasure" variant={settleFallback ? 'outline' : 'teal'} onPress={openMoneyIn} />
            </View>

            {dues.length > 0 ? (
              <View style={styles.card}>
                <View style={styles.cardHead}>
                  <Text accessibilityRole="header" style={styles.cardTitle}>Still due</Text>
                  <Text style={styles.dueTotal}>{formatTaka(due)}</Text>
                </View>
                {dues.map(({ e, left }) => (
                  <Pressable
                    key={e.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${e.title}, ${formatTaka(left)} due of ${formatTaka(e.amount)}`}
                    onPress={() => router.push(`/tour/${id}/expense-form?expenseId=${e.id}`)}
                    android_ripple={ripple}
                    style={withPressed(styles.dueRow)}
                  >
                    <Text style={[text.body, styles.grow]} numberOfLines={2}>{e.title}</Text>
                    <View style={styles.dueAmounts}>
                      <Text style={styles.dueLeft}>{formatTaka(left)}</Text>
                      <Text style={text.small}>{`of ${formatTaka(e.amount)}`}</Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            ) : null}

            <View style={styles.card}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="View all expenses"
                accessibilityValue={{ text: each !== null ? `Total ${formatTaka(total)}, ${formatTaka(each)} each` : `Total ${formatTaka(total)}` }}
                onPress={openExpenses}
                android_ripple={ripple}
                style={withPressed(styles.cardTap)}
              >
                <View style={styles.cardHead}>
                  <Text style={styles.cardTitle}>Expense summary</Text>
                  <Icon icon={ChevronRight} color={colors.muted} />
                </View>
                <Text style={text.body}>{each !== null ? `Total ${formatTaka(total)} · ${formatTaka(each)} each` : `Total ${formatTaka(total)}`}</Text>
              </Pressable>
              <CategoryBar data={categoryTotals(expenses)} onSelect={openCategory} />
            </View>

            <Text accessibilityRole="header" style={styles.section}>Balances</Text>
            <View style={styles.list}>
              {rows.map((m, i) => {
                const own = personalMoneyText(personal[m.id]);
                return (
                  <Pressable
                    key={m.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${m.name} details`}
                    accessibilityValue={{
                      text: [
                        balanceWords(balances[m.id] ?? 0, settled),
                        paidCostLine(m.id).replace(/ · /g, ', '),
                        moneyLine(m.id).replace(/ · /g, ', '),
                        own,
                      ].filter(Boolean).join(', '),
                    }}
                    onPress={() => router.push(`/tour/${id}/person?memberId=${m.id}`)}
                    android_ripple={ripple}
                    style={withPressed(styles.person, i > 0 && styles.divider)}
                  >
                    <Avatar id={m.id} name={m.name} />
                    <View style={styles.grow}>
                      <Text style={text.body}>{m.isOwner ? 'You' : m.name}</Text>
                      <Text style={styles.paidCost}>{paidCostLine(m.id)}</Text>
                      <Text style={text.small}>{moneyLine(m.id)}</Text>
                    </View>
                    <Money value={balances[m.id] ?? 0} signed settled={settled} />
                    <Icon icon={ChevronRight} color={colors.muted} />
                  </Pressable>
                );
              })}
              {rows.length > 0 ? (
                <View accessible accessibilityLabel={`Everyone, paid ${formatTaka(everyonePaid)}, cost ${formatTaka(everyoneCost)}`} style={[styles.person, styles.divider, styles.totalRow]}>
                  <View style={styles.grow}>
                    <Text style={styles.totalTitle}>Everyone</Text>
                    <Text style={styles.paidCost}>{`Paid ${formatTaka(everyonePaid)} · Cost ${formatTaka(everyoneCost)}`}</Text>
                    <Text style={text.small}>
                      {`advances ${formatTaka(advancesTotal)} · into treasure ${formatTaka(budget.total)}. Paid − cost = treasure ${formatTaka(tourMoney(summary))} − still due ${formatTaka(due)}`}
                    </Text>
                  </View>
                </View>
              ) : null}
            </View>

            <Text accessibilityRole="header" style={styles.section}>Send to the group</Text>
            <View style={styles.share}>
              <Text style={text.small}>Tour totals and expenses only. No one's individual figures are sent.</Text>
              <ShareBar getText={getText} />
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
