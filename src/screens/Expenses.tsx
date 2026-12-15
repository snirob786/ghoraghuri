import { useFocusEffect, useLocalSearchParams, useRouter } from '../navigation/router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { DEFAULT_CATEGORIES } from '../money/categories';
import { formatTaka } from '../money/taka';
import type { Expense, ExpensePayment } from '../money/types';
import { useTourService } from '../providers/providers';
import { dayLabel } from '../features/expenses/dates';
import { paymentLine } from '../features/expenses/paymentLine';
import { Receipt, ShoppingBag } from 'lucide-react-native';
import { AddMenu, useAddButtonScroll } from '../ui/AddMenu';
import { paidFromOf } from '../money/balances';
import { dueOf } from '../money/payments';
import type { TourSummary } from '../services/tourService';
import { colors, fontFamily, fontSize, inset, space, text } from '../theme/tokens';
import { Button } from '../ui/Button';
import { CategoryIcon } from '../ui/CategoryIcon';
import { Chip } from '../ui/Chip';
import { EmptyState } from '../ui/EmptyState';
import { extraLine } from '../ui/extraLine';
import { ListRow } from '../ui/ListRow';
import { Money } from '../ui/Money';
import { ScreenHeader } from '../ui/ScreenHeader';
import { Figures, SummaryPanel } from '../ui/Summary';

const MAX_CHIPS = 4; // including "All"

type Loaded = { summary: TourSummary; edited: Set<string>; tourName: string; photoCount: Map<string, number> };

function orderedCategories(expenses: Expense[]): string[] {
  const used = new Set(expenses.map((e) => e.category));
  const known = DEFAULT_CATEGORIES.filter((c) => used.has(c));
  const extra = [...used].filter((c) => !DEFAULT_CATEGORIES.includes(c)).sort();
  return [...known, ...extra];
}

function groupByDay(expenses: Expense[]): { date: string; items: Expense[] }[] {
  const sorted = [...expenses].sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
  const groups: { date: string; items: Expense[] }[] = [];
  for (const e of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.date === e.date) last.items.push(e);
    else groups.push({ date: e.date, items: [e] });
  }
  return groups;
}

