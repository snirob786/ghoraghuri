import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { todayIso } from '../../../src/features/expenses/dates';
import { DiscardPrompt, useLeaveGuard } from '../../../src/features/forms/leaveGuard';
import { useFieldScroll } from '../../../src/features/forms/useFieldScroll';
import { CategoryPicker, PayerPicker } from '../../../src/features/expenses/pickers';
import { SplitSection } from '../../../src/features/expenses/SplitSection';
import { DEFAULT_CATEGORIES } from '../../../src/money/categories';
import { checkCustomSplit, equalSplit } from '../../../src/money/split';
import { asciiDigits, formatTaka, parseTaka, plainTaka as plainAmount } from '../../../src/money/taka';
import type { Paisa } from '../../../src/money/types';
import { useTourService } from '../../../src/providers/providers';
import { useSnackbar } from '../../../src/providers/snackbar';
import { colors, fontFamily, fontSize, minTap, radius, space, text } from '../../../src/theme/tokens';
import { Button } from '../../../src/ui/Button';
import { DateField } from '../../../src/ui/DateField';
import { FieldMessage } from '../../../src/ui/FieldMessage';
import { ScreenHeader } from '../../../src/ui/ScreenHeader';

/** A custom share box may be left blank or 0 (counts as 0); anything unreadable is null. */
function parseShare(value: string): Paisa | null {
  if (/^[৳,\s]*0*(\.0{0,2})?$/.test(asciiDigits(value))) return 0;
  return parseTaka(value);
}

type Field = 'amount' | 'title' | 'payer' | 'split';


