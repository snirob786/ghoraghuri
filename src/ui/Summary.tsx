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

/** The tour balance as a figure: signed and coloured, with the words too so colour is never the only cue. */
function tourBalanceFigure(balance: Paisa): Figure {
  const label = 'Tour balance';
  if (balance === 0) return { label, value: formatTaka(0), spoken: `${label}, even`, note: 'even', lead: true };
  const due = balance < 0;
  const amount = formatTaka(Math.abs(balance));
  const note = due ? 'still due' : 'in treasure';
  return {
    label,
    value: `${due ? '−' : '+'}${amount}`,
    spoken: `${label}, ${amount} ${note}`,
    color: due ? colors.owesOnTeal : colors.getsOnTeal,
    note,
    lead: true,
  };
}

/**
 * The tour as a cash book. The balance leads: the treasure (advances not yet paid out) in green while it holds money,
 * otherwise what is due in red. The road and the rows under it say how the cost splits into paid and due. The
 * rickshaw rides along the road as the cost gets paid.
 */
export function CostSummary({ advance, treasure, spent, due }: { advance: Paisa; treasure: Paisa; spent: Paisa; due: Paisa }) {
  const paid = Math.max(0, spent - due);
  const rows = [
    { label: 'Advance in', value: formatTaka(advance) },
    { label: 'Paid', value: formatTaka(paid), swatch: colors.marigold },
    { label: 'Due', value: formatTaka(due), swatch: colors.dueOnTeal },
    { label: 'Total cost', value: formatTaka(spent) },
  ];
  return (
    <View accessibilityLabel="Tour cost" style={styles.cost}>
      <Figures items={[tourBalanceFigure(tourBalance(treasure, due))]} />
      {spent > 0 ? <RickshawRoad budget={{ total: spent, spent: paid, left: spent - paid }} rest={colors.dueOnTeal} /> : null}
      <View style={styles.rows}>
        {rows.map((r) => (
          <View key={r.label} accessible accessibilityLabel={`${r.label} ${r.value}`} style={styles.row}>
            <View style={[styles.swatch, r.swatch ? { backgroundColor: r.swatch } : null]} />
            <Text style={styles.rowLabel}>{r.label}</Text>
            <Text style={styles.rowValue}>{r.value}</Text>
          </View>
        ))}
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