export default function Expenses() {
  const router = useRouter();
  const fab = useAddButtonScroll();
  const service = useTourService();
  const { id, category, at } = useLocalSearchParams<{ id: string; category?: string; at?: string }>();
  const [data, setData] = useState<Loaded | null>(null);
  const [filter, setFilter] = useState<string | null>(category ? category : null);
  // Tour costs (shared, from the treasure or advances) apart from personal spending; works with the category chips.
  const [kind, setKind] = useState<'all' | 'tour' | 'personal'>('all');
  const [showMore, setShowMore] = useState(false);

  useFocusEffect(
    useCallback(() => {
      const edited = new Set(
        service
          .listActivity(id)
          .filter((a) => a.entityType === 'expense' && a.action === 'edit')
          .map((a) => a.entityId),
      );
      const photoCount = new Map<string, number>();
      for (const a of service.tourPhotos(id)) photoCount.set(a.ownerId, (photoCount.get(a.ownerId) ?? 0) + 1);
      setData({ summary: service.tourSummary(id), edited, tourName: service.getTour(id)?.name ?? '', photoCount });
    }, [service, id]),
  );

  // The Overview opens this tab with `at` set: a category filters the list, an empty one shows everything.
  useEffect(() => {
    if (at !== undefined) setFilter(category ? category : null);
  }, [category, at]);

  if (!data) return <View style={styles.screen} />;

  const { summary, edited, tourName, photoCount } = data;
  const header = <ScreenHeader eyebrow={tourName} title="Expenses" />;
  const goToForm = (expenseId?: string) =>
    router.push(`/tour/${id}/expense-form${expenseId ? `?expenseId=${expenseId}` : ''}`);

  // Personal expenses sit in the same list, tagged, but never count toward the tour.
  const all = [...summary.expenses, ...summary.personalExpenses].sort((a, b) => a.date.localeCompare(b.date));

  if (all.length === 0) {
    return (
      <View style={styles.screen}>
        {header}
        <EmptyState title="No expenses yet" body="Add the first expense to see who owes whom.">
          <Button title="Add first expense" onPress={() => goToForm()} />
        </EmptyState>
      </View>
    );
  }

  const categories = orderedCategories(all);
  const active = filter !== null && categories.includes(filter) ? filter : null;
  const expanded = showMore || (active !== null && categories.indexOf(active) >= MAX_CHIPS - 1);
  const visibleCats = expanded ? categories : categories.slice(0, MAX_CHIPS - 1);
  const hiddenCount = categories.length - visibleCats.length;
  // The phone's owner reads their own payments as "You paid".
  const names = new Map(summary.members.map((m) => [m.id, m.isOwner ? 'You' : m.name]));
  // Only a treasurer's payment has a source worth saying; anyone else simply paid.
  const holders = new Set(summary.members.filter((m) => m.isPotHolder).map((m) => m.id));
  const early = new Set(summary.enteredBeforeStart);
  const sourceFor = (e: Expense) => (p: ExpensePayment) =>
    holders.has(p.payerId) ? paidFromOf(p, true, summary.treasureSince, early.has(e.id)) : null;
  const personalTotal = summary.personalExpenses.reduce((sum, e) => sum + e.amount, 0);
  const ofKind = kind === 'all' ? all : all.filter((e) => (kind === 'personal' ? e.personalOf !== null : e.personalOf === null));
  const shown = active ? ofKind.filter((e) => e.category === active) : ofKind;
  const emptyText = kind === 'personal' ? 'No personal expenses' : kind === 'tour' ? 'No tour expenses' : 'No expenses';

  return (
    <View style={styles.screen}>
      {header}
      <ScrollView contentContainerStyle={styles.content} onScroll={fab.onScroll} scrollEventThrottle={32}>
        <SummaryPanel>
          <Figures
            items={[
              { label: 'Tour spending', value: formatTaka(summary.budget.spent) },
              { label: 'Personal spending', value: formatTaka(personalTotal) },
            ]}
          />
        </SummaryPanel>
        <View style={styles.chips}>
          <Chip label="Tour + personal" accessibilityLabel="Show tour and personal expenses" selected={kind === 'all'} onPress={() => setKind('all')} />
          <Chip label="Tour" accessibilityLabel="Show tour expenses only" selected={kind === 'tour'} onPress={() => setKind('tour')} />
          <Chip label="Personal" accessibilityLabel="Show personal expenses only" selected={kind === 'personal'} onPress={() => setKind('personal')} />
        </View>
        <View style={styles.chips}>
          <Chip label="All" accessibilityLabel="Show all expenses" selected={active === null} onPress={() => setFilter(null)} />
          {visibleCats.map((c) => (
            <Chip key={c} label={c} accessibilityLabel={`Show ${c}`} selected={active === c} onPress={() => setFilter(c)} />
          ))}
          {hiddenCount > 0 ? (
            <Chip label="More" accessibilityLabel="More categories" onPress={() => setShowMore(true)} />
          ) : null}
        </View>

        {shown.length === 0 ? (
          <Text style={[text.small, styles.emptyFilter]}>{`${emptyText}${active ? ` in ${active}` : ''}`}</Text>
        ) : null}
        {groupByDay(shown).map((group) => (
          <View key={group.date} style={styles.group}>
            <Text style={styles.header}>{dayLabel(group.date)}</Text>
            <View style={styles.card}>
              {group.items.map((e) => (
                <ListRow
                  key={e.id}
                  title={e.title}
                  left={<CategoryIcon category={e.category} />}
                  subtitle={
                    e.personalOf
                      ? `Personal · ${names.get(e.personalOf) ?? 'Someone'}`
                      : `${paymentLine(e, names, { due: false, sourceOf: sourceFor(e) })} · shared by ${Object.keys(e.shares).length}`
                  }
                  detail={extraLine(e.note, photoCount.get(e.id) ?? 0)}
                  onPress={() => goToForm(e.id)}
                  right={
                    <View style={styles.amount}>
                      <Money value={e.amount} />
                      {!e.personalOf && dueOf(e) > 0 ? <Text style={styles.due}>{`${formatTaka(dueOf(e))} due`}</Text> : null}
                      {edited.has(e.id) ? <Text style={styles.edited}>edited</Text> : null}
                    </View>
                  }
                />
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
      <AddMenu
        compact={fab.compact}
        hidden={fab.hidden}
        options={[
          {
            key: 'expense', title: 'Shared expense', icon: Receipt,
            where: 'A tour cost split between everyone. During the tour the treasurer pays it from the treasure.',
            onPress: () => goToForm(),
          },
          {
            key: 'personal', title: 'Personal expense', icon: ShoppingBag,
            where: "Paid from someone's personal money. Not split, never from the treasure.",
            onPress: () => router.push(`/tour/${id}/expense-form?personal=1`),
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { paddingBottom: inset.listBottom, gap: space.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.lg },
  emptyFilter: { paddingHorizontal: space.lg, paddingVertical: space.md },
  group: { gap: space.xs },
  header: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.muted, paddingHorizontal: space.lg },
  card: { borderTopWidth: 1, borderTopColor: colors.line },
  amount: { alignItems: 'flex-end' },
  edited: { fontFamily: fontFamily.medium, fontSize: 12, color: colors.muted },
  due: { fontFamily: fontFamily.bold, fontSize: 12, color: colors.owes, fontVariant: ['tabular-nums'] },
});
