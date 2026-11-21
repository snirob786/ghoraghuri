import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { dayLabel, todayIso } from '../../../src/features/expenses/dates';
import type { Payment } from '../../../src/money/settle';
import { formatTaka } from '../../../src/money/taka';
import { openBkash } from '../../../src/platform/bkash';
import { useTourService } from '../../../src/providers/providers';
import type { TourSummary } from '../../../src/services/tourService';
import { colors, fontFamily, radius, space, text } from '../../../src/theme/tokens';
import { Button } from '../../../src/ui/Button';
import { EmptyState } from '../../../src/ui/EmptyState';
import { ListRow } from '../../../src/ui/ListRow';
import { Money } from '../../../src/ui/Money';

const keyOf = (p: Payment) => `${p.fromId}:${p.toId}:${p.amount}`;

export default function Settle() {
  const service = useTourService();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [summary, setSummary] = useState<TourSummary | null>(null);
  const [error, setError] = useState('');
  // Payments already marked this visit: a repeated tap on a stale row must not record twice.
  const marked = useRef(new Set<string>());

  useFocusEffect(
    useCallback(() => {
      marked.current.clear();
      setSummary(service.tourSummary(id));
    }, [service, id]),
  );

  if (!summary) return <View style={styles.screen} />;

  const { members, expenses, transfers, balances, addsUp, payments, reopened } = summary;
  const name = (memberId: string) => members.find((m) => m.id === memberId)?.name ?? 'Someone';

  if (expenses.length === 0) {
    return (
      <View style={styles.screen}>
        <EmptyState title="Nothing to settle yet" body="Add some expenses first, then come back to even everyone out." />
      </View>
    );
  }

  function markPaid(payment: Payment) {
    const key = keyOf(payment);
    if (marked.current.has(key)) return;
    marked.current.add(key);
    try {
      service.recordPayment(id, payment.fromId, payment.toId, payment.amount, todayIso());
      setError('');
      setSummary(service.tourSummary(id));
    } catch (e) {
      marked.current.delete(key);
      setError(e instanceof Error ? e.message : 'Could not record the payment.');
    }
  }

  const paid = transfers.filter((t) => t.kind === 'payment');
  const imbalance = Math.abs(Object.values(balances).reduce((sum, b) => sum + b, 0));
  const allEven = Object.values(balances).every((b) => b === 0);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Settle up</Text>
      <Text style={text.say}>
        {payments.length === 0 && allEven ? 'Everyone is settled' : 'A few payments left to even everyone out'}
      </Text>

      {reopened ? (
        <Text style={styles.notice}>Payments were recorded, but balances changed. A few payments are needed again.</Text>
      ) : null}
      {error ? <Text accessibilityRole="alert" style={styles.warning}>{error}</Text> : null}

      {addsUp ? (
        <>
          {payments.map((p) => (
            <View key={keyOf(p)} style={styles.card}>
              <View style={styles.head}>
                <Text style={styles.who}>{`${name(p.fromId)} pays ${name(p.toId)}`}</Text>
                <Money value={Math.abs(p.amount)} />
              </View>
              <View style={styles.actions}>
                <Button
                  title="Pay with bKash"
                  variant="outline"
                  accessibilityLabel={`Pay with bKash, ${name(p.fromId)} to ${name(p.toId)}`}
                  style={styles.action}
                  onPress={() => void openBkash()}
                />
                <Button
                  title="Mark paid"
                  variant="teal"
                  accessibilityLabel={`Mark paid, ${name(p.fromId)} to ${name(p.toId)}`}
                  style={styles.action}
                  onPress={() => markPaid(p)}
                />
              </View>
            </View>
          ))}
          <Text style={[text.small, styles.check]}>{"Everyone's balances add up to ৳0"}</Text>
        </>
      ) : (
        <Text accessibilityRole="alert" style={styles.warning}>{`Balances do not add up by ${formatTaka(imbalance)}`}</Text>
      )}

      {paid.length > 0 ? (
        <View style={styles.paid}>
          <Text style={styles.section}>Paid</Text>
          {paid.map((t) => (
            <ListRow
              key={t.id}
              title={`${name(t.fromId)} paid ${name(t.toId)} ${formatTaka(t.amount)}`}
              subtitle={dayLabel(t.date)}
            />
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { padding: space.lg, paddingBottom: space.xl, gap: space.md },
  title: { ...text.title, paddingTop: 36 },
  card: { backgroundColor: colors.surface, borderRadius: radius.card, padding: space.lg, gap: space.md },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  who: { flex: 1, fontFamily: fontFamily.bold, fontSize: 16, color: colors.forest },
  actions: { flexDirection: 'row', gap: space.sm },
  action: { flex: 1 },
  check: { textAlign: 'center' },
  notice: { backgroundColor: colors.warnTint, borderRadius: radius.button, padding: space.md, fontFamily: fontFamily.semibold, fontSize: 13, color: colors.forest },
  warning: { backgroundColor: colors.owesTint, borderRadius: radius.button, padding: space.md, fontFamily: fontFamily.semibold, fontSize: 13, color: colors.owes },
  paid: { borderRadius: radius.card, overflow: 'hidden' },
  section: { fontFamily: fontFamily.extrabold, fontSize: 14, color: colors.forest, paddingVertical: space.sm },
});
