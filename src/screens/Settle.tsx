import { useFocusEffect, useLocalSearchParams, useRouter } from '../navigation/router';
import Clipboard from '@react-native-clipboard/clipboard';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { dayLabel, todayIso } from '../features/expenses/dates';
import type { Payment } from '../money/settle';
import { formatTaka, parseTaka, plainTaka } from '../money/taka';
import { openBkash } from '../platform/bkash';
import { useTourService } from '../providers/providers';
import { useSnackbar } from '../providers/snackbar';
import type { TourSummary } from '../services/tourService';
import { isEmptyTour } from '../summary/format';
import { colors, fontFamily, fontSize, minTap, radius, space, text } from '../theme/tokens';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { extraLine } from '../ui/extraLine';
import { ListRow } from '../ui/ListRow';
import { Money } from '../ui/Money';
import { ScreenHeader } from '../ui/ScreenHeader';
import { SummaryHeadline, SummaryPanel } from '../ui/Summary';

const keyOf = (p: Payment) => `${p.fromId}:${p.toId}:${p.amount}`;

export default function Settle() {
  const router = useRouter();
  const service = useTourService();
  const snackbar = useSnackbar();
  const { dismissAction } = snackbar;
  const { id } = useLocalSearchParams<{ id: string }>();
  const [summary, setSummary] = useState<TourSummary | null>(null);
  const [tourName, setTourName] = useState('');
  const [error, setError] = useState('');
  const [confirmUndoId, setConfirmUndoId] = useState<string | null>(null);
  // A payment of part of what is planned: which row is open, and what was typed.
  const [partKey, setPartKey] = useState<string | null>(null);
  const [partText, setPartText] = useState('');
  const [partError, setPartError] = useState('');
  const undoing = useRef(false);

  useFocusEffect(
    useCallback(() => {
      setSummary(service.tourSummary(id));
      setTourName(service.getTour(id)?.name ?? '');
      setConfirmUndoId(null);
      // Undo refreshes only this screen, so it must not outlive it.
      return dismissAction;
    }, [service, id, dismissAction]),
  );

  if (!summary) return <View style={styles.screen} />;

  const { members, transfers, balances, due, addsUp, payments, reopened } = summary;
  const name = (memberId: string) => members.find((m) => m.id === memberId)?.name ?? 'Someone';
  const header = <ScreenHeader eyebrow={tourName} title="Settle up" />;

  if (isEmptyTour(summary)) {
    return (
      <View style={styles.screen}>
        {header}
        <EmptyState title="Nothing to settle yet" body="Add an expense or add to the treasure first, then come back to even everyone out.">
          <Button title="Add expense" onPress={() => router.push(`/tour/${id}/expense-form`)} />
        </EmptyState>
      </View>
    );
  }

  function markPaid(payment: Payment) {
    // Check against the live plan so a repeated tap on a stale row cannot record twice.
    const key = keyOf(payment);
    if (!service.tourSummary(id).payments.some((p) => keyOf(p) === key)) return;
    try {
      const paidNow = service.recordPayment(id, payment.fromId, payment.toId, payment.amount, todayIso());
      setError('');
      setSummary(service.tourSummary(id));
      snackbar.show(`${name(payment.fromId)} paid ${name(payment.toId)} ${formatTaka(payment.amount)}`, {
        label: 'Undo',
        onPress: () => undoPayment(paidNow.id),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not record the payment.');
    }
  }

  /** Records part of a planned payment; what is left stays on the plan. */
  function markPartPaid(payment: Payment) {
    const planned = Math.abs(payment.amount);
    const amount = parseTaka(partText);
    if (amount === null || amount <= 0) return setPartError('Enter how much was paid, like 500.');
    if (amount > planned) return setPartError(`That is more than the ${formatTaka(planned)} planned. Use Mark paid for the whole amount.`);
    if (amount === planned) {
      setPartKey(null);
      return markPaid(payment);
    }
    try {
      const paidNow = service.recordPayment(id, payment.fromId, payment.toId, amount, todayIso());
      setPartKey(null);
      setPartError('');
      setError('');
      setSummary(service.tourSummary(id));
      snackbar.show(`${name(payment.fromId)} paid ${name(payment.toId)} ${formatTaka(amount)} of ${formatTaka(planned)}`, {
        label: 'Undo',
        onPress: () => undoPayment(paidNow.id),
      });
    } catch (e) {
      setPartError(e instanceof Error ? e.message : 'Could not record the payment.');
    }
  }

  // Copy the amount first, so it can be pasted into bKash's amount box.
  async function payWithBkash(payment: Payment) {
    const amount = Math.abs(payment.amount);
    try {
      await Clipboard.setString(plainTaka(amount));
      snackbar.show(`${formatTaka(amount)} copied — paste it in bKash`);
    } catch {
      // Copying is a convenience: bKash still opens.
    }
    await openBkash();
  }

  function undoPayment(transferId: string) {
    // Guard a double tap: only delete a payment that is still recorded.
    if (undoing.current || !service.tourSummary(id).transfers.some((t) => t.id === transferId)) return;
    undoing.current = true;
    try {
      service.deleteTransfer(transferId);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not undo the payment.');
    } finally {
      undoing.current = false;
      setConfirmUndoId(null);
      setSummary(service.tourSummary(id));
    }
  }

  const paid = transfers.filter((t) => t.kind === 'payment');
  const imbalance = Math.abs(Object.values(balances).reduce((sum, b) => sum + b, 0) + due);
  const allEven = Object.values(balances).every((b) => b === 0);

  return (
    <View style={styles.screen}>
    {header}
    <ScrollView style={styles.screen}>
      {addsUp ? (
        <SummaryPanel>
          <SummaryHeadline>
            {due > 0
              ? `Still to pay the sellers: ${formatTaka(due)}`
              : payments.length === 0 && allEven
              ? summary.settled ? 'Everyone is settled' : 'Everyone is even'
              : `${payments.length} ${payments.length === 1 ? 'payment' : 'payments'} left to even everyone out`}
          </SummaryHeadline>
        </SummaryPanel>
      ) : null}
      <View style={styles.content}>

      {reopened ? (
        <Text style={styles.notice}>Payments were recorded, but balances changed. A few payments are needed again.</Text>
      ) : null}
      <View accessibilityLiveRegion="polite">
        {error ? <Text accessibilityRole="alert" style={styles.warning}>{error}</Text> : null}
      </View>

      {addsUp ? (
        <>
          {payments.map((p) => (
            <View key={keyOf(p)} style={styles.card}>
              <View style={styles.head}>
                <Text style={styles.who}>{`${name(p.fromId)} pays ${name(p.toId)}`}</Text>
                <Money value={Math.abs(p.amount)} style={styles.payAmount} />
              </View>
              <View style={styles.actions}>
                <Button
                  title="Pay with bKash"
                  variant="outline"
                  accessibilityLabel={`Pay with bKash, ${name(p.fromId)} to ${name(p.toId)}`}
                  style={styles.action}
                  onPress={() => void payWithBkash(p)}
                />
                <Button
                  title="Mark paid"
                  variant="teal"
                  accessibilityLabel={`Mark paid, ${name(p.fromId)} to ${name(p.toId)}`}
                  style={styles.action}
                  onPress={() => markPaid(p)}
                />
              </View>
              {partKey === keyOf(p) ? (
                <View style={styles.part}>
                  <TextInput
                    value={partText}
                    onChangeText={(v) => {
                      setPartText(v);
                      setPartError('');
                    }}
                    accessibilityLabel={`Amount paid, ${name(p.fromId)} to ${name(p.toId)}`}
                    keyboardType="decimal-pad"
                    autoFocus
                    placeholder="0"
                    placeholderTextColor={colors.grey}
                    style={styles.partInput}
                  />
                  {partError ? <Text accessibilityRole="alert" style={styles.warning}>{partError}</Text> : null}
                  <View style={styles.actions}>
                    <Button title="Cancel" variant="outline" style={styles.action} onPress={() => setPartKey(null)} />
                    <Button
                      title="Save part"
                      variant="teal"
                      accessibilityLabel={`Save part paid, ${name(p.fromId)} to ${name(p.toId)}`}
                      style={styles.action}
                      onPress={() => markPartPaid(p)}
                    />
                  </View>
                </View>
              ) : (
                <Button
                  title="Paid part of it"
                  variant="quiet"
                  accessibilityLabel={`Paid part of it, ${name(p.fromId)} to ${name(p.toId)}`}
                  onPress={() => {
                    setPartKey(keyOf(p));
                    setPartText('');
                    setPartError('');
                  }}
                />
              )}
            </View>
          ))}
          {due > 0 ? (
            <Text style={[text.small, styles.check]}>Settling up starts once the sellers are paid. Pay them from the budget or by whoever is at the counter, then record it on the expense.</Text>
          ) : (
            <Text style={[text.small, styles.check]}>{"Everyone's balances add up to ৳0"}</Text>
          )}
        </>
      ) : (
        <Text accessibilityRole="alert" style={styles.warning}>{`Balances do not add up by ${formatTaka(imbalance)}`}</Text>
      )}

      <View style={styles.paid}>
        <Text accessibilityRole="header" style={styles.section}>Everyone</Text>
        {members.filter((m) => !m.removed || (balances[m.id] ?? 0) !== 0).map((m) => {
          const b = balances[m.id] ?? 0;
          const status = summary.settled
            ? 'Settled'
            : b === 0
              ? (paid.some((t) => t.fromId === m.id || t.toId === m.id) ? 'Settled' : 'Even')
              : b < 0
                ? `Pays ${formatTaka(-b)}`
                : `Gets ${formatTaka(b)}`;
          return (
            <ListRow
              key={m.id}
              title={m.isOwner ? `${m.name} (you)` : m.name}
              subtitle={status}
              accessibilityLabel={`${m.name}, ${status}, details`}
              right={<Money value={b} signed settled={summary.settled} />}
              onPress={() => router.push(`/tour/${id}/person?memberId=${m.id}`)}
            />
          );
        })}
      </View>

      {paid.length > 0 ? (
        <View style={styles.paid}>
          <Text style={styles.section}>Paid</Text>
          {paid.map((t) => (
            <View key={t.id}>
              <ListRow
                title={`${name(t.fromId)} paid ${name(t.toId)} ${formatTaka(t.amount)}`}
                subtitle={dayLabel(t.date)}
                detail={extraLine(t.note, service.photos('transfer', t.id).length)}
                right={
                  confirmUndoId === t.id ? null : (
                    <View style={styles.rowButtons}>
                    <Button
                      title="Details"
                      variant="outline"
                      accessibilityLabel={`Details, ${name(t.fromId)} paid ${name(t.toId)} ${formatTaka(t.amount)}`}
                      style={styles.small}
                      onPress={() => router.push(`/tour/${id}/transfer?transferId=${t.id}`)}
                    />
                    <Button
                      title="Undo"
                      variant="outline"
                      accessibilityLabel={`Undo payment, ${name(t.fromId)} to ${name(t.toId)} ${formatTaka(t.amount)}`}
                      style={styles.small}
                      onPress={() => setConfirmUndoId(t.id)}
                    />
                    </View>
                  )
                }
              />
              {confirmUndoId === t.id ? (
                <View accessibilityLiveRegion="polite" style={styles.confirm}>
                  <Text style={[text.body, styles.confirmText]}>Undo this payment?</Text>
                  <Button title="Cancel" variant="outline" style={styles.small} onPress={() => setConfirmUndoId(null)} />
                  <Button title="Yes, undo" style={styles.small} onPress={() => undoPayment(t.id)} />
                </View>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
      </View>
    </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { padding: space.lg, paddingBottom: space.xl, gap: space.md },
  card: { backgroundColor: colors.surface, borderRadius: radius.card, padding: space.lg, gap: space.md },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  who: { flex: 1, fontFamily: fontFamily.bold, fontSize: fontSize.body, color: colors.forest },
  payAmount: { fontSize: fontSize.large },
  actions: { flexDirection: 'row', gap: space.sm },
  part: { gap: space.sm },
  partInput: {
    minHeight: minTap, paddingHorizontal: space.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.button,
    backgroundColor: colors.sand, fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.forest,
  },
  action: { flex: 1 },
  check: { textAlign: 'center' },
  notice: { backgroundColor: colors.warnTint, borderRadius: radius.button, padding: space.md, fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.forest },
  warning: { backgroundColor: colors.owesTint, borderRadius: radius.button, padding: space.md, fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.owes },
  rowButtons: { flexDirection: 'row', gap: space.sm },
  paid: { borderRadius: radius.card, overflow: 'hidden' },
  small: { minHeight: minTap, paddingHorizontal: space.md },
  confirm: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, backgroundColor: colors.surface },
  confirmText: { flex: 1 },
  section: { fontFamily: fontFamily.extrabold, fontSize: fontSize.callout, color: colors.forest, paddingVertical: space.sm },
});
