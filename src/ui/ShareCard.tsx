import { forwardRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatTaka } from '../money/taka';
import type { Paisa } from '../money/types';
import { signedTaka, type SummaryFigures } from '../summary/format';
import { colors, fontFamily, space, tabular } from '../theme/tokens';

/** The card is drawn at a fixed width so every phone makes the same picture; it is captured at the screen's density. */
export const SHARE_CARD_WIDTH = 360;

type Props = { tourName: string; dates: string; figures: SummaryFigures; madeOn: string };

/**
 * The tour summary as one picture for the group chat: জমা and খরচ up top, the few facts that explain them, then a
 * table of each person's paid, cost and balance. Built from the same figures as the summary text, so they always agree.
 */
export const ShareCard = forwardRef<View, Props>(function ShareCard({ tourName, dates, figures: f, madeOn }, ref) {
  const count = f.people.length;
  const facts: [string, Paisa][] = [];
  if (f.each !== null) facts.push(['Cost per person', f.each]);
  if (!f.settled && f.cash !== 0) facts.push([f.cash < 0 ? 'Treasure short by' : 'Treasure in hand', Math.abs(f.cash)]);
  if (f.due > 0) facts.push(['Still to pay the sellers', f.due]);

  return (
    // collapsable={false}: Android must keep this view so it can be captured.
    <View ref={ref} collapsable={false} style={styles.card} accessibilityLabel={`Summary picture of ${tourName}`}>
      <View style={styles.head}>
        <Text style={styles.title}>{tourName}</Text>
        <Text style={styles.sub}>{`${dates} · ${count} ${count === 1 ? 'person' : 'people'}`}</Text>
        <View style={styles.pair}>
          <Big bn="জমা" en="Collected" value={f.collected} />
          <View style={styles.divider} />
          <Big bn="খরচ" en="Total cost" value={f.cost} />
        </View>
      </View>

      {facts.length > 0 ? (
        <View style={styles.facts}>
          {facts.map(([label, value]) => (
            <View key={label} style={styles.fact}>
              <Text style={styles.factLabel}>{label}</Text>
              <Text style={styles.factValue}>{formatTaka(value)}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.table}>
        <View style={[styles.tr, styles.th]}>
          <Text style={[styles.thText, styles.nameCol]}>Person</Text>
          <Text style={[styles.thText, styles.num]}>Paid</Text>
          <Text style={[styles.thText, styles.num]}>Cost</Text>
          <Text style={[styles.thText, styles.num, styles.status]}>Balance</Text>
        </View>
        {f.people.map((p, i) => (
          <View key={p.id} style={[styles.tr, i % 2 === 1 && styles.zebra]}>
            <View style={styles.nameCol}>
              <Text style={styles.name}>{p.name}</Text>
              {p.holds > 0 ? <Text style={styles.note}>{`holds ${formatTaka(p.holds)} treasure`}</Text> : null}
            </View>
            <Text style={[styles.cell, styles.num]}>{formatTaka(p.paid)}</Text>
            <Text style={[styles.cell, styles.num]}>{formatTaka(p.cost)}</Text>
            <View style={[styles.num, styles.status]}>
              <Text style={[styles.balance, p.balance > 0 ? styles.gets : p.balance < 0 ? styles.owes : null]}>
                {signedTaka(p.balance, f.settled)}
              </Text>
              {p.balance !== 0 ? <Text style={styles.note}>{p.balance > 0 ? 'gets back' : 'to pay'}</Text> : null}
            </View>
          </View>
        ))}
      </View>

      <View style={styles.foot}>
        <Text style={styles.footText}>Balance: + gets money back at settle, − has to pay.</Text>
        <Text style={styles.footText}>{`Ghoraghuri · ${madeOn}`}</Text>
      </View>
    </View>
  );
});

function Big({ bn, en, value }: { bn: string; en: string; value: Paisa }) {
  return (
    <View style={styles.big}>
      <Text style={styles.bigLabel}>
        <Text style={styles.bn}>{bn}</Text>
        {`  ${en}`}
      </Text>
      <Text style={styles.bigValue} adjustsFontSizeToFit numberOfLines={1}>{formatTaka(value)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: SHARE_CARD_WIDTH, backgroundColor: colors.sand, borderRadius: 20, overflow: 'hidden' },
  head: { backgroundColor: colors.teal, paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.lg, gap: 2 },
  title: { fontFamily: fontFamily.extrabold, fontSize: 24, letterSpacing: -0.6, color: colors.surface },
  sub: { fontFamily: fontFamily.medium, fontSize: 13, color: colors.onTeal },
  pair: { flexDirection: 'row', marginTop: space.md, backgroundColor: colors.tealWash, borderRadius: 14, padding: space.md },
  divider: { width: 1, backgroundColor: colors.tealDeep, marginHorizontal: space.md },
  big: { flex: 1, gap: 2 },
  bigLabel: { fontFamily: fontFamily.semibold, fontSize: 12, color: colors.onTeal },
  bn: { fontFamily: fontFamily.bengaliBold, fontSize: 14, color: colors.marigold },
  bigValue: { fontFamily: fontFamily.extrabold, fontSize: 24, letterSpacing: -0.6, color: colors.surface, ...tabular },
  facts: { backgroundColor: colors.surface, marginHorizontal: space.md, marginTop: space.md, borderRadius: 14, paddingHorizontal: space.md, paddingVertical: 6 },
  fact: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  factLabel: { fontFamily: fontFamily.medium, fontSize: 13, color: colors.muted },
  factValue: { fontFamily: fontFamily.bold, fontSize: 13, color: colors.forest, ...tabular },
  table: { backgroundColor: colors.surface, margin: space.md, borderRadius: 14, overflow: 'hidden' },
  tr: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm, paddingVertical: 8, gap: 4 },
  th: { borderBottomWidth: 1, borderBottomColor: colors.line, paddingVertical: 6 },
  thText: { fontFamily: fontFamily.bold, fontSize: 11, color: colors.muted },
  zebra: { backgroundColor: '#FBF8F2' },
  nameCol: { flex: 1, minWidth: 0 },
  name: { fontFamily: fontFamily.bold, fontSize: 13, color: colors.forest },
  note: { fontFamily: fontFamily.medium, fontSize: 10, color: colors.muted },
  num: { width: 64, textAlign: 'right' },
  status: { width: 76, alignItems: 'flex-end' },
  cell: { fontFamily: fontFamily.semibold, fontSize: 12, color: colors.forest, ...tabular },
  balance: { fontFamily: fontFamily.extrabold, fontSize: 13, color: colors.forest, ...tabular },
  gets: { color: colors.gets },
  owes: { color: colors.owes },
  foot: { paddingHorizontal: space.lg, paddingBottom: space.md, gap: 2 },
  footText: { fontFamily: fontFamily.medium, fontSize: 10, color: colors.muted },
});
