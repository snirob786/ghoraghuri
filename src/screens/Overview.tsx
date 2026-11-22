import { useFocusEffect, useLocalSearchParams, useRouter } from '../navigation/router';
import { useCallback, useState } from 'react';
import { Check, ChevronRight } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { categoryTotals } from '../money/categories';
import { formatTaka } from '../money/taka';
import { useTourService } from '../providers/providers';
import type { TourSummary } from '../services/tourService';
import {
  balanceWords,
  formatTourText,
  isEmptyTour,
  ownerSentence,
  ownerSentenceText,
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
import { BudgetSummary, SummaryHeadline, SummaryPanel } from '../ui/Summary';

/** Summary first (position, budget, spent, left, your own money), then anything wrong, then the details. */
export default function Overview() {
  const router = useRouter();
  const service = useTourService();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [summary, setSummary] = useState<TourSummary | null>(null);
  const [name, setName] = useState('');
  const [dates, setDates] = useState('');

  useFocusEffect(
    useCallback(() => {
      const tour = service.getTour(id);
      setSummary(service.tourSummary(id));
      setName(tour?.name ?? '');
      setDates(tour ? formatDateRange(tour.startDate, tour.endDate) : '');
    }, [service, id]),
  );

  const getText = (mode: TextMode) => {
    const tour = service.getTour(id);
    return formatTourText(service.tourSummary(id), tour?.name ?? name, tour ? formatDateRange(tour.startDate, tour.endDate) : '', mode);
  };

  if (!summary) return <View style={styles.screen} />;

  const { members, expenses, balances, addsUp, needsPayer, reopened, budget, settled, contributed, personal } = summary;
  const active = members.filter((m) => !m.removed);
  const owner = members.find((m) => m.isOwner);
  const subtitle = [dates, `${active.length} ${active.length === 1 ? 'person' : 'people'}`].filter(Boolean).join(' · ');
  const empty = isEmptyTour(summary);
  const added = active.filter((m) => !m.isOwner).length;
  const ownPutIn = owner ? (contributed[owner.id] ?? 0) : 0;
  const ownPersonal = owner ? personal[owner.id] : undefined;
  const hasOwnPersonal = !!ownPersonal && (ownPersonal.fund > 0 || ownPersonal.spent > 0);

  const openMoneyIn = () => router.push(`/tour/${id}/money-in`);
  const openExpenseForm = () => router.push(`/tour/${id}/expense-form`);
  const openPeople = () => router.push(`/tour/${id}/people`);

  const total = expenses.reduce((sum, e) => sum + e.amount, 0);
  const { each } = perPersonFigure(summary);
  const imbalance = Math.abs(Object.values(balances).reduce((sum, b) => sum + b, 0));
  const rows = members
    .filter((m) => !m.removed || (balances[m.id] ?? 0) !== 0)
    .sort((a, b) => Math.abs(balances[b.id] ?? 0) - Math.abs(balances[a.id] ?? 0));
  const paidBy = (memberId: string) => expenses.filter((e) => e.payerId === memberId).reduce((sum, e) => sum + e.amount, 0);

  return (
    <View style={styles.screen}>
      {/* Headers are hidden and iPhones have no back button, so the tour always offers a way out. */}
      <ScreenHeader title={name} subtitle={subtitle} onBack={() => router.replace('/')} backLabel="Back to tours" backText="Tours"
        right={<Button title="Edit" accessibilityLabel="Edit tour" variant="onTeal" onPress={() => router.push(`/tour/${id}/edit`)} />}
      />
      <ScrollView style={styles.screen} contentContainerStyle={!empty && styles.roomForButton}>
        <SummaryPanel>
          {empty ? null : <SummaryHeadline>{ownerSentenceText(ownerSentence(summary, owner?.id))}</SummaryHeadline>}
          <BudgetSummary budget={budget} settled={settled} />
          {ownPutIn > 0 || hasOwnPersonal ? (
            <View style={styles.yours}>
              {ownPutIn > 0 ? <OwnLine label="You put in" value={formatTaka(ownPutIn)} /> : null}
              {ownPersonal && hasOwnPersonal ? (
                <OwnLine
                  label={ownPersonal.fund === 0 ? 'Personal spent' : ownPersonal.left < 0 ? 'Personal money over by' : 'Your personal money left'}
                  value={formatTaka(ownPersonal.fund === 0 ? ownPersonal.spent : Math.abs(ownPersonal.left))}
                />
              ) : null}
            </View>
          ) : null}
        </SummaryPanel>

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
            <View style={styles.actions}>
              <Button title="Add budget" accessibilityLabel="Add to tour budget" variant="outline" style={styles.action} onPress={openMoneyIn} />
              <Button title="Settle up" variant="teal" style={styles.action} onPress={() => router.push(`/tour/${id}/settle`)} />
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

            <Text accessibilityRole="header" style={styles.section}>Expense summary</Text>
            <View style={styles.breakdown}>
              <Text style={text.body}>{each !== null ? `Total ${formatTaka(total)} · ${formatTaka(each)} each` : `Total ${formatTaka(total)}`}</Text>
              <CategoryBar data={categoryTotals(expenses)} />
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
                      <Text style={text.small}>{`paid ${formatTaka(paidBy(m.id))}`}</Text>
                      {(contributed[m.id] ?? 0) > 0 ? <Text style={text.small}>{`put in ${formatTaka(contributed[m.id])}`}</Text> : null}
                      {own ? <Text style={text.small}>{own}</Text> : null}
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

function OwnLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.ownLine}>
      <Text style={styles.ownLabel}>{label}</Text>
      <Text style={styles.ownValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  roomForButton: { paddingBottom: inset.listBottom },
  yours: { borderTopWidth: 1, borderTopColor: colors.tealDeep, paddingTop: space.md, gap: space.sm },
  ownLine: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
  ownLabel: { flexShrink: 1, fontFamily: fontFamily.medium, fontSize: fontSize.callout, color: colors.onTeal },
  ownValue: { fontFamily: fontFamily.extrabold, fontSize: fontSize.callout, color: colors.surface },
  start: { padding: space.lg, paddingTop: space.xl, gap: space.md },
  startTitle: { ...text.say, fontSize: fontSize.large },
  startBody: { fontFamily: fontFamily.medium, fontSize: fontSize.body, lineHeight: 22, color: colors.muted },
  progress: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  progressMark: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center' },
  progressText: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.forest },
  row: { flexDirection: 'row', gap: space.sm },
  actions: { flexDirection: 'row', gap: space.sm, padding: space.lg },
  action: { flex: 1, paddingHorizontal: space.sm },
  alerts: { paddingHorizontal: space.lg, gap: space.sm },
  banner: { backgroundColor: colors.owesTint, borderRadius: radius.button, padding: space.md, fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.owes },
  bannerTitle: { fontFamily: fontFamily.extrabold, fontSize: fontSize.callout, color: colors.owes },
  bannerText: { fontFamily: fontFamily.medium, fontSize: fontSize.label, color: colors.owes },
  notice: { backgroundColor: colors.warnTint, borderRadius: radius.button, padding: space.md, fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.forest },
  holding: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.muted },
  section: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.forest, paddingHorizontal: space.lg, paddingTop: space.xl, paddingBottom: space.sm },
  breakdown: { backgroundColor: colors.surface, padding: space.lg, gap: space.md, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line },
  list: { backgroundColor: colors.surface, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  grow: { flex: 1, minWidth: 96, gap: 2 },
  share: { paddingHorizontal: space.lg, gap: space.sm },
  log: { marginTop: space.xl, borderTopWidth: 1, borderTopColor: colors.line },
  fab: { position: 'absolute', right: space.lg, bottom: space.lg },
  fabButton: { minHeight: 56, borderRadius: radius.card, elevation: 3 },
});
