import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { formatTaka } from '../money/taka';
import type { Paisa } from '../money/types';
import type { TourSummary } from '../services/tourService';
import { ChevronRight } from 'lucide-react-native';
import { ownerSentenceText, type OwnerSentence } from '../summary/format';
import { colors, fontFamily, fontSize, minTap, radius, space, tabular } from '../theme/tokens';
import { Icon } from './Icon';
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

/** Where the owner stands, as the panel's headline above the budget: who they owe (or that they are owed), then the amount. */
export function OwnerPosition({ sentence, onOpen }: { sentence: OwnerSentence; onOpen?: () => void }) {
  const text = ownerSentenceText(sentence);
  return (
    <View style={styles.position}>
      <View accessible accessibilityLabel={text}>
        <Text style={styles.positionText}>{text}</Text>
      </View>
      {onOpen ? (
        <Pressable accessibilityRole="button" accessibilityLabel="See how it adds up" onPress={onOpen} hitSlop={8} style={({ pressed }) => [styles.heroLink, pressed && { opacity: 0.6 }]}>
          <Text style={styles.heroLinkText}>See how it adds up</Text>
          <Icon icon={ChevronRight} size={16} color={colors.marigold} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Figures side by side; each wraps onto its own line when large text needs the room. */
export function Figures({ items }: { items: { label: string; value: string }[] }) {
  return (
    <View style={styles.figures}>
      {items.map((f) => (
        <View key={f.label} accessible accessibilityLabel={`${f.label} ${f.value}`} style={styles.figure}>
          <Text style={styles.label}>{f.label}</Text>
          <Text style={styles.value}>{f.value}</Text>
        </View>
      ))}
    </View>
  );
}

/** Budget and what is left, with a bar for how much is used. Spent is the bar; it is shown as a figure only when there is no budget to compare with. */
export function BudgetSummary({ budget, settled, due = 0 }: { budget: TourSummary['budget']; settled: boolean; due?: Paisa }) {
  const { total, spent, left } = budget;
  const over = total > 0 && left < 0;
  // Once everyone has settled, what was left has been handed back, so it is no longer "left".
  const leftLabel = over ? 'Over by' : settled ? 'Unused' : 'Left';
  return (
    <View accessibilityLabel="Tour budget" style={styles.budget}>
      <Figures
        items={[
          { label: 'Budget', value: total > 0 ? formatTaka(total) : 'Not set' },
          // Every expense is added into spent at its whole cost, paid or not.
          { label: 'Spent', value: formatTaka(spent) },
          ...(total > 0 ? [{ label: leftLabel, value: formatTaka(Math.abs(left)) }] : []),
        ]}
      />
      {due > 0 ? <Text style={styles.paidLine}>{`Paid ${formatTaka(Math.max(0, spent - due))} · Still to pay ${formatTaka(due)}`}</Text> : null}
      {total > 0 ? <RickshawRoad budget={budget} /> : null}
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
  paidLine: { fontFamily: fontFamily.semibold, fontSize: fontSize.callout, color: colors.onTeal, ...tabular },
  position: { gap: 0 },
  positionText: { fontFamily: fontFamily.extrabold, fontSize: fontSize.headline, lineHeight: 30, letterSpacing: -0.6, color: colors.surface, ...tabular },
  heroLink: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: minTap, gap: 2 },
  heroLinkText: { fontFamily: fontFamily.bold, fontSize: fontSize.callout, color: colors.marigold },
});