export default function ExpenseForm() {
  const router = useRouter();
  const service = useTourService();
  const insets = useSafeAreaInsets();
  const snackbar = useSnackbar();
  const { id, expenseId } = useLocalSearchParams<{ id: string; expenseId?: string }>();
  const [summary] = useState(() => service.tourSummary(id));
  const existing = expenseId ? summary.expenses.find((e) => e.id === expenseId) : undefined;

  // Active members, plus anyone already on the expense being edited so editing never drops them.
  const people = summary.members
    .filter((m) => !m.removed || (existing && (existing.payerId === m.id || m.id in existing.shares)))
    .map((m) => ({ id: m.id, name: m.removed ? `${m.name} (removed)` : m.name }));

  const [amountText, setAmountText] = useState(existing ? plainAmount(existing.amount) : '');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [category, setCategory] = useState(existing?.category ?? DEFAULT_CATEGORIES[0]);
  const [addedCategories, setAddedCategories] = useState<string[]>([]);
  // A new expense starts with the pot holder as payer when there is exactly one.
  const holders = summary.members.filter((m) => !m.removed && m.isPotHolder);
  const [payerId, setPayerId] = useState(existing ? (existing.payerId ?? '') : holders.length === 1 ? holders[0].id : '');
  const [date, setDate] = useState(existing?.date ?? todayIso());
  const [sharedIds, setSharedIds] = useState<string[]>(
    existing ? Object.keys(existing.shares) : people.map((p) => p.id),
  );
  // Stored shares count as equal only if they match exactly what equalSplit gives for this form's order.
  const isCustomExisting = (() => {
    if (!existing) return false;
    const ids = people.filter((p) => p.id in existing.shares).map((p) => p.id);
    if (ids.length === 0) return false;
    const canonical = equalSplit(existing.amount, ids);
    return Object.keys(existing.shares).length !== ids.length || ids.some((k) => existing.shares[k] !== canonical[k]);
  })();
  const [custom, setCustom] = useState(isCustomExisting);
  const [customText, setCustomText] = useState<Record<string, string>>(() =>
    isCustomExisting && existing
      ? Object.fromEntries(Object.entries(existing.shares).map(([k, v]) => [k, plainAmount(v)]))
      : {},
  );
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  // The amount message waits until the field is left (or Save is pressed): "12." is still being typed.
  const [amountLeft, setAmountLeft] = useState(false);
  const [shown, setShown] = useState<Field | null>(null);

  const snapshot = JSON.stringify([amountText, title, category, payerId, date, sharedIds, custom, customText]);
  const [initialSnapshot] = useState(snapshot);
  const guard = useLeaveGuard(snapshot !== initialSnapshot);
  const fields = useFieldScroll<Field>();

  useEffect(() => setError(''), [amountText, title, category, payerId, date, sharedIds, custom, customText]);

  if (expenseId && !existing) {
    return (
      <View style={styles.screen}>
        <Text style={styles.error}>This expense no longer exists.</Text>
        <Button title="Back" variant="outline" onPress={() => router.back()} />
      </View>
    );
  }

  const categories = [
    ...new Set([...DEFAULT_CATEGORIES, ...summary.expenses.map((e) => e.category), ...addedCategories, category]),
  ];
  const amount = parseTaka(amountText);
  const sharers = people.filter((p) => sharedIds.includes(p.id));

  const equal = !custom && amount !== null && sharers.length > 0 ? equalSplit(amount, sharers.map((p) => p.id)) : null;
  const parsed = sharers.map((p) => parseShare(customText[p.id] ?? ''));
  const invalidShare = custom && parsed.some((v) => v === null);
  const customShares: Record<string, Paisa> = {};
  sharers.forEach((p, i) => (customShares[p.id] = parsed[i] ?? 0));
  const customCheck = custom && amount !== null ? checkCustomSplit(amount, customShares) : null;
  const splitOk = custom ? !!customCheck?.ok && !invalidShare : equal !== null;


  // In screen order; Save points at the first one. Split problems are already spelled out under the
  // split, except shares that do not add up, which get their own line.
  const problems: { field: Field; message: string | null }[] = [];
  if (amount === null) problems.push({ field: 'amount', message: 'Enter an amount greater than zero.' });
  if (title.trim() === '') problems.push({ field: 'title', message: 'Add what this was for.' });
  if (payerId === '') problems.push({ field: 'payer', message: 'Choose who paid.' });
  if (!splitOk) {
    const short = custom && !invalidShare && amount !== null && sharers.length > 0;
    problems.push({ field: 'split', message: short ? `The shares must add up to ${formatTaka(amount)}.` : null });
  }
  const messageFor = (field: Field) =>
    shown === field ? (problems.find((p) => p.field === field)?.message ?? null) : null;
  const amountMessage =
    amountLeft && amountText.trim() !== '' && amount === null ? 'Enter an amount greater than zero.' : messageFor('amount');

  function toggleShared(personId: string) {
    setSharedIds((ids) => (ids.includes(personId) ? ids.filter((x) => x !== personId) : [...ids, personId]));
  }

  function switchCustom(on: boolean) {
    setCustom(on);
    if (on && equal) setCustomText(Object.fromEntries(Object.entries(equal).map(([k, v]) => [k, plainAmount(v)])));
  }

  function addCategory(name: string) {
    const match = categories.find((c) => c.toLowerCase() === name.toLowerCase());
    if (match) return setCategory(match);
    setAddedCategories((list) => [...list, name]);
    setCategory(name);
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
    const input = {
      tourId: id,
      title,
      category,
      amount,
      payerId,
      sharedBy: sharers.map((p) => p.id),
      customShares: custom ? customShares : undefined,
      date,
    };
    try {
      if (existing) service.updateExpense(existing.id, input);
      else service.addExpense(input);
      snackbar.show(`Expense saved · ${formatTaka(amount)}`);
      guard.leave(() => router.back());
    } catch (e) {
      busy.current = false;
      setSaving(false);
      setError(e instanceof Error ? e.message : 'Could not save the expense.');
    }
  }

  function remove() {
    if (!existing || busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      service.deleteExpense(existing.id);
      snackbar.show(`Expense deleted · ${existing.title}`);
      guard.leave(() => router.back());
    } catch (e) {
      busy.current = false;
      setSaving(false);
      setConfirmDelete(false);
      setError(e instanceof Error ? e.message : 'Could not delete the expense.');
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView ref={fields.scrollRef} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader title={existing ? 'Edit expense' : 'New expense'} onBack={guard.back} />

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
              setError('');
            }}
            onBlur={() => setAmountLeft(true)}
            maxFontSizeMultiplier={1.3}
            autoFocus={!existing}
            selectTextOnFocus
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={colors.grey}
            style={styles.amountInput}
          />
        </View>
        <FieldMessage message={amountMessage} />

        <View style={styles.field} onLayout={fields.at('title')}>
          <Text style={styles.label}>What for</Text>
          <TextInput
            accessibilityLabel="What for"
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. Guide fee"
            placeholderTextColor={colors.grey}
            style={styles.input}
          />
          <FieldMessage message={messageFor('title')} />
        </View>

        <Text style={styles.label}>Date</Text>
        <DateField label="Date" value={date} onChange={(v) => v && setDate(v)} shortcuts={['today', 'yesterday']} />

        <Text style={styles.label}>Category</Text>
        <CategoryPicker categories={categories} value={category} onPick={setCategory} onAdd={addCategory} />

        <View style={styles.field} onLayout={fields.at('payer')}>
          <Text style={styles.label}>Who paid?</Text>
          <PayerPicker people={people} payerId={payerId} onPick={setPayerId} />
          <FieldMessage message={messageFor('payer')} />
        </View>

        <View style={styles.field} onLayout={fields.at('split')}>
          <SplitSection
            people={people}
            sharedIds={sharedIds}
            onToggle={toggleShared}
            custom={custom}
            onCustom={switchCustom}
            equal={equal}
            customText={customText}
            onCustomText={(k, v) => setCustomText((t) => ({ ...t, [k]: v }))}
            difference={customCheck ? (customCheck.ok ? 0 : customCheck.difference) : null}
            invalidShare={invalidShare}
            total={amount}
          />
          <FieldMessage message={messageFor('split')} />
        </View>

        {existing ? (
          confirmDelete ? (
            <View testID="confirm-delete" accessibilityLiveRegion="polite" style={styles.confirm}>
              <Text style={[text.body, styles.confirmText]}>Delete this expense?</Text>
              <Button title="Cancel" variant="outline" accessibilityLabel="Cancel delete" onPress={() => setConfirmDelete(false)} />
              <Button title="Yes, delete" accessibilityLabel="Confirm delete" onPress={remove} disabled={saving} />
            </View>
          ) : (
            <Button title="Delete expense" variant="outline" onPress={() => setConfirmDelete(true)} />
          )
        ) : null}
      </ScrollView>

      <View testID="form-footer" style={[styles.footer, { paddingBottom: insets.bottom + space.lg }]}>
        {/* Next to Save, so it is in view whichever way the user tried to leave. */}
        {guard.asking ? <DiscardPrompt onKeep={guard.keepEditing} onDiscard={guard.discard} /> : null}
        <FieldMessage message={error} />
        <Button title="Save expense" variant="teal" onPress={save} disabled={saving} />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { padding: space.lg, paddingTop: 0, paddingBottom: space.xl, gap: space.sm },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  currency: { fontFamily: fontFamily.extrabold, fontSize: fontSize.amount, color: colors.forest },
  amountInput: { flex: 1, minHeight: 64, fontFamily: fontFamily.extrabold, fontSize: fontSize.amount, color: colors.forest },
  field: { gap: space.sm },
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
  error: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.owes },
  confirm: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md },
  confirmText: { flex: 1 },
  footer: { padding: space.lg, gap: space.sm, backgroundColor: colors.sand, borderTopWidth: 1, borderTopColor: colors.line },
});
