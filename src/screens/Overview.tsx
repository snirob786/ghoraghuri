import { useFocusEffect, useLocalSearchParams, useRouter } from '../navigation/router';
import { useCallback, useState } from 'react';
import { Check, ChevronRight } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { categoryTotals } from '../money/categories';
import { paidBy as paidByExpense } from '../money/payments';
import { formatTaka } from '../money/taka';
import { useTourService } from '../providers/providers';
import type { TourSummary } from '../services/tourService';
import {
  balanceWords,
  formatTourText,
  isEmptyTour,
  ownerSentence,
  paymentLine,
  perPersonFigure,
  personalMoneyText,
  visiblePots,
  type TextMode,
} from '../summary/format';
import { colors, fontFamily, fontSize, inset, radius, space, text } from '../theme/tokens';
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
import { BudgetSummary, OwnerPosition, SummaryPanel } from '../ui/Summary';

/** Summary first (position, budget, what is left), then the next payments and anything wrong, then the details. Put-in and personal money live on the person page. */
export default function Overview() {
  const router = useRouter();
  const service = useTourService();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [summary, setSummary] = useState<TourSummary | null>(null);
  const [name, setName] = useState('');
  const [dates, setDates] = useState('');
  const [waiting, setWaiting] = useState<{ count: number; runsMoney: boolean }>({ count: 0, runsMoney: false });

  useFocusEffect(
    useCallback(() => {
      const tour = service.getTour(id);
      setSummary(service.tourSummary(id));
      setName(tour?.name ?? '');
      setDates(tour ? formatDateRange(tour.startDate, tour.endDate) : '');
      const access = service.access(id);
      const w = access.cloud ? service.waitingEntries(id) : { expenses: [], transfers: [] };
      setWaiting({ count: w.expenses.length + w.transfers.length, runsMoney: access.runsMoney });
    }, [service, id]),
  );

  const getText = (mode: TextMode) => {
    const tour = service.getTour(id);
    return formatTourText(service.tourSummary(id), tour?.name ?? name, tour ? formatDateRange(tour.startDate, tour.endDate) : '', mode);
  };

  if (!summary) return <View style={styles.screen} />;

  const { members, expenses, balances, due, addsUp, needsPayer, reopened, budget, settled, payments, contributed, personal } = summary;
  const active = members.filter((m) => !m.removed);
  const owner = members.find((m) => m.isOwner);
  const subtitle = [dates, `${active.length} ${active.length === 1 ? 'person' : 'people'}`].filter(Boolean).join(' · ');
  const empty = isEmptyTour(summary);
  const added = active.filter((m) => !m.isOwner).length;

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

  const total = expenses.reduce((sum, e) => sum + e.amount, 0);
  const { each } = perPersonFigure(summary);
  const imbalance = Math.abs(Object.values(balances).reduce((sum, b) => sum + b, 0) + due);
  const rows = members
    .filter((m) => !m.removed || (balances[m.id] ?? 0) !== 0)
    .sort((a, b) => Math.abs(balances[b.id] ?? 0) - Math.abs(balances[a.id] ?? 0));
  const shareOf = (memberId: string) => expenses.reduce((sum, e) => sum + (e.shares[memberId] ?? 0), 0);
  const paidBy = (memberId: string) => expenses.reduce((sum, e) => sum + paidByExpense(e, memberId), 0);

  return (
    <View style={styles.screen}>
      {/* Headers are hidden and iPhones have no back button, so the tour always offers a way out. */}
      <ScreenHeader title={name} subtitle={subtitle} onBack={() => router.replace('/')} backLabel="Back to tours" backText="Tours"
        right={<Button title="Edit" accessibilityLabel="Edit tour" variant="onTeal" onPress={() => router.push(`/tour/${id}/edit`)} />}
      />
      <ScrollView style={styles.screen} contentContainerStyle={!empty && styles.roomForButton}>
        <SummaryPanel>
          <BudgetSummary budget={budget} settled={settled} due={due} />
          {empty ? null : (
            <OwnerPosition
              sentence={ownerSentence(summary, owner?.id)}
              onOpen={owner ? () => router.push(`/tour/${id}/person?memberId=${owner.id}`) : undefined}
            />
          )}
        </SummaryPanel>
        {/* Entries a member logged count nowhere until approved, so this comes before any figure below. */}
        {waiting.count > 0 ? (
          <View style={styles.waiting}>
            <ListRow
              title="Waiting for treasurer"
              subtitle={waiting.runsMoney
                ? `${waiting.count} ${waiting.count === 1 ? 'entry needs' : 'entries need'} your approval`
                : `${waiting.count} of your ${waiting.count === 1 ? 'entries is' : 'entries are'} not counted yet`}
              accessibilityLabel="Waiting for treasurer"
              onPress={() => router.push(`/tour/${id}/waiting`)}
            />
          </View>
        ) : null}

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
              <Button title="Add budget" accessibilityLabel="Add to tour budget" variant="outline" style={styles.action} onPress={openMoneyIn} />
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
            ) : !settled && (!addsUp || needsPayer.length > 0) ? (
              // Without a payment preview the books need attention; Settle explains what, so keep it one tap away.
              <View style={styles.actions}>
                <Button title="Settle up" variant="teal" onPress={openSettle} />
              </View>
            ) : null}
            <View style={styles.actions}>
              <Button title="Add budget" accessibilityLabel="Add to tour budget" variant="quiet" onPress={openMoneyIn} />
            </View>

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
              {visiblePots(summary).map(({ member: m, pot }) => (
                <Text key={m.id} style={pot < 0 ? styles.banner : styles.holding}>
                  {`${m.name}: ${pot < 0 ? `Treasurer is short ${formatTaka(-pot)}` : `Treasurer is holding ${formatTaka(pot)}`}`}
                </Text>
              ))}
            </View>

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
                        `paid ${formatTaka(paidBy(m.id))}`,
                        `share ${formatTaka(shareOf(m.id))}`,
                        (contributed[m.id] ?? 0) > 0 && `put in ${formatTaka(contributed[m.id])}`,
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
                      <Text style={text.small}>{`paid ${formatTaka(paidBy(m.id))} · share ${formatTaka(shareOf(m.id))}`}</Text>
                    </View>
                    <Money value={balances[m.id] ?? 0} signed settled={settled} />
                    <Icon icon={ChevronRight} color={colors.muted} />
                  </Pressable>
                );
              })}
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
        <View style={styles.fab}>
          <Button title="+ Expense" accessibilityLabel="Add expense" style={styles.fabButton} onPress={openExpenseForm} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  roomForButton: { paddingBottom: inset.listBottom },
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
  holding: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.muted },
  section: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.forest, paddingHorizontal: space.lg, paddingTop: space.xl, paddingBottom: space.sm },
  list: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.card, marginHorizontal: space.lg, overflow: 'hidden' },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  grow: { flex: 1, minWidth: 96, gap: 2 },
  share: { paddingHorizontal: space.lg, gap: space.sm },
  waiting: { borderBottomWidth: 1, borderBottomColor: colors.line },
  log: { marginTop: space.xl, borderTopWidth: 1, borderTopColor: colors.line },
  fab: { position: 'absolute', right: space.lg, bottom: space.lg },
  fabButton: { minHeight: 56, borderRadius: radius.card, elevation: 3 },
});
