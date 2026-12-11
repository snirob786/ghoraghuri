import { useFocusEffect, useLocalSearchParams, useRouter } from '../navigation/router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Trash2 } from 'lucide-react-native';
import { dayLabel, todayIso } from '../features/expenses/dates';
import { PayerPicker } from '../features/expenses/pickers';
import { DiscardPrompt, useLeaveGuard } from '../features/forms/leaveGuard';
import { useFieldScroll } from '../features/forms/useFieldScroll';
import { formatTaka, parseTaka } from '../money/taka';
import type { Transfer } from '../money/types';
import { useTourService } from '../providers/providers';
import { useSnackbar } from '../providers/snackbar';
import { colors, fontFamily, fontSize, minTap, radius, space, text } from '../theme/tokens';
import { Button } from '../ui/Button';
import { DateField } from '../ui/DateField';
import { FieldMessage } from '../ui/FieldMessage';
import { ScreenHeader } from '../ui/ScreenHeader';
import { extraLine } from '../ui/extraLine';
import { Icon } from '../ui/Icon';
import { ListRow } from '../ui/ListRow';
import { ripple } from '../ui/press';
import { NoteField } from '../ui/NoteField';
import { PhotoField } from '../ui/PhotoField';

type Field = 'amount' | 'holder' | 'giver';

/** Contributions, newest first (the repo lists them oldest first). */
const moneyIn = (transfers: Transfer[]) => transfers.filter((t) => t.kind === 'contribution').reverse();

export default function MoneyIn() {
  const router = useRouter();
  const service = useTourService();
  const insets = useSafeAreaInsets();
  const snackbar = useSnackbar();
  // Opened from a person's + button, the form starts with them as the giver.
  const { id, fromId: fromParam } = useLocalSearchParams<{ id: string; fromId?: string }>();
  const [members] = useState(() => service.tourSummary(id).members.filter((m) => !m.removed));
  const holders = members.filter((m) => m.isPotHolder);
  const [received, setReceived] = useState(() => moneyIn(service.tourSummary(id).transfers));
  // Details (note, photos) is edited on another screen, so the list reloads whenever this one is shown again.
  useFocusEffect(useCallback(() => setReceived(moneyIn(service.tourSummary(id).transfers)), [service, id]));
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [listError, setListError] = useState('');
  const deleting = useRef(false);
  const nameOf = (memberId: string) => service.tourSummary(id).members.find((m) => m.id === memberId)?.name ?? 'Someone';

  const [amountText, setAmountText] = useState('');
  // With exactly one pot holder there is nothing to choose.
  const [toId, setToId] = useState(() => (holders.length === 1 ? holders[0].id : ''));
  const [fromId, setFromId] = useState(fromParam ?? '');
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [amountLeft, setAmountLeft] = useState(false);
  const [shown, setShown] = useState<Field | null>(null);
  const busy = useRef(false);

  const snapshot = JSON.stringify([amountText, toId, fromId, date, note, photos]);
  const [initialSnapshot] = useState(snapshot);
  const guard = useLeaveGuard(snapshot !== initialSnapshot);
  const fields = useFieldScroll<Field>();

  useEffect(() => setError(''), [fromId, toId, amountText, date, note, photos]);

  const amount = parseTaka(amountText);
  // The treasurer may add their own money too; that is a contribution from them to themselves.
  const givers = members;

  // In screen order; Save points at the first. With no pot holder at all, the note under
  // "Who holds it?" already explains what to do, so it gets no second message.
  const problems: { field: Field; message: string | null }[] = [];
  if (amount === null) problems.push({ field: 'amount', message: 'Enter an amount greater than zero.' });
  if (holders.length === 0) problems.push({ field: 'holder', message: null });
  else if (toId === '') problems.push({ field: 'holder', message: 'Choose who keeps the money.' });
  if (fromId === '') problems.push({ field: 'giver', message: 'Choose who gave the money.' });
  const messageFor = (field: Field) => (shown === field ? (problems.find((p) => p.field === field)?.message ?? null) : null);
  const amountMessage =
    amountLeft && amountText.trim() !== '' && amount === null ? 'Enter an amount greater than zero.' : messageFor('amount');

  const pickHolder = setToId;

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
      const saved = service.recordContribution(id, fromId, toId, amount, date, note);
      const photosKept = service.trySetPhotos(id, 'transfer', saved.id, photos);
      snackbar.show(`Added to treasure · ${formatTaka(amount)}${photosKept ? '' : '. The photos could not be saved: open Details to add them again.'}`);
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
      setListError(e instanceof Error ? e.message : 'Could not remove it from the budget.');
    } finally {
      deleting.current = false;
      setConfirmDeleteId(null);
      setReceived(moneyIn(service.tourSummary(id).transfers));
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScreenHeader title="Add to treasure" subtitle="Cash handed to the treasurer, who pays from it during the tour." onBack={guard.back} />
      <ScrollView ref={fields.scrollRef} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">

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
          <Text style={styles.label}>Who keeps it? (treasurer)</Text>
          {holders.length === 0 ? (
            <View style={styles.noHolder}>
              <Text style={styles.error}>Choose a treasurer on the People tab first.</Text>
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

        <NoteField value={note} onChange={setNote} placeholder="e.g. First instalment" />
        <PhotoField files={photos} onChange={setPhotos} />

        {received.length > 0 ? (
          <View style={styles.list}>
            <Text style={styles.section}>Added to the budget so far</Text>
            <View style={styles.listError}>
              <FieldMessage message={listError} />
            </View>
            {received.map((t) => {
              const line =
                t.fromId === t.toId
                  ? `${nameOf(t.fromId)} added ${formatTaka(t.amount)} of their own`
                  : `${nameOf(t.fromId)} → ${nameOf(t.toId)} ${formatTaka(t.amount)}`;
              return (
                <View key={t.id}>
                  <ListRow
                    title={line}
                    subtitle={t.note ? `${dayLabel(t.date)} · ${t.note}` : dayLabel(t.date)}
                    detail={extraLine('', service.photos('transfer', t.id).length)}
                    // The row opens the details (note, photos); delete is a small icon so the text keeps the width.
                    accessibilityLabel={`Details, ${line}`}
                    onPress={() => router.push(`/tour/${id}/transfer?transferId=${t.id}`)}
                    after={
                      confirmDeleteId === t.id ? null : (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove from budget, ${line}`}
                          onPress={() => setConfirmDeleteId(t.id)}
                          android_ripple={{ ...ripple, borderless: true }}
                          hitSlop={4}
                          style={styles.trash}
                        >
                          <Icon icon={Trash2} size={20} color={colors.muted} />
                        </Pressable>
                      )
                    }
                  />
                  {confirmDeleteId === t.id ? (
                    <View accessibilityLiveRegion="polite" style={styles.confirm}>
                      <Text style={[text.body, styles.confirmText]}>Remove this from the budget?</Text>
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
        <Button title="Save" accessibilityLabel="Save to budget" variant="teal" onPress={save} disabled={saving} />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { padding: space.lg, paddingBottom: space.xl, gap: space.sm },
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
  trash: { width: minTap, height: minTap, alignItems: 'center', justifyContent: 'center' },
  small: { minHeight: minTap, paddingHorizontal: space.md },
  confirm: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md },
  confirmText: { flex: 1 },
  listError: { paddingHorizontal: space.md },
  error: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.owes },
  footer: { padding: space.lg, gap: space.sm, backgroundColor: colors.sand, borderTopWidth: 1, borderTopColor: colors.line },
});
