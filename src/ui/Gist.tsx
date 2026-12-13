import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { formatTaka } from '../money/taka';
import type { Paisa } from '../money/types';
import { colors, fontFamily, fontSize, radius, space, tabular, text } from '../theme/tokens';
import { Icon } from './Icon';
import { Money } from './Money';
import { ripple, withPressed } from './press';
import { RickshawRoad } from './Rickshaw';

/**
 * The tour at a glance on the teal panel: the treasure's cash leads; under it জমা (money in) and খরচ (money out), each
 * opening the balance sheet; then the road of what the cost has been paid so far.
 */
export function GistSummary({
  cash, moneyIn, moneyOut, cost, due, onTreasure, onSheet,
}: {
  cash: Paisa; moneyIn: Paisa; moneyOut: Paisa; cost: Paisa; due: Paisa; onTreasure: () => void; onSheet: () => void;
}) {
  const short = cash < 0;
  const note = short ? 'short: more paid from it than came in' : cash > 0 ? 'cash in hand' : 'no cash in hand';
  const paid = Math.max(0, cost - due);
  return (
    <View style={styles.gist} accessibilityLabel="Tour cost">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Treasure, ${short ? 'minus ' : ''}${formatTaka(Math.abs(cash))}, ${note}`}
        accessibilityHint="Opens the treasure's money in and out"
        onPress={onTreasure}
        android_ripple={ripple}
        style={withPressed(styles.lead)}
      >
        <Text style={styles.leadLabel}>Treasure</Text>
        <Text style={[styles.leadValue, { color: short ? colors.owesOnTeal : cash > 0 ? colors.getsOnTeal : colors.surface }]}>
          {`${short ? '−' : ''}${formatTaka(Math.abs(cash))}`}
        </Text>
        <Text style={styles.leadNote}>{note}</Text>
      </Pressable>

      <View style={styles.pair}>
        <InOutTile bn="জমা" en="Money in" value={moneyIn} onPress={onSheet} />
        <InOutTile bn="খরচ" en="Money out" value={moneyOut} onPress={onSheet} />
      </View>

      <View style={styles.road}>
        {cost > 0 ? <RickshawRoad budget={{ total: cost, spent: paid, left: cost - paid }} rest={colors.dueOnTeal} /> : null}
        <View style={styles.roadLegend}>
          <View style={styles.legendItem} accessible accessibilityLabel={`Paid ${formatTaka(paid)}`}>
            <View style={[styles.swatch, { backgroundColor: colors.marigold }]} />
            <Text style={styles.roadText}>{`Paid ${formatTaka(paid)}`}</Text>
          </View>
          <View style={styles.legendItem} accessible accessibilityLabel={`Due ${formatTaka(due)}`}>
            <View style={[styles.swatch, { backgroundColor: colors.dueOnTeal }]} />
            <Text style={styles.roadText}>{`Due ${formatTaka(due)}`}</Text>
          </View>
          <Text accessibilityLabel={`Total cost ${formatTaka(cost)}`} style={[styles.roadText, styles.roadTotal]}>{`of ${formatTaka(cost)} total`}</Text>
        </View>
      </View>
    </View>
  );
}

function InOutTile({ bn, en, value, onPress }: { bn: string; en: string; value: Paisa; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${en} ${formatTaka(value)}`}
      accessibilityHint="Opens the balance sheet"
      onPress={onPress}
      android_ripple={ripple}
      style={withPressed(styles.tile)}
    >
      <Text style={styles.tileBn}>{bn}</Text>
      <Text style={styles.tileEn}>{en}</Text>
      <Text style={styles.tileValue}>{formatTaka(value)}</Text>
    </Pressable>
  );
}

