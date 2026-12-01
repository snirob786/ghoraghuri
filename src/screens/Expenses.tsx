import { useFocusEffect, useLocalSearchParams, useRouter } from '../navigation/router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { DEFAULT_CATEGORIES } from '../money/categories';
import { formatTaka } from '../money/taka';
import type { Expense } from '../money/types';
import { useTourService } from '../providers/providers';
import { dayLabel } from '../features/expenses/dates';
import { paymentLine } from '../features/expenses/paymentLine';
import { dueOf } from '../money/payments';
import type { TourSummary } from '../services/tourService';
import { colors, fontFamily, fontSize, inset, radius, space } from '../theme/tokens';
import { Button } from '../ui/Button';
import { CategoryIcon } from '../ui/CategoryIcon';
import { Chip } from '../ui/Chip';
import { EmptyState } from '../ui/EmptyState';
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

/** One quiet line under a row when the entry has a note or photos. */
function extraLine(note: string | undefined, photos: number) {
  const parts = [note?.trim(), photos > 0 ? `${photos} ${photos === 1 ? 'photo' : 'photos'}` : ''].filter(Boolean);
  return parts.length ? <Text numberOfLines={1} style={styles.extra}>{parts.join(' · ')}</Text> : null;
}

export default function Expenses() {
  const router = useRouter();
  const service = useTourService();
  const { id, category, at } = useLocalSearchParams<{ id: string; category?: string; at?: string }>();
  const [data, setData] = useState<Loaded | null>(null);
  const [filter, setFilter] = useState<string | null>(category ? category : null);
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
  const names = new Map(summary.members.map((m) => [m.id, m.name]));
  const personalTotal = summary.personalExpenses.reduce((sum, e) => sum + e.amount, 0);
  const shown = active ? all.filter((e) => e.category === active) : all;

  return (
    <View style={styles.screen}>
      {header}
      <ScrollView contentContainerStyle={styles.content}>
        <SummaryPanel>
          <Figures
            items={[
              { label: 'Tour spending', value: formatTaka(summary.budget.spent) },
              { label: 'Personal spending', value: formatTaka(personalTotal) },
            ]}
          />
        </SummaryPanel>
        <View style={styles.chips}>
          <Chip label="All" accessibilityLabel="Show all expenses" selected={active === null} onPress={() => setFilter(null)} />
          {visibleCats.map((c) => (
            <Chip key={c} label={c} accessibilityLabel={`Show ${c}`} selected={active === c} onPress={() => setFilter(c)} />
          ))}
          {hiddenCount > 0 ? (
            <Chip label="More" accessibilityLabel="More categories" onPress={() => setShowMore(true)} />
          ) : null}
        </View>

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
                      : `${paymentLine(e, names, { due: false })} · shared by ${Object.keys(e.shares).length}`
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
      <View style={styles.fab}>
        <Button title="+ Expense" accessibilityLabel="Add expense" style={styles.fabButton} onPress={() => goToForm()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { paddingBottom: inset.listBottom, gap: space.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.lg },
  group: { gap: space.xs },
  header: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.muted, paddingHorizontal: space.lg },
  card: { borderTopWidth: 1, borderTopColor: colors.line },
  amount: { alignItems: 'flex-end' },
  edited: { fontFamily: fontFamily.medium, fontSize: 12, color: colors.muted },
  extra: { fontFamily: fontFamily.medium, fontSize: 12, color: colors.muted, marginTop: 2 },
  due: { fontFamily: fontFamily.bold, fontSize: 12, color: colors.owes, fontVariant: ['tabular-nums'] },
  fabButton: { minHeight: 56, borderRadius: radius.card, elevation: 3 },
  fab: { position: 'absolute', right: space.lg, bottom: space.lg },
});
