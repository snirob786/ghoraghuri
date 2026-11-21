import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { dayLabel, isRealDate, todayIso } from '../../../src/features/expenses/dates';
import { CategoryPicker, PayerPicker } from '../../../src/features/expenses/pickers';
import { SplitSection } from '../../../src/features/expenses/SplitSection';
import { DEFAULT_CATEGORIES } from '../../../src/money/categories';
import { checkCustomSplit, equalSplit } from '../../../src/money/split';
import { parseTaka } from '../../../src/money/taka';
import type { Paisa } from '../../../src/money/types';
import { useTourService } from '../../../src/providers/providers';
import { colors, fontFamily, minTap, radius, space, text } from '../../../src/theme/tokens';
import { Button } from '../../../src/ui/Button';
import { Icon } from '../../../src/ui/Icon';

/** A custom share box may be left blank or 0 (counts as 0); anything unreadable is null. */
function parseShare(value: string): Paisa | null {
  if (/^[৳,\s]*0*(\.0{0,2})?$/.test(value)) return 0;
  return parseTaka(value);
}

const plainAmount = (p: Paisa) => {
  const rem = p % 100;
  return `${Math.floor(p / 100)}${rem ? `.${String(rem).padStart(2, '0')}` : ''}`;
};

export default function ExpenseForm() {
  const router = useRouter();
  const service = useTourService();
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
  const [payerId, setPayerId] = useState(existing?.payerId ?? '');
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
  const amountInvalid = amountText.trim() !== '' && amount === null;
  const dateOk = isRealDate(date.trim());
  const sharers = people.filter((p) => sharedIds.includes(p.id));

  const equal = !custom && amount !== null && sharers.length > 0 ? equalSplit(amount, sharers.map((p) => p.id)) : null;
  const parsed = sharers.map((p) => parseShare(customText[p.id] ?? ''));
  const invalidShare = custom && parsed.some((v) => v === null);
  const customShares: Record<string, Paisa> = {};
  sharers.forEach((p, i) => (customShares[p.id] = parsed[i] ?? 0));
  const customCheck = custom && amount !== null ? checkCustomSplit(amount, customShares) : null;
  const splitOk = custom ? !!customCheck?.ok && !invalidShare : equal !== null;

  const canSave = amount !== null && title.trim() !== '' && payerId !== '' && sharers.length > 0 && dateOk && splitOk;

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
    if (amount === null || busy.current) return;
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
      date: date.trim(),
    };
    try {
      if (existing) service.updateExpense(existing.id, input);
      else service.addExpense(input);
      router.back();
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
      router.back();
    } catch (e) {
      busy.current = false;
      setSaving(false);
      setConfirmDelete(false);
      setError(e instanceof Error ? e.message : 'Could not delete the expense.');
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.top}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}>
            <Icon icon={ArrowLeft} />
          </Pressable>
          <Text style={text.title}>{existing ? 'Edit expense' : 'New expense'}</Text>
        </View>

        <View style={styles.amountRow}>
          <Text style={styles.currency}>৳</Text>
          <TextInput
            accessibilityLabel="Amount"
            value={amountText}
            onChangeText={(v) => {
              setAmountText(v);
              setError('');
            }}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={colors.muted}
            style={styles.amountInput}
          />
        </View>
        {amountInvalid ? (
          <Text accessibilityRole="alert" style={styles.error}>Enter an amount greater than zero.</Text>
        ) : null}

        <Text style={styles.label}>What for</Text>
        <TextInput
          accessibilityLabel="What for"
          value={title}
          onChangeText={setTitle}
          placeholder="e.g. Guide fee"
          placeholderTextColor={colors.muted}
          style={styles.input}
        />

        <Text style={styles.label}>Category</Text>
        <CategoryPicker categories={categories} value={category} onPick={setCategory} onAdd={addCategory} />

        <Text style={styles.label}>Who paid?</Text>
        <PayerPicker people={people} payerId={payerId} onPick={setPayerId} />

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

        {existing ? (
          confirmDelete ? (
            <View style={styles.confirm}>
              <Text style={[text.body, styles.confirmText]}>Delete this expense?</Text>
              <Button title="Cancel" variant="outline" accessibilityLabel="Cancel delete" onPress={() => setConfirmDelete(false)} />
              <Button title="Yes, delete" accessibilityLabel="Confirm delete" onPress={remove} disabled={saving} />
            </View>
          ) : (
            <Button title="Delete expense" variant="outline" onPress={() => setConfirmDelete(true)} />
          )
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <Button title="Save expense" variant="teal" onPress={save} disabled={!canSave || saving} />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { padding: space.lg, paddingBottom: space.xl, gap: space.sm },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingTop: 28 },
  back: { width: minTap, height: minTap, alignItems: 'center', justifyContent: 'center' },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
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
  confirm: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md },
  confirmText: { flex: 1 },
  footer: { padding: space.lg, gap: space.sm, backgroundColor: colors.sand, borderTopWidth: 1, borderTopColor: colors.line },
});
