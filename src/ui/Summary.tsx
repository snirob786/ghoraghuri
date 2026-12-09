import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { formatTaka } from '../money/taka';
import type { Paisa } from '../money/types';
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
  const short = balance < 0;
  const amount = formatTaka(Math.abs(balance));
  const note = short ? 'short after dues' : 'left after dues';
  return {
    label,
    value: `${short ? '−' : '+'}${amount}`,
    spoken: short ? `${label}, short ${amount}` : `${label}, ${amount} left after dues`,
    color: short ? colors.owesOnTeal : colors.getsOnTeal,
    note,
    lead: true,
  };
}

/**
 * The tour's own money: whether the tour money covers what is still due, then what is paid and the total cost (plain),
 * and the road with what is due and what the treasury holds. The total adds every expense at its whole cost, paid or
 * not. The rickshaw rides along the road as the cost gets paid.
 */
export function CostSummary({ spent, due, balance, treasury }: { spent: Paisa; due: Paisa; balance: Paisa; treasury: Paisa | null }) {
  const paid = Math.max(0, spent - due);
  const legend = [
    ...(due > 0 ? [{ text: `Due ${formatTaka(due)}`, swatch: colors.dueOnTeal }] : []),
    ...(treasury !== null ? [{ text: `In treasury ${treasury < 0 ? '−' : ''}${formatTaka(Math.abs(treasury))}` }] : []),
  ];
  return (
    <View accessibilityLabel="Tour cost" style={styles.cost}>
      <Figures
        items={[
          tourBalanceFigure(balance),
          { label: 'Paid', value: formatTaka(paid) },
          { label: 'Total cost', value: formatTaka(spent) },
        ]}
      />
      {spent > 0 ? <RickshawRoad budget={{ total: spent, spent: paid, left: spent - paid }} rest={colors.dueOnTeal} /> : null}
      {legend.length ? (
        <View style={styles.legend}>
          {legend.map((l) => (
            <View key={l.text} accessible accessibilityLabel={l.text} style={styles.legendItem}>
              {l.swatch ? <View style={[styles.swatch, { backgroundColor: l.swatch }]} /> : null}
              <Text style={styles.legendText}>{l.text}</Text>
            </View>
          ))}
        </View>
      ) : null}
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
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, rowGap: space.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.onTeal, ...tabular },
});
