import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { dayLabel, todayIso } from '../../../src/features/expenses/dates';
import { PayerPicker } from '../../../src/features/expenses/pickers';
import { DiscardPrompt, useLeaveGuard } from '../../../src/features/forms/leaveGuard';
import { useFieldScroll } from '../../../src/features/forms/useFieldScroll';
import { formatTaka, parseTaka } from '../../../src/money/taka';
import type { Transfer } from '../../../src/money/types';
import { useTourService } from '../../../src/providers/providers';
import { useSnackbar } from '../../../src/providers/snackbar';
import { colors, fontFamily, fontSize, minTap, radius, space, text } from '../../../src/theme/tokens';
import { Button } from '../../../src/ui/Button';
import { DateField } from '../../../src/ui/DateField';
import { FieldMessage } from '../../../src/ui/FieldMessage';
import { ScreenHeader } from '../../../src/ui/ScreenHeader';
import { ListRow } from '../../../src/ui/ListRow';

type Field = 'amount' | 'holder' | 'giver';

/** Contributions, newest first (the repo lists them oldest first). */
const moneyIn = (transfers: Transfer[]) => transfers.filter((t) => t.kind === 'contribution').reverse();

export default function MoneyIn() {
  const router = useRouter();
  const service = useTourService();
  const insets = useSafeAreaInsets();
  const snackbar = useSnackbar();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [members] = useState(() => service.tourSummary(id).members.filter((m) => !m.removed));
  const holders = members.filter((m) => m.isPotHolder);
  const [received, setReceived] = useState(() => moneyIn(service.tourSummary(id).transfers));
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [listError, setListError] = useState('');
  const deleting = useRef(false);
  const nameOf = (memberId: string) => service.tourSummary(id).members.find((m) => m.id === memberId)?.name ?? 'Someone';

  const [amountText, setAmountText] = useState('');
  // With exactly one pot holder there is nothing to choose.
  const [toId, setToId] = useState(() => (holders.length === 1 ? holders[0].id : ''));
  const [fromId, setFromId] = useState('');
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [amountLeft, setAmountLeft] = useState(false);
  const [shown, setShown] = useState<Field | null>(null);
  const busy = useRef(false);

  const snapshot = JSON.stringify([amountText, toId, fromId, date, note]);
  const [initialSnapshot] = useState(snapshot);
  const guard = useLeaveGuard(snapshot !== initialSnapshot);
  const fields = useFieldScroll<Field>();

  useEffect(() => setError(''), [fromId, toId, amountText, date, note]);

  const amount = parseTaka(amountText);
  // The holder is left out of the givers, so nobody can give money to themselves.
  const givers = members.filter((m) => m.id !== toId);

  // In screen order; Save points at the first. With no pot holder at all, the note under
  // "Who holds it?" already explains what to do, so it gets no second message.
  const problems: { field: Field; message: string | null }[] = [];
  if (amount === null) problems.push({ field: 'amount', message: 'Enter an amount greater than zero.' });
  if (holders.length === 0) problems.push({ field: 'holder', message: null });
  else if (toId === '') problems.push({ field: 'holder', message: 'Choose who holds the money.' });
  if (fromId === '') problems.push({ field: 'giver', message: 'Choose who gave the money.' });
  const messageFor = (field: Field) => (shown === field ? (problems.find((p) => p.field === field)?.message ?? null) : null);
  const amountMessage =
    amountLeft && amountText.trim() !== '' && amount === null ? 'Enter an amount greater than zero.' : messageFor('amount');

  function pickHolder(holderId: string) {
    setToId(holderId);
    if (fromId === holderId) setFromId('');
  }

  function save() {
    if (busy.current) return;
    const first = problems[0];
    if (first || amount === null) {
      if (first) {
        setShown(first.field);
        fields.scrollTo(first.field);
      }
      return;
    }
    busy.current = true;
    setSaving(true);
    try {
      service.recordContribution(id, fromId, toId, amount, date, note.trim());
      snackbar.show(`Money in saved · ${formatTaka(amount)}`);
      guard.leave(() => router.back());
    } catch (e) {
      busy.current = false;
      setSaving(false);
      setError(e instanceof Error ? e.message : 'Could not record the money.');
    }
  }

  function deleteMoneyIn(transferId: string) {
    // Guard a double tap: only delete money in that is still recorded.
    const summary = service.tourSummary(id);
    if (deleting.current || !summary.transfers.some((t) => t.id === transferId)) return;
    deleting.current = true;
    try {
      service.deleteTransfer(transferId);
      setListError('');
    } catch (e) {
      setListError(e instanceof Error ? e.message : 'Could not delete the money in.');
    } finally {
      deleting.current = false;
      setConfirmDeleteId(null);
      setReceived(moneyIn(service.tourSummary(id).transfers));
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView ref={fields.scrollRef} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader title="Record money in" subtitle="Cash someone gave to the person holding the pot." onBack={guard.back} />

        <View style={styles.amountRow} onLayout={fields.at('amount')}>
          <Text style={styles.currency} maxFontSizeMultiplier={1.3}>
            ৳
          </Text>
          <TextInput
            accessibilityLabel="Amount"
            value={amountText}
            onChangeText={(v) => {
              setAmountText(v);
              setAmountLeft(false);
              if (shown === 'amount') setShown(null);
            }}
            onBlur={() => setAmountLeft(true)}
            maxFontSizeMultiplier={1.3}
            selectTextOnFocus
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={colors.grey}
            style={styles.amountInput}
          />
        </View>
        <FieldMessage message={amountMessage} />

        <View style={styles.field} onLayout={fields.at('holder')}>
          <Text style={styles.label}>Who holds it?</Text>
          {holders.length === 0 ? (
            <View style={styles.noHolder}>
              <Text style={styles.error}>Mark someone as holding the pot on the People tab first.</Text>
              <Button
                title="Go to People"
                variant="outline"
                style={styles.small}
                onPress={() => router.push(`/tour/${id}/people`)}
              />
            </View>
          ) : (
            <PayerPicker people={holders} payerId={toId} onPick={pickHolder} labelPrefix="Held by" />
          )}
          <FieldMessage message={messageFor('holder')} />
        </View>

        <View style={styles.field} onLayout={fields.at('giver')}>
          <Text style={styles.label}>Who gave the money?</Text>
          <PayerPicker people={givers} payerId={fromId} onPick={setFromId} labelPrefix="Given by" />
          <FieldMessage message={messageFor('giver')} />
        </View>

        <Text style={styles.label}>Date</Text>
        <DateField label="Date" value={date} onChange={(v) => v && setDate(v)} shortcuts={['today', 'yesterday']} />

        <Text style={styles.label}>Note (optional)</Text>
        <TextInput
          accessibilityLabel="Note"
          value={note}
          onChangeText={setNote}
          returnKeyType="done"
          placeholder="e.g. First instalment"
          placeholderTextColor={colors.grey}
          style={styles.input}
        />

        {received.length > 0 ? (
          <View style={styles.list}>
            <Text style={styles.section}>Money in so far</Text>
            <View style={styles.listError}>
              <FieldMessage message={listError} />
            </View>
            {received.map((t) => {
              const line = `${nameOf(t.fromId)} → ${nameOf(t.toId)} ${formatTaka(t.amount)}`;
              return (
                <View key={t.id}>
                  <ListRow
                    title={line}
                    subtitle={t.note ? `${dayLabel(t.date)} · ${t.note}` : dayLabel(t.date)}
                    right={
                      confirmDeleteId === t.id ? null : (
                        <Button
                          title="Delete"
                          variant="outline"
                          accessibilityLabel={`Delete money in, ${line}`}
                          style={styles.small}
                          onPress={() => setConfirmDeleteId(t.id)}
                        />
                      )
                    }
                  />
                  {confirmDeleteId === t.id ? (
                    <View accessibilityLiveRegion="polite" style={styles.confirm}>
                      <Text style={[text.body, styles.confirmText]}>Delete this money in?</Text>
                      <Button title="Cancel" variant="outline" style={styles.small} onPress={() => setConfirmDeleteId(null)} />
                      <Button title="Yes, delete" style={styles.small} onPress={() => deleteMoneyIn(t.id)} />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : null}
      </ScrollView>

      <View testID="form-footer" style={[styles.footer, { paddingBottom: insets.bottom + space.lg }]}>
        {/* Next to Save, so it is in view whichever way the user tried to leave. */}
        {guard.asking ? <DiscardPrompt onKeep={guard.keepEditing} onDiscard={guard.discard} /> : null}
        <FieldMessage message={error} />
        <Button title="Save" accessibilityLabel="Save money in" variant="teal" onPress={save} disabled={saving} />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { padding: space.lg, paddingTop: 0, paddingBottom: space.xl, gap: space.sm },
  field: { gap: space.sm },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  currency: { fontFamily: fontFamily.extrabold, fontSize: fontSize.amount, color: colors.forest },
  amountInput: { flex: 1, minHeight: 64, fontFamily: fontFamily.extrabold, fontSize: fontSize.amount, color: colors.forest },
  label: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.forest, marginTop: space.sm },
  input: {
    minHeight: minTap,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    fontFamily: fontFamily.medium,
    fontSize: 15,
    color: colors.forest,
  },
  noHolder: { gap: space.sm, alignItems: 'flex-start' },
  list: { marginTop: space.lg, borderRadius: radius.card, overflow: 'hidden', backgroundColor: colors.surface },
  section: { fontFamily: fontFamily.extrabold, fontSize: fontSize.callout, color: colors.forest, padding: space.md },
  small: { minHeight: minTap, paddingHorizontal: space.md },
  confirm: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md },
  confirmText: { flex: 1 },
  listError: { paddingHorizontal: space.md },
  error: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.owes },
  footer: { padding: space.lg, gap: space.sm, backgroundColor: colors.sand, borderTopWidth: 1, borderTopColor: colors.line },
});
