import { useFocusEffect, useLocalSearchParams, useRouter } from '../navigation/router';
import { useCallback, useState } from 'react';
import { Check } from 'lucide-react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { categoryTotals } from '../money/categories';
import { formatTaka } from '../money/taka';
import { useTourService } from '../providers/providers';
import type { TourSummary } from '../services/tourService';
import {
  formatTourText,
  isEmptyTour,
  ownerSentence,
  ownerSentenceText,
  perPersonFigure,
  visiblePots,
  type TextMode,
} from '../summary/format';
import { colors, fontFamily, fontSize, inset, radius, space, text } from '../theme/tokens';
import { Button } from '../ui/Button';
import { CategoryBar } from '../ui/CategoryBar';
import { Icon } from '../ui/Icon';
import { formatDateRange } from '../ui/formatDate';
import { ListRow } from '../ui/ListRow';
import { Money } from '../ui/Money';
import { ScreenHeader } from '../ui/ScreenHeader';
import { ShareBar } from '../ui/ShareBar';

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

  const { members, expenses, balances, addsUp, needsPayer, reopened } = summary;
  const people = members.filter((m) => !m.removed).length;
  const subtitle = [dates, `${people} ${people === 1 ? 'person' : 'people'}`].filter(Boolean).join(' · ');

  // Headers are hidden and iPhones have no back button, so the tour always offers a way out.
  const titleBlock = (
    <ScreenHeader
      title={name}
      subtitle={subtitle}
      onBack={() => router.replace('/')}
      backLabel="Back to tours"
      backText="Tours"
    />
  );

  const activityRow = (
    <View style={styles.linkCard}>
      <ListRow
        title="Activity log"
        subtitle="See every change, newest first"
        accessibilityLabel="Activity log"
        onPress={() => router.push(`/tour/${id}/activity`)}
      />
    </View>
  );

  const openMoneyIn = () => router.push(`/tour/${id}/money-in`);
  const openExpenseForm = () => router.push(`/tour/${id}/expense-form`);

  // Empty only when nothing has happened: money handed to the treasurer already makes balances.
  if (isEmptyTour(summary)) {
    const added = members.filter((m) => !m.removed && !m.isOwner).length;
    const needPeople = added === 0;
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        {titleBlock}
        <View style={styles.next}>
          <Text accessibilityRole="header" style={text.say}>
            {needPeople ? 'Who is coming along?' : 'Add your first expense'}
          </Text>
          <Text style={styles.nextBody}>
            {needPeople
              ? 'Add your friends first, then record what you spend to see who owes whom.'
              : `${added} ${added === 1 ? 'friend is' : 'friends are'} in. Record what you spend to see who owes whom.`}
          </Text>
          <View style={styles.stepper}>
            <Dot done={added > 0} label="People" detail={`${added} added`} />
            <View style={styles.stepLine} />
            <Dot done={false} label="Expense" />
            <View style={styles.stepLine} />
            <Dot done={false} label="Budget" />
          </View>
          <Button
            title={needPeople ? 'Add people' : 'Add first expense'}
            onPress={needPeople ? () => router.push(`/tour/${id}/people`) : openExpenseForm}
          />
          <View style={styles.actions}>
            <Button
              title={needPeople ? 'Add first expense' : 'Add people'}
              variant="outline"
              style={styles.action}
              onPress={needPeople ? openExpenseForm : () => router.push(`/tour/${id}/people`)}
            />
            <Button title="Add budget" accessibilityLabel="Add to tour budget" variant="outline" style={styles.action} onPress={openMoneyIn} />
          </View>
        </View>
        {activityRow}
      </ScrollView>
    );
  }

  const sentence = ownerSentenceText(ownerSentence(summary, members.find((m) => m.isOwner)?.id));
  const total = expenses.reduce((sum, e) => sum + e.amount, 0);
  const { each } = perPersonFigure(summary);
  const imbalance = Math.abs(Object.values(balances).reduce((sum, b) => sum + b, 0));
  const rows = members
    .filter((m) => !m.removed || (balances[m.id] ?? 0) !== 0)
    .sort((a, b) => Math.abs(balances[b.id] ?? 0) - Math.abs(balances[a.id] ?? 0));
  const paidBy = (memberId: string) => expenses.filter((e) => e.payerId === memberId).reduce((sum, e) => sum + e.amount, 0);

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.screen} contentContainerStyle={[styles.content, styles.roomForButton]}>
        {titleBlock}
        <Text style={text.say}>{sentence}</Text>
        <View style={styles.actions}>
          <Button title="Settle up" style={styles.action} onPress={() => router.push(`/tour/${id}/settle`)} />
          <Button title="Add budget" variant="outline" accessibilityLabel="Add to tour budget" style={styles.action} onPress={openMoneyIn} />
        </View>
        <Text style={text.body}>{each !== null ? `Total ${formatTaka(total)} · ${formatTaka(each)} each` : `Total ${formatTaka(total)}`}</Text>
        <CategoryBar data={categoryTotals(expenses)} />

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

        <View style={styles.card}>
          {rows.map((m) => (
            <View key={m.id} style={styles.row}>
              <View style={styles.grow}>
                <Text style={text.body}>{m.isOwner ? 'You' : m.name}</Text>
                <Text style={text.small}>{`paid ${formatTaka(paidBy(m.id))}`}</Text>
              </View>
              <Money value={balances[m.id] ?? 0} signed />
            </View>
          ))}
        </View>

        {summary.budget.total > 0 ? <Ledger budget={summary.budget} givers={members.filter((m) => (summary.contributed[m.id] ?? 0) > 0).map((m) => ({ id: m.id, name: m.name, amount: summary.contributed[m.id] }))} /> : null}

        {visiblePots(summary).map(({ member: m, pot }) => (
          <Text key={m.id} style={pot < 0 ? styles.shortBanner : text.small}>
            {`${m.name}: ${pot < 0 ? `Treasurer is short ${formatTaka(-pot)}` : `Treasurer has ${formatTaka(pot)} left`}`}
          </Text>
        ))}

        {members.filter((m) => !m.removed && (summary.personal[m.id]?.fund > 0 || summary.personal[m.id]?.spent > 0)).map((m) => (
          <Text key={m.id} style={text.small}>
            {`${m.isOwner ? 'Your' : `${m.name}'s`} personal money: ${formatTaka(summary.personal[m.id].left)} left of ${formatTaka(summary.personal[m.id].fund)}`}
          </Text>
        ))}

        <ShareBar getText={getText} />
        {activityRow}
      </ScrollView>
      <View style={styles.fab}>
        <Button title="+ Expense" accessibilityLabel="Add expense" onPress={openExpenseForm} />
      </View>
    </View>
  );
}

