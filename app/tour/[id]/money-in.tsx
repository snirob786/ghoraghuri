import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { dayLabel, isRealDate, todayIso } from '../../../src/features/expenses/dates';
import { PayerPicker } from '../../../src/features/expenses/pickers';
import { parseTaka } from '../../../src/money/taka';
import { useTourService } from '../../../src/providers/providers';
import { colors, fontFamily, minTap, radius, space, text } from '../../../src/theme/tokens';
import { Button } from '../../../src/ui/Button';
import { Icon } from '../../../src/ui/Icon';

export default function MoneyIn() {
  const router = useRouter();
  const service = useTourService();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [members] = useState(() => service.tourSummary(id).members.filter((m) => !m.removed));
  const holders = members.filter((m) => m.isPotHolder);

  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);

  useEffect(() => setError(''), [fromId, toId, amountText, date, note]);

  const amount = parseTaka(amountText);
  const amountInvalid = amountText.trim() !== '' && amount === null;
  const dateOk = isRealDate(date.trim());
  const samePerson = fromId !== '' && fromId === toId;
  const canSave = amount !== null && fromId !== '' && toId !== '' && !samePerson && dateOk;

  function save() {
    if (amount === null || busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      service.recordContribution(id, fromId, toId, amount, date.trim(), note.trim());
      router.back();
    } catch (e) {
      busy.current = false;
      setSaving(false);
      setError(e instanceof Error ? e.message : 'Could not record the money.');
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.top}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}>
            <Icon icon={ArrowLeft} />
          </Pressable>
          <Text style={text.title}>Record money in</Text>
        </View>

        <Text style={styles.label}>Who gave the money?</Text>
        <PayerPicker people={members} payerId={fromId} onPick={setFromId} labelPrefix="Given by" />

        <Text style={styles.label}>Who holds it?</Text>
        {holders.length === 0 ? (
          <Text style={styles.error}>Mark someone as holding the pot on the People tab first.</Text>
        ) : (
          <PayerPicker people={holders} payerId={toId} onPick={setToId} labelPrefix="Held by" />
        )}
        {samePerson ? (
          <Text accessibilityRole="alert" style={styles.error}>The giver and the holder must be different people.</Text>
        ) : null}

        <View style={styles.amountRow}>
          <Text style={styles.currency}>৳</Text>
          <TextInput
            accessibilityLabel="Amount"
            value={amountText}
            onChangeText={setAmountText}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={colors.muted}
            style={styles.amountInput}
          />
        </View>
        {amountInvalid ? <Text accessibilityRole="alert" style={styles.error}>Enter an amount greater than zero.</Text> : null}

        <Text style={styles.label}>Date</Text>
        <TextInput
          accessibilityLabel="Date"
          value={date}
          onChangeText={setDate}
          placeholder="YYYY-MM-DD"
          placeholderTextColor={colors.muted}
          style={styles.input}
        />
        {dateOk ? <Text style={text.small}>{dayLabel(date.trim())}</Text> : <Text style={styles.error}>Date must look like YYYY-MM-DD.</Text>}

        <Text style={styles.label}>Note (optional)</Text>
        <TextInput
          accessibilityLabel="Note"
          value={note}
          onChangeText={setNote}
          placeholder="e.g. First instalment"
          placeholderTextColor={colors.muted}
          style={styles.input}
        />
      </ScrollView>

      <View style={styles.footer}>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <Button
          title="Save"
          accessibilityLabel="Save money in"
          variant="teal"
          onPress={save}
          disabled={!canSave || saving || holders.length === 0}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { padding: space.lg, paddingBottom: space.xl, gap: space.sm },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingTop: 28 },
  back: { width: minTap, height: minTap, alignItems: 'center', justifyContent: 'center' },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm },
  currency: { fontFamily: fontFamily.extrabold, fontSize: 40, color: colors.forest },
  amountInput: { flex: 1, minHeight: 64, fontFamily: fontFamily.extrabold, fontSize: 40, color: colors.forest },
  label: { fontFamily: fontFamily.bold, fontSize: 13, color: colors.forest, marginTop: space.sm },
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
  error: { fontFamily: fontFamily.semibold, fontSize: 13, color: colors.owes },
  footer: { padding: space.lg, gap: space.sm, backgroundColor: colors.sand, borderTopWidth: 1, borderTopColor: colors.line },
});
