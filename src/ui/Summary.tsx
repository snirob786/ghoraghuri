import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { formatTaka } from '../money/taka';
import type { TourSummary } from '../services/tourService';
import { colors, fontFamily, fontSize, radius, space, tabular } from '../theme/tokens';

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

/** Figures side by side; each wraps onto its own line when large text needs the room. */
export function Figures({ items }: { items: { label: string; value: string }[] }) {
  return (
    <View style={styles.figures}>
      {items.map((f) => (
        <View key={f.label} style={styles.figure}>
          <Text style={styles.label}>{f.label}</Text>
          <Text style={styles.value}>{f.value}</Text>
        </View>
      ))}
    </View>
  );
}

/** Budget and what is left, with a bar for how much is used. Spent is the bar; it is shown as a figure only when there is no budget to compare with. */
export function BudgetSummary({ budget, settled }: { budget: TourSummary['budget']; settled: boolean }) {
  const { total, spent, left } = budget;
  const over = total > 0 && left < 0;
  // Once everyone has settled, what was left has been handed back, so it is no longer "left".
  const leftLabel = over ? 'Over by' : settled ? 'Unused' : 'Left';
  return (
    <View accessibilityLabel="Tour budget" style={styles.budget}>
      <Figures
        items={[
          { label: 'Budget', value: total > 0 ? formatTaka(total) : 'Not set' },
          total > 0 ? { label: leftLabel, value: formatTaka(Math.abs(left)) } : { label: 'Spent', value: formatTaka(spent) },
        ]}
      />
      {total > 0 ? (
        <View style={styles.track} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={[styles.used, over && styles.usedOver, { width: `${Math.min(100, (spent / total) * 100)}%` }]} />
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
  budget: { gap: space.md },
  figures: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.sm, rowGap: space.md },
  figure: { flexGrow: 1, flexBasis: '28%', minWidth: 88, gap: 2 },
  label: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.onTeal },
  value: { fontFamily: fontFamily.extrabold, fontSize: 18, color: colors.surface, ...tabular },
  track: { height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.tealDeep },
  used: { height: 8, borderRadius: 4, backgroundColor: colors.marigold },
  usedOver: { backgroundColor: colors.owesTint },
});