/** One stop on the getting-started line: a check when done, an empty ring otherwise, always with its word. */
function Dot({ done, label, detail }: { done: boolean; label: string; detail?: string }) {
  return (
    <View accessible accessibilityLabel={`${label}${done ? ', done' : ''}${detail ? `, ${detail}` : ''}`} style={styles.dot}>
      <View style={[styles.stepMark, done && styles.stepMarkDone]}>{done ? <Icon icon={Check} size={16} color={colors.surface} /> : null}</View>
      <Text style={styles.dotLabel}>{label}</Text>
      {detail ? <Text style={text.small}>{detail}</Text> : null}
    </View>
  );
}

/** What the tour has to spend: money added, what shared expenses used, what is left (red when overspent). */
function Ledger({ budget, givers }: { budget: TourSummary['budget']; givers: { id: string; name: string; amount: number }[] }) {
  const over = budget.left < 0;
  return (
    <View style={styles.card} accessibilityLabel="Tour budget">
      <View style={styles.row}>
        <Text style={text.body}>Budget</Text>
        <Money value={budget.total} />
      </View>
      <View style={styles.row}>
        <Text style={text.body}>Spent</Text>
        <Money value={budget.spent} />
      </View>
      <View style={[styles.row, styles.ledgerLeft]}>
        <Text style={styles.leftLabel}>{over ? 'Over budget by' : 'Left'}</Text>
        <Money value={budget.left} style={[styles.leftValue, over && { color: colors.owes }]} />
      </View>
      {givers.length > 0 ? (
        <View style={styles.putIn}>
          <Text style={styles.putInTitle}>Put in by</Text>
          {givers.map((g) => (
            <View key={g.id} style={styles.putInRow}>
              <Text style={text.body}>{g.name}</Text>
              <Money value={g.amount} />
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { padding: space.lg, paddingTop: 0, paddingBottom: space.xl, gap: space.md },
  roomForButton: { paddingBottom: inset.listBottom },
  fab: { position: 'absolute', right: space.lg, bottom: space.lg },
  actions: { flexDirection: 'row', gap: space.sm },
  action: { flex: 1 },
  linkCard: { borderRadius: radius.card, overflow: 'hidden' },
  next: { backgroundColor: colors.tealTint, borderRadius: radius.card, padding: space.lg, gap: space.md },
  nextBody: { fontFamily: fontFamily.medium, fontSize: fontSize.body, lineHeight: 22, color: colors.forest },
  stepper: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: space.xs },
  stepLine: { flex: 1, height: 2, marginTop: 11, backgroundColor: colors.lightTeal, marginHorizontal: space.xs },
  dot: { alignItems: 'center', gap: 2, minWidth: 64 },
  dotLabel: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.forest },
  stepMark: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.teal,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepMarkDone: { backgroundColor: colors.teal },
  ledgerLeft: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, marginTop: space.xs, paddingTop: space.md },
  leftLabel: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.forest },
  leftValue: { fontSize: 20 },
  putIn: { marginTop: space.sm, paddingTop: space.md, paddingBottom: space.xs, backgroundColor: colors.tealTint, borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card, gap: space.xs, marginBottom: -space.sm },
  putInTitle: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.teal, paddingHorizontal: space.lg },
  putInRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: space.xs },
  pressed: { opacity: 0.85 },
  grow: { flex: 1, gap: 2 },
  card: { backgroundColor: colors.surface, borderRadius: radius.card, paddingVertical: space.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: 10 },
  banner: { backgroundColor: colors.owesTint, borderRadius: radius.button, padding: space.md, fontFamily: fontFamily.semibold, color: colors.owes },
  bannerTitle: { fontFamily: fontFamily.extrabold, fontSize: fontSize.callout, color: colors.owes },
  bannerText: { fontFamily: fontFamily.medium, fontSize: fontSize.label, color: colors.owes },
  notice: { backgroundColor: colors.warnTint, borderRadius: radius.button, padding: space.md, fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.forest },
  shortBanner: {
    backgroundColor: colors.owesTint,
    borderRadius: radius.button,
    padding: space.md,
    fontFamily: fontFamily.semibold,
    fontSize: fontSize.label,
    color: colors.owes,
  },
});