/** A tappable card that sums up one part of the money and opens its details. */
export function GistLink({
  icon, title, value, caption, onPress, tone = 'plain', accessibilityLabel,
}: {
  icon: LucideIcon; title: string; value: string; caption: string; onPress: () => void; tone?: 'plain' | 'due'; accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? `Open ${title.toLowerCase()}, ${value}, ${caption}`}
      onPress={onPress}
      android_ripple={ripple}
      style={withPressed(styles.link)}
    >
      <View style={styles.linkHead}>
        <View style={[styles.linkIcon, tone === 'due' && { backgroundColor: colors.owesTint }]}>
          <Icon icon={icon} size={18} color={tone === 'due' ? colors.owes : colors.teal} />
        </View>
        <Icon icon={ChevronRight} size={18} color={colors.muted} />
      </View>
      <Text style={styles.linkTitle}>{title}</Text>
      <Text style={[styles.linkValue, tone === 'due' && { color: colors.owes }]}>{value}</Text>
      <Text style={text.small} numberOfLines={2}>{caption}</Text>
    </Pressable>
  );
}

/** A titled white card for a chart; the whole head opens more when `onPress` is given. */
export function ChartCard({ title, caption, onPress, children }: { title: string; caption?: string; onPress?: () => void; children: ReactNode }) {
  const head = (
    <View style={styles.cardHead}>
      <View style={styles.grow}>
        <Text accessibilityRole="header" style={styles.cardTitle}>{title}</Text>
        {caption ? <Text style={text.small}>{caption}</Text> : null}
      </View>
      {onPress ? <Icon icon={ChevronRight} color={colors.muted} /> : null}
    </View>
  );
  return (
    <View style={styles.card}>
      {onPress ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${title}, see all`} onPress={onPress} android_ripple={ripple} style={withPressed(styles.cardTap)}>
          {head}
        </Pressable>
      ) : head}
      {children}
    </View>
  );
}

/** `label` is what the row shows ("You" for the owner); `name` is what TalkBack says. */
export type PersonBar = { id: string; name: string; label: string; paid: Paisa; cost: Paisa; balance: Paisa };

/**
 * Paid against cost, one row per person: the teal bar is what they paid (advance + into treasure), the dark tick is
 * their share of the cost. A bar past its tick gets money back; short of it, they owe. Every row opens the person.
 */
export function PeopleChart({ people, settled, onOpen }: { people: PersonBar[]; settled: boolean; onOpen: (id: string) => void }) {
  const max = Math.max(1, ...people.map((p) => Math.max(p.paid, p.cost)));
  return (
    <View>
      <View style={styles.legend} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: colors.teal }]} />
          <Text style={text.small}>Paid</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={styles.tickKey} />
          <Text style={text.small}>Cost (their share)</Text>
        </View>
      </View>
      {people.map((p) => {
        const words = p.balance > 0 ? `gets ${formatTaka(p.balance)}` : p.balance < 0 ? `owes ${formatTaka(-p.balance)}` : settled ? 'settled' : 'even';
        return (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            accessibilityLabel={`${p.name} details`}
            accessibilityValue={{ text: `${words}, paid ${formatTaka(p.paid)}, cost ${formatTaka(p.cost)}` }}
            onPress={() => onOpen(p.id)}
            android_ripple={ripple}
            style={withPressed(styles.personRow)}
          >
            <View style={styles.personHead}>
              <Text style={[text.body, styles.grow]} numberOfLines={1}>{p.label}</Text>
              <Money value={p.balance} signed settled={settled} />
            </View>
            <View style={styles.track}>
              <View style={[styles.bar, { width: `${(Math.max(0, p.paid) / max) * 100}%` }]} />
              <View style={[styles.tick, { left: `${(p.cost / max) * 100}%` }]} />
            </View>
            <Text style={text.small}>{`Paid ${formatTaka(p.paid)} · Cost ${formatTaka(p.cost)}`}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const shortDay = (iso: string) => {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]}`;
};

/**
 * What reached sellers each day, as columns. Bookings before the tour sit left of a "Tour starts" line. Only the
 * biggest day carries its number; every day is in the spoken summary.
 */
export function DailyChart({ days, startDay }: { days: { date: string; out: Paisa }[]; startDay: string | null }) {
  const max = Math.max(1, ...days.map((d) => d.out));
  const peak = days.reduce((a, d) => (d.out > a.out ? d : a), days[0]);
  const spoken = days.map((d) => `${shortDay(d.date)} ${formatTaka(d.out)}`).join(', ');
  return (
    <View accessible accessibilityLabel={`Spending by day: ${spoken}`}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.columns}>
        {days.map((d, i) => {
          const startsHere = startDay !== null && d.date >= startDay && (i === 0 || days[i - 1].date < startDay);
          return (
            <View key={d.date} style={styles.columnWrap}>
              {startsHere ? (
                <View style={styles.startLine}>
                  <Text style={styles.startText}>Tour starts</Text>
                </View>
              ) : null}
              <View style={styles.column}>
                <Text style={styles.peak}>{d === peak ? formatTaka(d.out) : ''}</Text>
                <View style={styles.columnArea}>
                  <View style={[styles.columnFill, { height: `${Math.max(3, (d.out / max) * 100)}%` }]} />
                </View>
                <Text style={styles.dayLabel}>{shortDay(d.date)}</Text>
              </View>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  gist: { gap: space.md },
  lead: { borderRadius: radius.card, paddingVertical: space.xs },
  leadLabel: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.onTeal },
  leadValue: { fontFamily: fontFamily.extrabold, fontSize: fontSize.amount, letterSpacing: -1.2, ...tabular },
  leadNote: { fontFamily: fontFamily.medium, fontSize: fontSize.small, color: colors.onTeal },
  pair: { flexDirection: 'row', gap: space.sm },
  tile: {
    flex: 1, padding: space.md, borderRadius: radius.card, backgroundColor: colors.tealDeep, overflow: 'hidden', gap: 2,
  },
  tileBn: { fontFamily: fontFamily.bengaliBold, fontSize: fontSize.large, color: colors.surface, lineHeight: 28 },
  tileEn: { fontFamily: fontFamily.medium, fontSize: fontSize.small, color: colors.onTeal },
  tileValue: { fontFamily: fontFamily.extrabold, fontSize: fontSize.large, color: colors.surface, marginTop: space.xs, ...tabular },
  road: { gap: space.sm },
  roadLegend: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md },
  roadText: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.surface, ...tabular },
  roadTotal: { color: colors.onTeal },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, paddingBottom: space.sm },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  tickKey: { width: 2, height: 12, backgroundColor: colors.forest },
  link: {
    flexBasis: '47%', flexGrow: 1, padding: space.md, gap: 2, borderRadius: radius.card,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, overflow: 'hidden',
  },
  linkHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.xs },
  linkIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.tealTint, alignItems: 'center', justifyContent: 'center' },
  linkTitle: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.muted },
  linkValue: { fontFamily: fontFamily.extrabold, fontSize: fontSize.large, color: colors.forest, ...tabular },
  card: {
    marginHorizontal: space.lg, padding: space.md, gap: space.sm, borderRadius: radius.card,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, overflow: 'hidden',
  },
  cardTap: { borderRadius: radius.button },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 40 },
  cardTitle: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.forest },
  grow: { flex: 1 },
  personRow: { paddingVertical: space.sm, gap: 6, borderRadius: radius.button },
  personHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  track: { height: 12, borderRadius: 6, backgroundColor: colors.tealTint, justifyContent: 'center' },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 6, backgroundColor: colors.teal },
  tick: { position: 'absolute', top: -3, bottom: -3, width: 2, marginLeft: -1, backgroundColor: colors.forest },
  columns: { alignItems: 'flex-end', gap: space.sm, paddingTop: space.sm },
  columnWrap: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  column: { width: 40, alignItems: 'center', gap: 4 },
  peak: { fontFamily: fontFamily.bold, fontSize: 10, color: colors.forest, ...tabular },
  columnArea: { height: 96, width: 22, justifyContent: 'flex-end' },
  columnFill: { width: '100%', borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: colors.marigold },
  dayLabel: { fontFamily: fontFamily.medium, fontSize: 10, color: colors.muted },
  startLine: { height: 132, borderLeftWidth: 1, borderStyle: 'dashed', borderColor: colors.grey, justifyContent: 'flex-start', paddingLeft: 4 },
  startText: { fontFamily: fontFamily.medium, fontSize: 10, color: colors.muted, width: 40 },
});
