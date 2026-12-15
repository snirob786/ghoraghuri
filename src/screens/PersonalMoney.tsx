import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { PiggyBank, ShoppingBag } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dayLabel } from '../features/expenses/dates';
import { asciiDigits, formatTaka, parseTaka, plainTaka } from '../money/taka';
import { useFocusEffect, useLocalSearchParams, useRouter } from '../navigation/router';
import { useTourService } from '../providers/providers';
import type { TourSummary } from '../services/tourService';
import { colors, fontFamily, fontSize, radius, space, text } from '../theme/tokens';
import { AddMenu, useAddButtonScroll } from '../ui/AddMenu';
import { Button } from '../ui/Button';
import { CategoryIcon } from '../ui/CategoryIcon';
import { FieldMessage } from '../ui/FieldMessage';
import { ListRow } from '../ui/ListRow';
import { Money } from '../ui/Money';
import { ScreenHeader } from '../ui/ScreenHeader';
import { Figures, SummaryHeadline, SummaryPanel } from '../ui/Summary';

/**
 * One person's own money on the tour, kept apart from the tour cost: what they brought for themselves, what they spent
 * from it, and each personal expense. Nothing here is split or touches the treasure.
 */
export default function PersonalMoney() {
  const { id, memberId } = useLocalSearchParams<{ id: string; memberId: string }>();
  const service = useTourService();
  const router = useRouter();
  const fab = useAddButtonScroll();
  const insets = useSafeAreaInsets();
  const [summary, setSummary] = useState<TourSummary | null>(null);
  const [fundText, setFundText] = useState<string | null>(null);
  const [fundError, setFundError] = useState('');

  const load = useCallback(() => setSummary(service.tourSummary(id)), [service, id]);
  useFocusEffect(load);

  if (!summary) return <View style={styles.screen} />;
  const member = summary.members.find((m) => m.id === memberId);
  if (!member) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Personal" onBack={() => router.back()} />
        <Text style={styles.missing}>This person is not on this tour.</Text>
      </View>
    );
  }

  const p = summary.personal[member.id] ?? { fund: 0, spent: 0, left: 0 };
  const expenses = summary.personalExpenses
    .filter((e) => e.personalOf === member.id)
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const whose = member.isOwner ? 'Your' : `${member.name}'s`;

  const openFund = () => {
    setFundError('');
    setFundText(member.personalFund > 0 ? plainTaka(member.personalFund) : '');
  };
  const saveFund = () => {
    const typed = fundText ?? '';
    const fund = /^[৳,\s0.]*$/.test(asciiDigits(typed)) ? 0 : parseTaka(typed);
    if (fund === null) return setFundError('Enter an amount in taka, like 1600.');
    try {
      service.setPersonalFund(id, member.id, fund);
      setFundText(null);
      load();
    } catch (e) {
      setFundError(e instanceof Error ? e.message : 'Could not save it. Please try again.');
    }
  };

  const headline =
    p.fund === 0
      ? p.spent > 0 ? `${formatTaka(p.spent)} spent personally` : 'No personal money set'
      : p.left < 0 ? `Over by ${formatTaka(-p.left)}` : `${formatTaka(p.left)} left`;

  return (
    <View style={styles.screen}>
      <ScreenHeader title={`${whose} personal money`} subtitle="Not split, never from the treasure" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingBottom: space.xl + insets.bottom + (member.removed ? 0 : 72) }} onScroll={fab.onScroll} scrollEventThrottle={32}>
        <SummaryPanel>
          <SummaryHeadline>{headline}</SummaryHeadline>
          <Figures
            items={[
              { label: 'Brought', value: formatTaka(p.fund) },
              { label: 'Spent', value: formatTaka(p.spent) },
              { label: 'Left', value: formatTaka(p.left) },
            ]}
          />
        </SummaryPanel>

        <Text accessibilityRole="header" style={styles.section}>Personal money for this tour</Text>
        <View style={styles.list}>
          {fundText !== null ? (
            <View style={styles.fundEditor}>
              <TextInput
                value={fundText}
                onChangeText={setFundText}
                accessibilityLabel={`Personal money of ${member.name}`}
                keyboardType="decimal-pad"
                autoFocus
                placeholder="0"
                placeholderTextColor={colors.grey}
                style={styles.fundInput}
              />
              <FieldMessage message={fundError} />
              <View style={styles.fundButtons}>
                <Button title="Cancel" variant="outline" style={styles.grow} onPress={() => setFundText(null)} />
                <Button title="Save" style={styles.grow} onPress={saveFund} />
              </View>
            </View>
          ) : (
            <ListRow
              title={p.fund > 0 ? `${formatTaka(p.fund)} brought` : 'Not set'}
              accessibilityLabel={`Personal money, ${p.fund > 0 ? formatTaka(p.fund) : 'not set'}, edit`}
              right={<Text style={styles.editLink}>Edit</Text>}
              onPress={openFund}
            />
          )}
        </View>

        <Text accessibilityRole="header" style={styles.section}>Personal expenses</Text>
        <View style={styles.list}>
          {expenses.length === 0 ? <Text style={styles.empty}>No personal expenses yet.</Text> : null}
          {expenses.map((e) => (
            <ListRow
              key={e.id}
              title={e.title}
              subtitle={dayLabel(e.date)}
              left={<CategoryIcon category={e.category} />}
              right={<Money value={e.amount} />}
              onPress={() => router.push(`/tour/${id}/expense-form?expenseId=${e.id}`)}
            />
          ))}
        </View>
      </ScrollView>
      {member.removed ? null : (
        <AddMenu
          compact={fab.compact}
          hidden={fab.hidden}
          accessibilityLabel={`Add personal for ${member.name}`}
          options={[
            {
              key: 'personal-expense', title: 'Personal expense', icon: ShoppingBag,
              where: `Paid from ${member.isOwner ? 'your' : `${member.name}'s`} personal money. Not split, never from the treasure.`,
              onPress: () => router.push(`/tour/${id}/expense-form?payerId=${member.id}&personal=1`),
            },
            {
              key: 'personal-money', title: 'Personal money', icon: PiggyBank,
              where: `How much ${member.isOwner ? 'you' : member.name} brought for personal spending on this tour.`,
              onPress: openFund,
            },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  missing: { ...text.body, padding: space.lg },
  section: {
    fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.forest,
    paddingHorizontal: space.lg, paddingTop: space.xl, paddingBottom: space.sm,
  },
  list: { backgroundColor: colors.surface, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line },
  empty: { ...text.small, padding: space.lg },
  fundEditor: { padding: space.md, gap: space.sm },
  fundInput: {
    ...text.body, minHeight: 48, borderWidth: 1, borderColor: colors.line, borderRadius: radius.button,
    paddingHorizontal: space.md, backgroundColor: colors.surface,
  },
  fundButtons: { flexDirection: 'row', gap: space.sm },
  grow: { flex: 1 },
  editLink: { fontFamily: fontFamily.bold, fontSize: fontSize.body, color: colors.teal },
});
