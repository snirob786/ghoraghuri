import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ChevronLeft } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { categoryTotals } from '../../../../src/money/categories';
import { formatTaka } from '../../../../src/money/taka';
import { useTourService } from '../../../../src/providers/providers';
import type { TourSummary } from '../../../../src/services/tourService';
import { formatTourText, type TextMode } from '../../../../src/summary/format';
import { colors, fontFamily, minTap, radius, space, text } from '../../../../src/theme/tokens';
import { Button } from '../../../../src/ui/Button';
import { CategoryBar } from '../../../../src/ui/CategoryBar';
import { EmptyState } from '../../../../src/ui/EmptyState';
import { Icon } from '../../../../src/ui/Icon';
import { formatDateRange } from '../../../../src/ui/formatDate';
import { ListRow } from '../../../../src/ui/ListRow';
import { Money } from '../../../../src/ui/Money';
import { ShareBar } from '../../../../src/ui/ShareBar';

export default function Overview() {
  const router = useRouter();
  const service = useTourService();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [summary, setSummary] = useState<TourSummary | null>(null);
  const [name, setName] = useState('');

  useFocusEffect(
    useCallback(() => {
      setSummary(service.tourSummary(id));
      setName(service.getTour(id)?.name ?? '');
    }, [service, id]),
  );

  const getText = (mode: TextMode) => {
    const tour = service.getTour(id);
    return formatTourText(service.tourSummary(id), tour?.name ?? name, tour ? formatDateRange(tour.startDate, tour.endDate) : '', mode);
  };

  if (!summary) return <View style={styles.screen} />;

  const { members, expenses, balances, addsUp, pots, needsPayer, payments, settled, reopened } = summary;

  // Headers are hidden and iPhones have no back button, so the tour always offers a way out.
  const titleBlock = (
    <View style={styles.titleBlock}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back to tours"
        onPress={() => router.replace('/')}
        style={styles.back}
      >
        <Icon icon={ChevronLeft} color={colors.teal} />
        <Text style={styles.backText}>Tours</Text>
      </Pressable>
      <Text style={text.title}>{name}</Text>
    </View>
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

  if (expenses.length === 0) {
    return (
      <View style={styles.screen}>
        <View style={styles.emptyTitle}>{titleBlock}</View>
        <EmptyState title="No expenses yet" body="Add the first expense to see who owes whom.">
          <Button title="Add first expense" onPress={() => router.push(`/tour/${id}/expenses`)} />
        </EmptyState>
        <View style={styles.emptyLink}>{activityRow}</View>
      </View>
    );
  }

  const owner = members.find((m) => m.isOwner);
  const ownerBalance = owner ? (balances[owner.id] ?? 0) : 0;
  const payment = owner ? payments.find((p) => p.fromId === owner.id) : undefined;
  const receiver = payment && members.find((m) => m.id === payment.toId);
  let sentence: string;
  if (ownerBalance < 0) sentence = `You owe ${receiver ? `${receiver.name} ` : ''}${formatTaka(-ownerBalance)}`;
  else if (ownerBalance > 0) sentence = `You are owed ${formatTaka(ownerBalance)}`;
  else sentence = settled ? 'All settled' : 'You are even';

  const total = expenses.reduce((sum, e) => sum + e.amount, 0);
  const people = members.filter((m) => !m.removed).length;
  const each = people > 0 ? Math.round(total / people) : 0;
  const imbalance = Math.abs(Object.values(balances).reduce((sum, b) => sum + b, 0));
  const rows = members
    .filter((m) => !m.removed || (balances[m.id] ?? 0) !== 0)
    .sort((a, b) => Math.abs(balances[b.id] ?? 0) - Math.abs(balances[a.id] ?? 0));
  const potHolders = members.filter((m) => m.isPotHolder);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {titleBlock}
      <Text style={text.say}>{sentence}</Text>
      <View style={styles.actions}>
        <Button title="Settle up" style={styles.action} onPress={() => router.push(`/tour/${id}/settle`)} />
        <Button title="Record money in" variant="outline" style={styles.action} onPress={() => router.push(`/tour/${id}/money-in`)} />
      </View>
      <Text style={text.body}>{`Total ${formatTaka(total)} · ${formatTaka(each)} each`}</Text>
      <CategoryBar data={categoryTotals(expenses)} />

      {!addsUp && <Text accessibilityRole="alert" style={styles.banner}>{`Balances do not add up by ${formatTaka(imbalance)}`}</Text>}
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
            <Text style={text.body}>{m.isOwner ? 'You' : m.name}</Text>
            <Money value={balances[m.id] ?? 0} signed />
          </View>
        ))}
      </View>

      {potHolders.map((m) => {
        const pot = pots[m.id] ?? 0;
        return (
          <Text key={m.id} style={[text.small, pot < 0 && styles.short]}>
            {`${m.name}: ${pot < 0 ? `Pot is short ${formatTaka(-pot)}` : `Pot: ${formatTaka(pot)} left`}`}
          </Text>
        );
      })}

      <ShareBar getText={getText} />
      {activityRow}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { padding: space.lg, paddingBottom: space.xl, gap: space.md },
  titleBlock: { paddingTop: space.lg, gap: space.xs },
  emptyTitle: { paddingHorizontal: space.lg },
  back: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: minTap, paddingRight: space.md, gap: space.xs },
  backText: { fontFamily: fontFamily.bold, fontSize: 15, color: colors.teal },
  actions: { flexDirection: 'row', gap: space.sm },
  action: { flex: 1 },
  linkCard: { borderRadius: radius.card, overflow: 'hidden' },
  emptyLink: { paddingHorizontal: space.lg, paddingTop: space.lg },
  card: { backgroundColor: colors.surface, borderRadius: radius.card, paddingVertical: space.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: 10 },
  banner: { backgroundColor: colors.owesTint, borderRadius: radius.button, padding: space.md, fontFamily: fontFamily.semibold, color: colors.owes },
  bannerTitle: { fontFamily: fontFamily.extrabold, fontSize: 14, color: colors.owes },
  bannerText: { fontFamily: fontFamily.medium, fontSize: 13, color: colors.owes },
  notice: { backgroundColor: colors.warnTint, borderRadius: radius.button, padding: space.md, fontFamily: fontFamily.semibold, fontSize: 13, color: colors.forest },
  short: { color: colors.owes, fontFamily: fontFamily.semibold },
});
