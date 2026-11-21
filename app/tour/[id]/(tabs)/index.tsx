import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Check } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { categoryTotals } from '../../../../src/money/categories';
import { formatTaka } from '../../../../src/money/taka';
import { useTourService } from '../../../../src/providers/providers';
import type { TourSummary } from '../../../../src/services/tourService';
import {
  formatTourText,
  isEmptyTour,
  ownerSentence,
  ownerSentenceText,
  perPersonFigure,
  visiblePots,
  type TextMode,
} from '../../../../src/summary/format';
import { colors, fontFamily, fontSize, inset, minTap, radius, space, text } from '../../../../src/theme/tokens';
import { Button } from '../../../../src/ui/Button';
import { CategoryBar } from '../../../../src/ui/CategoryBar';
import { EmptyState } from '../../../../src/ui/EmptyState';
import { Icon } from '../../../../src/ui/Icon';
import { formatDateRange } from '../../../../src/ui/formatDate';
import { ListRow } from '../../../../src/ui/ListRow';
import { Money } from '../../../../src/ui/Money';
import { ScreenHeader } from '../../../../src/ui/ScreenHeader';
import { ShareBar } from '../../../../src/ui/ShareBar';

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

  // Empty only when nothing has happened: money handed to the pot holder already makes balances.
  if (isEmptyTour(summary)) {
    const added = members.filter((m) => !m.removed && !m.isOwner).length;
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        {titleBlock}
        <EmptyState title="No expenses or money yet" body="Three quick steps to see who owes whom." />
        <View style={styles.checklist}>
          <Step
            title="1. Add people"
            detail={`${added} added`}
            done={added > 0}
            label="Add people"
            onPress={() => router.push(`/tour/${id}/people`)}
          />
          <Step title="2. Add first expense" label="Add first expense" onPress={openExpenseForm} />
          <Step title="3. Record money in (optional)" label="Record money in" onPress={openMoneyIn} />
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
          <Button title="Record money in" variant="outline" style={styles.action} onPress={openMoneyIn} />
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

        {visiblePots(summary).map(({ member: m, pot }) => (
          <Text key={m.id} style={pot < 0 ? styles.shortBanner : text.small}>
            {`${m.name}: ${pot < 0 ? `Pot is short ${formatTaka(-pot)}` : `Pot: ${formatTaka(pot)} left`}`}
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

type StepProps = { title: string; detail?: string; done?: boolean; label: string; onPress: () => void };

/** One line of the new-tour checklist; a done step carries a check mark and says "done", not colour alone. */
function Step({ title, detail, done = false, label, onPress }: StepProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityValue={done ? { text: 'done' } : undefined}
      onPress={onPress}
      android_ripple={{ color: colors.ripple }}
      style={({ pressed }) => [styles.step, pressed && styles.pressed]}
    >
      <View style={[styles.stepMark, done && styles.stepMarkDone]}>
        {done ? <Icon icon={Check} size={16} color={colors.surface} /> : null}
      </View>
      <View style={styles.grow}>
        <Text style={text.body}>{title}</Text>
        {detail ? <Text style={text.small}>{detail}</Text> : null}
      </View>
    </Pressable>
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
  checklist: { backgroundColor: colors.surface, borderRadius: radius.card, overflow: 'hidden' },
  step: {
    minHeight: minTap,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  stepMark: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepMarkDone: { backgroundColor: colors.teal },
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
