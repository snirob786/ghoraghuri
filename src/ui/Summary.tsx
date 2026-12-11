import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { formatTaka } from '../money/taka';
import type { Paisa } from '../money/types';
import { tourBalance } from '../summary/format';
import { colors, fontFamily, fontSize, radius, space, tabular } from '../theme/tokens';
import { RickshawRoad } from './Rickshaw';

/** The block under the header that answers the screen's question before any details. */
export function SummaryPanel({ children }: { children: ReactNode }) {
  return (
    <View style={styles.panel}>
      {/* A soft teal wash, darker toward the bottom so the top edge meets the header without a seam.
          The View fills the panel; on the Svg itself a percentage size would stop at the panel's padding. */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="panelWash" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.teal} />
              <Stop offset="1" stopColor={colors.tealWash} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#panelWash)" />
        </Svg>
      </View>
      {children}
    </View>
  );
}

export function SummaryHeadline({ children }: { children: string }) {
  return <Text style={styles.headline}>{children}</Text>;
}

type Figure = { label: string; value: string; spoken?: string; color?: string; note?: string; lead?: boolean };

/** Figures side by side; each wraps onto its own line when large text needs the room. */
export function Figures({ items }: { items: Figure[] }) {
  return (
    <View style={styles.figures}>
      {items.map((f) => (
        <View key={f.label} accessible accessibilityLabel={f.spoken ?? `${f.label} ${f.value}`} style={[styles.figure, f.lead && styles.figureLead]}>
          <Text style={styles.label}>{f.label}</Text>
          <Text style={[styles.value, f.lead && styles.lead, f.color ? { color: f.color } : null]}>{f.value}</Text>
          {f.note ? <Text style={styles.note}>{f.note}</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** The treasure as a figure: the cash in hand, green while it holds money, with words so colour is never the only cue. */
function treasureFigure(balance: Paisa): Figure {
  const label = 'Treasure';
  const amount = formatTaka(Math.abs(balance));
  if (balance < 0) {
    const note = 'short: more paid from it than came in';
    return { label, value: `−${amount}`, spoken: `${label}, minus ${amount}, ${note}`, color: colors.owesOnTeal, note, lead: true };
  }
  const note = balance > 0 ? 'cash in hand' : 'no cash in hand';
  return { label, value: amount, spoken: `${label}, ${amount}, ${note}`, color: balance > 0 ? colors.getsOnTeal : undefined, note, lead: true };
}

/**
 * The tour as a cash book. The treasure leads: the cash the treasurer holds (money added to it less what was paid from
 * it). Under it, where the cost stands: paid from the treasure, paid by people as advances, and still due to sellers.
 * The rickshaw rides along the road as the cost gets paid.
 */
export function CostSummary({
  treasure, treasureIn, treasureSpent, advances, spent, due,
}: { treasure: Paisa; treasureIn: Paisa; treasureSpent: Paisa; advances: Paisa; spent: Paisa; due: Paisa }) {
  const paid = Math.max(0, spent - due);
  type Row = { label: string; value: string; swatch?: string };
  // The treasure's own rows sit under it; the road and the cost rows below say how the cost is paid.
  const treasureRows: Row[] = [
    { label: 'Into treasure', value: formatTaka(treasureIn) },
    { label: 'Spent from treasure', value: formatTaka(treasureSpent) },
  ];
  const rows: Row[] = [
    { label: 'Paid', value: formatTaka(paid), swatch: colors.marigold },
    { label: 'Paid as advances', value: formatTaka(advances) },
    { label: 'Due', value: formatTaka(due), swatch: colors.dueOnTeal },
    { label: 'Total cost', value: formatTaka(spent) },
  ];
  const line = (r: Row) => (
    <View key={r.label} accessible accessibilityLabel={`${r.label} ${r.value}`} style={styles.row}>
      <View style={[styles.swatch, r.swatch ? { backgroundColor: r.swatch } : null]} />
      <Text style={styles.rowLabel}>{r.label}</Text>
      <Text style={styles.rowValue}>{r.value}</Text>
    </View>
  );
  return (
    <View accessibilityLabel="Tour cost" style={styles.cost}>
      <Figures items={[treasureFigure(tourBalance(treasure))]} />
      <View style={styles.rows}>{treasureRows.map(line)}</View>
      {spent > 0 ? <RickshawRoad budget={{ total: spent, spent: paid, left: spent - paid }} rest={colors.dueOnTeal} /> : null}
      <View style={styles.rows}>
        {rows.map(line)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: colors.teal,
    overflow: 'hidden',
    paddingHorizontal: space.lg,
    paddingTop: space.xs,
    paddingBottom: space.xl,
    gap: space.lg,
    borderBottomLeftRadius: radius.panel,
    borderBottomRightRadius: radius.panel,
  },
  headline: { fontFamily: fontFamily.extrabold, fontSize: fontSize.headline, lineHeight: 30, letterSpacing: -0.6, color: colors.surface },
  cost: { gap: space.md },
  figures: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.sm, rowGap: space.md },
  figure: { flexGrow: 1, flexBasis: '28%', minWidth: 88, gap: 2 },
  // The lead figure gets its own row: a signed amount at headline size must never wrap its minus onto a line of its own.
  figureLead: { flexBasis: '100%' },
  label: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.onTeal },
  value: { fontFamily: fontFamily.extrabold, fontSize: 18, color: colors.surface, ...tabular },
  lead: { fontSize: fontSize.headline, letterSpacing: -0.4 },
  note: { fontFamily: fontFamily.semibold, fontSize: fontSize.small, color: colors.onTeal },
  rows: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 24 },
  swatch: { width: 10, height: 10, borderRadius: 5 },
  rowLabel: { flex: 1, fontFamily: fontFamily.semibold, fontSize: fontSize.callout, color: colors.onTeal },
  rowValue: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.surface, ...tabular },
});
