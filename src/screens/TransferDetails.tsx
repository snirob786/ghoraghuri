import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dayLabel } from '../features/expenses/dates';
import { DiscardPrompt, useLeaveGuard } from '../features/forms/leaveGuard';
import { formatTaka, parseTaka, plainTaka } from '../money/taka';
import { useLocalSearchParams, useRouter } from '../navigation/router';
import { useTourService } from '../providers/providers';
import { useSnackbar } from '../providers/snackbar';
import { colors, fontFamily, fontSize, radius, space, text } from '../theme/tokens';
import { Button } from '../ui/Button';
import { DateField } from '../ui/DateField';
import { FieldMessage } from '../ui/FieldMessage';
import { NoteField } from '../ui/NoteField';
import { PhotoField } from '../ui/PhotoField';
import { ScreenHeader } from '../ui/ScreenHeader';

/** A money entry's note and photos. An advance (money added to the budget) can also change amount and date; a payment between people cannot. */
export default function TransferDetails() {
  const router = useRouter();
  const service = useTourService();
  const insets = useSafeAreaInsets();
  const snackbar = useSnackbar();
  const { id, transferId } = useLocalSearchParams<{ id: string; transferId: string }>();
  const [summary] = useState(() => service.tourSummary(id));
  const transfer = summary.transfers.find((t) => t.id === transferId);
  const [note, setNote] = useState(transfer?.note ?? '');
  const [photos, setPhotos] = useState<string[]>(() => (transfer ? service.photos('transfer', transfer.id).map((p) => p.file) : []));
  const [amountText, setAmountText] = useState(transfer ? plainTaka(transfer.amount) : '');
  const [date, setDate] = useState(transfer?.date ?? '');
  const [error, setError] = useState('');
  const [initial] = useState(() => JSON.stringify([note, photos, amountText, date]));
  const guard = useLeaveGuard(JSON.stringify([note, photos, amountText, date]) !== initial);

  if (!transfer) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Details" onBack={() => router.back()} />
        <View style={styles.content}><Text style={text.body}>This entry is no longer there.</Text></View>
      </View>
    );
  }

  const name = (memberId: string) => summary.members.find((m) => m.id === memberId)?.name ?? 'Someone';
  const line = transfer.kind === 'payment'
    ? `${name(transfer.fromId)} paid ${name(transfer.toId)}`
    : transfer.fromId === transfer.toId ? `${name(transfer.fromId)} added their own money` : `${name(transfer.fromId)} gave ${name(transfer.toId)}`;

  const advance = transfer.kind === 'contribution';

  function save() {
    try {
      if (advance) {
        const amount = parseTaka(amountText);
        if (amount === null) {
          setError('Enter an amount greater than zero.');
          return;
        }
        service.updateContribution(transfer!.id, amount, date);
      }
      service.setTransferNote(transfer!.id, note);
      const photosKept = service.trySetPhotos(id, 'transfer', transfer!.id, photos);
      snackbar.show(photosKept ? 'Details saved' : 'Note saved. The photos could not be saved: try adding them again.');
      guard.leave(() => router.back());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the details.');
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScreenHeader title={transfer.kind === 'payment' ? 'Payment details' : 'Budget details'} onBack={guard.back} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.summary}>
          <Text style={styles.line}>{line}</Text>
          {advance ? null : <Text style={styles.amount}>{formatTaka(transfer.amount)}</Text>}
          {advance ? null : <Text style={text.small}>{dayLabel(transfer.date)}</Text>}
        </View>
        {advance ? (
          <>
            <View style={styles.amountRow}>
              <Text style={styles.currency} maxFontSizeMultiplier={1.3}>৳</Text>
              <TextInput
                accessibilityLabel="Amount"
                value={amountText}
                onChangeText={(v) => {
                  setAmountText(v);
                  setError('');
                }}
                maxFontSizeMultiplier={1.3}
                selectTextOnFocus
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={colors.grey}
                style={styles.amountInput}
              />
            </View>
            <Text style={styles.label}>Date</Text>
            <DateField label="Date" value={date} onChange={(v) => v && setDate(v)} shortcuts={['today', 'yesterday']} />
          </>
        ) : null}
        <NoteField value={note} onChange={setNote} placeholder="e.g. Sent by bKash, ref 4F2A" />
        <PhotoField files={photos} onChange={setPhotos} />
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + space.lg }]}>
        {guard.asking ? <DiscardPrompt onKeep={guard.keepEditing} onDiscard={guard.discard} /> : null}
        <FieldMessage message={error} />
        <Button title="Save details" variant="teal" onPress={save} />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { padding: space.lg, paddingBottom: space.xl, gap: space.sm },
  summary: { backgroundColor: colors.surface, borderRadius: radius.card, padding: space.lg, gap: space.xs },
  line: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.forest },
  amount: { fontFamily: fontFamily.extrabold, fontSize: fontSize.headline, color: colors.forest },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  currency: { fontFamily: fontFamily.extrabold, fontSize: fontSize.amount, color: colors.forest },
  amountInput: { flex: 1, minHeight: 64, fontFamily: fontFamily.extrabold, fontSize: fontSize.amount, color: colors.forest },
  label: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.forest, marginTop: space.sm },
  footer: { padding: space.lg, gap: space.sm, backgroundColor: colors.sand, borderTopWidth: 1, borderTopColor: colors.line },
});
