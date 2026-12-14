import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dayLabel } from '../features/expenses/dates';
import { formatTaka } from '../money/taka';
import type { Paisa } from '../money/types';
import { useFocusEffect, useLocalSearchParams, useRouter } from '../navigation/router';
import { useTourService } from '../providers/providers';
import type { TourSummary } from '../services/tourService';
import { visiblePots } from '../summary/format';
import { buildLedger, type LedgerEntry } from '../summary/ledger';
import { colors, fontFamily, fontSize, radius, space, tabular, text } from '../theme/tokens';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { ripple, withPressed } from '../ui/press';
import { ScreenHeader } from '../ui/ScreenHeader';

type View_ = 'all' | 'treasure' | 'advances' | 'due';
const VIEWS: { key: View_; label: string }[] = [
  { key: 'all', label: 'Balance sheet' },
  { key: 'treasure', label: 'Treasure' },
  { key: 'advances', label: 'Advances' },
  { key: 'due', label: 'Due' },
];

/**
 * The tour's money in detail. The balance sheet puts জমা (money in) and খরচ (money out) side by side, in the order it
 * happened; the other views narrow it to the treasure, the advances people paid themselves, or what sellers are still owed.
 */
export default function Ledger() {
  const { id, view: viewParam } = useLocalSearchParams<{ id: string; view?: string }>();
  const service = useTourService();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [summary, setSummary] = useState<TourSummary | null>(null);
  const [view, setView] = useState<View_>(VIEWS.some((v) => v.key === viewParam) ? (viewParam as View_) : 'all');
  useFocusEffect(useCallback(() => setSummary(service.tourSummary(id)), [service, id]));
  if (!summary) return <View style={styles.screen} />;

  const ledger = buildLedger(summary);
  const name = (personId: string) => summary.members.find((m) => m.id === personId)?.name ?? 'Someone';
  const open = (e: LedgerEntry) => {
    if (e.expenseId) router.push(`/tour/${id}/expense-form?expenseId=${e.expenseId}`);
    else if (e.transferId && e.kind === 'into-treasure') router.push(`/tour/${id}/transfer?transferId=${e.transferId}`);
  };

  const rows =
    view === 'treasure'
      ? ledger.entries.filter((e) => e.kind !== 'advance')
      : view === 'advances'
        ? ledger.entries.filter((e) => e.kind === 'advance')
        : ledger.entries;
  // The treasure's cash after each of its lines, so the view reads like a cash book.
  let running = 0;
  const cashAfter = new Map(rows.map((e) => [e.key, (running += e.in - e.out)]));

  const perPerson = new Map<string, Paisa>();
  for (const e of ledger.entries) if (e.kind === 'advance') perPerson.set(e.personId, (perPerson.get(e.personId) ?? 0) + e.in);

  return (
    <View style={styles.screen}>
      <ScreenHeader title={VIEWS.find((v) => v.key === view)!.label} subtitle={service.getTour(id)?.name} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingBottom: space.xl + insets.bottom }}>
        <View style={styles.chips}>
          {VIEWS.map((v) => (
            <Chip key={v.key} label={v.label} accessibilityLabel={`Show ${v.label.toLowerCase()}`} selected={view === v.key} onPress={() => setView(v.key)} />
          ))}
        </View>

        {view === 'all' ? (
          <Totals
            items={[
              { bn: 'জমা', label: 'Money in', value: ledger.in, color: colors.gets },
              { bn: 'খরচ', label: 'Money out', value: ledger.out },
              { label: 'In − out = treasure', value: ledger.cash },
            ]}
          />
        ) : null}
        {view === 'treasure' ? (
          <>
            <Totals
              items={[
                { label: 'Into treasure', value: ledger.treasureIn, color: colors.gets },
                { label: 'Spent from it', value: ledger.treasureOut },
                { label: 'Cash in hand', value: ledger.cash },
              ]}
            />
            <View style={styles.notes}>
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
              <Button title="Add to treasure" variant="teal" onPress={() => router.push(`/tour/${id}/money-in`)} />
            </View>
          </>
        ) : null}
        {view === 'advances' ? (
          <View style={styles.notes}>
            <Text style={text.small}>Sellers paid by people out of their own pocket. Each counts toward what that person paid.</Text>
            {[...perPerson.entries()].sort((a, b) => b[1] - a[1]).map(([personId, amount]) => (
              <View key={personId} accessible accessibilityLabel={`${name(personId)}, ${formatTaka(amount)} in advances`} style={styles.personTotal}>
                <Text style={[text.body, styles.grow]}>{name(personId)}</Text>
                <Text style={styles.amount}>{formatTaka(amount)}</Text>
              </View>
            ))}
            <View style={styles.personTotal}>
              <Text style={[styles.totalLabel, styles.grow]}>All advances</Text>
              <Text style={styles.totalAmount}>{formatTaka(ledger.advances)}</Text>
            </View>
          </View>
        ) : null}

        {view === 'due' ? (
          <View style={styles.list}>
            {ledger.dues.length === 0 ? <Text style={styles.empty}>Every seller is paid in full.</Text> : null}
            {ledger.dues.map(({ expense: e, left }) => (
              <Pressable
                key={e.id}
                accessibilityRole="button"
                accessibilityLabel={`${e.title}, ${formatTaka(left)} due of ${formatTaka(e.amount)}`}
                onPress={() => router.push(`/tour/${id}/expense-form?expenseId=${e.id}`)}
                android_ripple={ripple}
                style={withPressed(styles.row)}
              >
                <View style={styles.grow}>
                  <Text style={text.body} numberOfLines={2}>{e.title}</Text>
                  <Text style={text.small}>{`${formatTaka(e.amount - left)} paid of ${formatTaka(e.amount)}`}</Text>
                </View>
                <Text style={[styles.amount, { color: colors.owes }]}>{formatTaka(left)}</Text>
              </Pressable>
            ))}
            {ledger.dues.length > 0 ? (
              <View style={styles.row}>
                <Text style={[styles.totalLabel, styles.grow]}>Still due</Text>
                <Text style={[styles.totalAmount, { color: colors.owes }]}>{formatTaka(summary.due)}</Text>
              </View>
            ) : null}
          </View>
        ) : (
          <View style={styles.list}>
            <View style={styles.tableHead} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Text style={[styles.headText, styles.grow]}>Date and item</Text>
              <Text style={[styles.headText, styles.col]}>জমা In</Text>
              <Text style={[styles.headText, styles.col]}>খরচ Out</Text>
            </View>
            {rows.length === 0 ? <Text style={styles.empty}>Nothing here yet.</Text> : null}
            {rows.map((e) => (
              <Pressable
                key={e.key}
                accessibilityRole={e.expenseId || e.kind === 'into-treasure' ? 'button' : undefined}
                accessibilityLabel={[
                  e.title, e.detail, dayLabel(e.date),
                  e.in !== 0 && `in ${formatTaka(e.in)}`, e.out !== 0 && `out ${formatTaka(e.out)}`,
                  view === 'treasure' && `cash ${formatTaka(cashAfter.get(e.key) ?? 0)}`,
                ].filter(Boolean).join(', ')}
                onPress={() => open(e)}
                android_ripple={ripple}
                style={withPressed(styles.row)}
              >
                <View style={styles.grow}>
                  <Text style={text.small}>{dayLabel(e.date)}</Text>
                  <Text style={text.body} numberOfLines={2}>{e.title}</Text>
                  <Text style={text.small} numberOfLines={2}>{e.detail}</Text>
                  {view === 'treasure' ? <Text style={styles.running}>{`Cash ${formatTaka(cashAfter.get(e.key) ?? 0)}`}</Text> : null}
                </View>
                <Text style={[styles.col, styles.inValue]}>{e.in !== 0 ? formatTaka(e.in) : ''}</Text>
                <Text style={[styles.col, styles.outValue]}>{e.out !== 0 ? formatTaka(e.out) : ''}</Text>
              </Pressable>
            ))}
            {rows.length > 0 ? (
              <View style={[styles.row, styles.footer]} accessible accessibilityLabel={`Total, in ${formatTaka(rows.reduce((s, e) => s + e.in, 0))}, out ${formatTaka(rows.reduce((s, e) => s + e.out, 0))}`}>
                <Text style={[styles.totalLabel, styles.grow]}>Total</Text>
                <Text style={[styles.col, styles.inValue, styles.bold]}>{formatTaka(rows.reduce((s, e) => s + e.in, 0))}</Text>
                <Text style={[styles.col, styles.outValue, styles.bold]}>{formatTaka(rows.reduce((s, e) => s + e.out, 0))}</Text>
              </View>
            ) : null}
          </View>
        )}
        {view === 'all' && summary.due > 0 ? (
          <Text style={[text.small, styles.after]}>{`Not in the sheet yet: ${formatTaka(summary.due)} still due to sellers.`}</Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

function Totals({ items }: { items: { bn?: string; label: string; value: Paisa; color?: string }[] }) {
  return (
    <View style={styles.totals}>
      {items.map((t) => (
        <View key={t.label} accessible accessibilityLabel={`${t.label} ${formatTaka(t.value)}`} style={styles.total}>
          {t.bn ? <Text style={styles.totalBn}>{t.bn}</Text> : null}
          <Text style={text.small}>{t.label}</Text>
          <Text style={[styles.totalValue, t.color ? { color: t.color } : null]}>
            {`${t.value < 0 ? '−' : ''}${formatTaka(Math.abs(t.value))}`}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, padding: space.lg, paddingBottom: space.sm },
  totals: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
  total: {
    flexGrow: 1, flexBasis: '30%', padding: space.md, borderRadius: radius.card, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.line, gap: 2,
  },
  totalBn: { fontFamily: fontFamily.bengaliBold, fontSize: fontSize.body, color: colors.forest },
  totalValue: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.forest, ...tabular },
  notes: { paddingHorizontal: space.lg, paddingVertical: space.sm, gap: space.sm },
  shortBlock: { gap: space.xs },
  short: { fontFamily: fontFamily.bold, fontSize: fontSize.body, color: colors.owes, backgroundColor: colors.owesTint, padding: space.md, borderRadius: radius.button },
  holding: { fontFamily: fontFamily.bold, fontSize: fontSize.body, color: colors.forest },
  personTotal: { flexDirection: 'row', alignItems: 'center', minHeight: 40, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  list: { marginTop: space.sm, backgroundColor: colors.surface, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line },
  tableHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm, backgroundColor: colors.tealTint },
  headText: { fontFamily: fontFamily.bold, fontSize: fontSize.small, color: colors.forest },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56, paddingHorizontal: space.lg, paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line,
  },
  footer: { backgroundColor: colors.sand },
  col: { width: 78, textAlign: 'right' },
  inValue: { fontFamily: fontFamily.bold, fontSize: fontSize.callout, color: colors.gets, ...tabular },
  // Spending is ordinary, so it stays plain; red is for money still owed.
  outValue: { fontFamily: fontFamily.bold, fontSize: fontSize.callout, color: colors.forest, ...tabular },
  bold: { fontFamily: fontFamily.extrabold },
  running: { fontFamily: fontFamily.semibold, fontSize: fontSize.small, color: colors.teal, ...tabular },
  amount: { fontFamily: fontFamily.bold, fontSize: fontSize.body, color: colors.forest, ...tabular },
  totalLabel: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.forest },
  totalAmount: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.forest, ...tabular },
  empty: { ...text.small, padding: space.lg },
  after: { paddingHorizontal: space.lg, paddingTop: space.md },
  grow: { flex: 1 },
});
