import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { formatTaka } from '../money/taka';
import type { Paisa } from '../money/types';
import { ChevronRight } from 'lucide-react-native';
import type { OwnerSentence } from '../summary/format';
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

/** Opens the owner's own page, where their balance is worked out line by line. */
export function HowItAddsUp({ onOpen }: { onOpen: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="See how it adds up" onPress={onOpen} hitSlop={8} style={({ pressed }) => [styles.heroLink, pressed && { opacity: 0.6 }]}>
      <Text style={styles.heroLinkText}>See how it adds up</Text>
      <Icon icon={ChevronRight} size={16} color={colors.marigold} />
    </Pressable>
  );
}

type Figure = { label: string; value: string; spoken?: string; color?: string; note?: string; lead?: boolean };

/** Figures side by side; each wraps onto its own line when large text needs the room. */
export function Figures({ items }: { items: Figure[] }) {
  return (
    <View style={styles.figures}>
      {items.map((f) => (
        <View key={f.label} accessible accessibilityLabel={f.spoken ?? `${f.label} ${f.value}`} style={styles.figure}>
          <Text style={styles.label}>{f.label}</Text>
          <Text style={[styles.value, f.lead && styles.lead, f.color ? { color: f.color } : null]}>{f.value}</Text>
          {f.note ? <Text style={styles.note}>{f.note}</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** The owner's own position as a figure: signed and coloured, with the words too so colour is never the only cue. */
function yourBalance({ kind, amount }: OwnerSentence): Figure {
  const label = 'Your balance';
  if (kind === 'owed' || kind === 'owe') {
    const note = kind === 'owed' ? 'you get' : 'you owe';
    return {
      label,
      value: `${kind === 'owed' ? '+' : '−'}${formatTaka(amount)}`,
      spoken: `${label}, ${note} ${formatTaka(amount)}`,
      color: kind === 'owed' ? colors.getsOnTeal : colors.owesOnTeal,
      note,
      lead: true,
    };
  }
  const note = kind === 'settled' ? 'settled up' : 'even';
  return { label, value: formatTaka(0), spoken: `${label}, ${note}`, note, lead: true };
}

/**
 * Where the owner stands, then what the tour costs and how much of it is paid. The total adds every expense at its
 * whole cost, paid or not. The rickshaw rides along the road as the cost gets paid.
 */
export function CostSummary({ spent, due, position }: { spent: Paisa; due: Paisa; position: OwnerSentence }) {
  const paid = Math.max(0, spent - due);
  return (
    <View accessibilityLabel="Tour cost" style={styles.cost}>
      <Figures
        items={[
          yourBalance(position),
          { label: 'Paid', value: formatTaka(paid) },
          { label: 'Total cost', value: formatTaka(spent) },
        ]}
      />
      {spent > 0 ? <RickshawRoad budget={{ total: spent, spent: paid, left: spent - paid }} /> : null}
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
  label: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.onTeal },
  value: { fontFamily: fontFamily.extrabold, fontSize: 18, color: colors.surface, ...tabular },
  lead: { fontSize: fontSize.headline, letterSpacing: -0.4 },
  note: { fontFamily: fontFamily.semibold, fontSize: fontSize.small, color: colors.onTeal },
  heroLink: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: minTap, gap: 2 },
  heroLinkText: { fontFamily: fontFamily.bold, fontSize: fontSize.callout, color: colors.marigold },
});
