import { useLocalSearchParams, useRouter } from '../navigation/router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { expenseDateDefault, todayIso } from '../features/expenses/dates';
import { DiscardPrompt, useLeaveGuard } from '../features/forms/leaveGuard';
import { useFieldScroll } from '../features/forms/useFieldScroll';
import { CategoryPicker, PayerPicker } from '../features/expenses/pickers';
import { PaymentsSection, newPaymentKey } from '../features/expenses/PaymentsSection';
import { rowsToPayments, paymentRowStatus, type PaymentRow } from '../features/expenses/paymentRows';
import { SplitSection } from '../features/expenses/SplitSection';
import { DEFAULT_CATEGORIES } from '../money/categories';
import { checkCustomSplit, equalSplit } from '../money/split';
import { asciiDigits, formatTaka, parseTaka, plainTaka as plainAmount } from '../money/taka';
import type { PaidFrom, Paisa } from '../money/types';
import { useTourService } from '../providers/providers';
import { useSnackbar } from '../providers/snackbar';
import { colors, fontFamily, fontSize, minTap, radius, space, text } from '../theme/tokens';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { DateField } from '../ui/DateField';
import { FieldMessage } from '../ui/FieldMessage';
import { NoteField } from '../ui/NoteField';
import { PhotoField } from '../ui/PhotoField';
import { ScreenHeader } from '../ui/ScreenHeader';
import { TimeField } from '../ui/TimeField';

/** A custom share box may be left blank or 0 (counts as 0); anything unreadable is null. */
function parseShare(value: string): Paisa | null {
  if (/^[৳,\s]*0*(\.0{0,2})?$/.test(asciiDigits(value))) return 0;
  return parseTaka(value);
}

type Field = 'amount' | 'title' | 'departure' | 'payer' | 'payments' | 'split';


export default function ExpenseForm() {
  const router = useRouter();
  const service = useTourService();
  const insets = useSafeAreaInsets();
  const snackbar = useSnackbar();
  // A new expense opened from a person's + button arrives with them as the payer, and as personal when asked.
  const { id, expenseId, payerId: payerParam, personal: personalParam } = useLocalSearchParams<{
    id: string; expenseId?: string; payerId?: string; personal?: string;
  }>();
  const [summary] = useState(() => service.tourSummary(id));
  const existing = expenseId ? [...summary.expenses, ...summary.personalExpenses].find((e) => e.id === expenseId) : undefined;

  // Active members, plus anyone already on the expense being edited so editing never drops them.
  const people = summary.members
    .filter((m) => !m.removed || (existing && (existing.payerId === m.id || m.id in existing.shares)))
    .map((m) => ({ id: m.id, name: m.removed ? `${m.name} (removed)` : m.name }));

  const [amountText, setAmountText] = useState(existing ? plainAmount(existing.amount) : '');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [photos, setPhotos] = useState<string[]>(() => (existing ? service.photos('expense', existing.id).map((p) => p.file) : []));
  const [category, setCategory] = useState(existing?.category ?? DEFAULT_CATEGORIES[0]);
  const [addedCategories, setAddedCategories] = useState<string[]>([]);
  // A new expense starts with the pot holder as payer when there is exactly one.
  const holders = summary.members.filter((m) => !m.removed && m.isPotHolder);
  const [payerId, setPayerId] = useState(
    existing ? (existing.payerId ?? '') : payerParam && summary.members.some((m) => m.id === payerParam && !m.removed) ? payerParam : holders.length === 1 ? holders[0].id : '',
  );
  // Where a treasurer's payment comes from when nobody chose: the treasure from the day the tour started, an advance before.
  // On the start day, an expense entered before the tour started stays an advance (a booking that morning).
  const enteredEarly = !!existing && summary.enteredBeforeStart.includes(existing.id);
  const sourceFor = (day: string): PaidFrom =>
    summary.treasureSince === null || day < summary.treasureSince ? 'own' : day === summary.treasureSince && enteredEarly ? 'own' : 'tour';
  // A one-payer expense whose source differs from that default is stored as one full payment that carries the choice.
  const choiceInFull = (() => {
    const p = existing?.payments;
    return !!p && p.length === 1 && p[0].kind === 'full' && p[0].amount === existing!.amount && p[0].from !== undefined ? p[0].from : null;
  })();
  // The treasurer's choice for a one-tap payment; null follows the default for the expense's date.
  const [paidFrom, setPaidFrom] = useState<PaidFrom | null>(choiceInFull);
  // Paid in parts: an advance now and the rest later, or several payers. Off keeps the one-tap "paid in full by".
  const [parts, setParts] = useState(!!existing?.payments && !existing.personalOf && choiceInFull === null);
  const [rows, setRows] = useState<PaymentRow[]>(() =>
    (existing?.payments ?? []).map((p) => ({
      key: newPaymentKey(), payerId: p.payerId, amountText: plainAmount(Math.abs(p.amount)), date: p.date, from: p.from,
      ...(p.kind === 'refund' ? { refund: true } : {}),
    })),
  );
  // Personal: paid from one person's own money, so it is not split and never touches the tour budget.
  const [personal, setPersonal] = useState(existing ? !!existing.personalOf : personalParam === '1');
  const [tour] = useState(() => service.getTour(id));
  const [date, setDate] = useState(existing?.date ?? expenseDateDefault(tour?.endDate ?? null));
  const [firstDepartDay] = useState(existing?.departsAt?.slice(0, 10) ?? tour?.startDate ?? todayIso());
  const [departDay, setDepartDay] = useState(firstDepartDay);
  const [departTime, setDepartTime] = useState<string | null>(existing?.departsAt?.slice(11) ?? null);
  const [sharedIds, setSharedIds] = useState<string[]>(
    existing && !existing.personalOf ? Object.keys(existing.shares) : people.map((p) => p.id),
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

  const snapshot = JSON.stringify([amountText, title, category, payerId, paidFrom, date, sharedIds, custom, customText, personal, parts, rows, note, photos, departDay, departTime]);
  const [initialSnapshot] = useState(snapshot);
  const guard = useLeaveGuard(snapshot !== initialSnapshot);
  const fields = useFieldScroll<Field>();

  useEffect(() => setError(''), [amountText, title, category, payerId, date, sharedIds, custom, customText, personal, parts, rows, note, photos, departDay, departTime]);

  if (expenseId && !existing) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Edit expense" />
        <Text style={styles.error}>This expense no longer exists.</Text>
        <Button title="Back" variant="outline" onPress={() => router.back()} />
      </View>
    );
  }

  const categories = [
    ...new Set([...DEFAULT_CATEGORIES, ...summary.expenses.map((e) => e.category), ...summary.personalExpenses.map((e) => e.category), ...addedCategories, category]),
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
  // A date picked without a time would be thrown away on save.
  if (category === 'Transport' && !personal && !departTime && departDay !== firstDepartDay) {
    problems.push({ field: 'departure', message: 'Choose the departure time.' });
  }
  const paying = parts && !personal;
  // Only a treasurer holds tour money, so only their payment can come from it; anyone else pays from their own pocket.
  const payerHolds = holders.some((h) => h.id === payerId);
  const source = paidFrom ?? sourceFor(date);
  // Stored only when it differs from the default, so a plain payment keeps following the tour's start.
  const sourceToStore = !paying && !personal && payerHolds && source !== sourceFor(date) ? source : null;
  if (!paying && payerId === '') problems.push({ field: 'payer', message: personal ? 'Choose whose personal money it is.' : 'Choose who paid.' });
  if (paying) {
    const status = paymentRowStatus(rows, amount);
    if (rows.some((r) => !r.payerId)) problems.push({ field: 'payments', message: 'Choose who made each payment.' });
    else if (status.kind === 'over') problems.push({ field: 'payments', message: `The payments are ${formatTaka(status.over)} more than the cost.` });
    else if (amount !== null && rowsToPayments(rows, amount) === null) problems.push({ field: 'payments', message: 'Enter each payment as an amount above zero.' });
  }
  if (!personal && !splitOk) {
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
      payerId: paying || sourceToStore ? undefined : payerId,
      payments: paying
        ? (rowsToPayments(
            // Only a treasurer's payment carries a source, and only when it differs from the default for its date.
            rows.map((r) => (holders.some((h) => h.id === r.payerId) && r.from && r.from !== sourceFor(r.date) ? r : { ...r, from: undefined })),
            amount,
          ) ?? [])
        : sourceToStore
          ? [{ payerId, amount, date, kind: 'full' as const, from: sourceToStore }]
          : undefined,
      sharedBy: personal ? [] : sharers.map((p) => p.id),
      customShares: !personal && custom ? customShares : undefined,
      personal,
      date,
      note,
      departsAt: departTime ? `${departDay}T${departTime}` : null,
    };
    try {
      const saved = existing ? service.updateExpense(existing.id, input) : service.addExpense(input);
      const photosKept = service.trySetPhotos(id, 'expense', saved.id, photos);
      snackbar.show(`Expense saved · ${formatTaka(amount)}${photosKept ? '' : '. The photos could not be saved: open it to add them again.'}`);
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
      <ScreenHeader title={existing ? 'Edit expense' : 'New expense'} onBack={guard.back} />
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

        {category === 'Transport' && !personal ? (
          <View style={styles.field} onLayout={fields.at('departure')}>
            <Text style={styles.label}>Departure (optional)</Text>
            <DateField label="Departure date" value={departDay} onChange={(v) => v && setDepartDay(v)} />
            <TimeField label="Departure time" value={departTime} onChange={setDepartTime} optional />
            <FieldMessage message={messageFor('departure')} />
            <Text style={text.small}>
              {tour?.startTime
                ? 'This tour has its own start time, so the countdown will not change.'
                : 'Leaving on the start date, or the night before, this becomes the tour start time.'}
            </Text>
          </View>
        ) : null}

        <View style={styles.switchRow}>
          <View style={styles.switchText}>
            <Text style={text.body}>Personal expense</Text>
            <Text style={text.small}>Paid from one person's own money. It is not split and does not use the tour budget.</Text>
          </View>
          <Switch
            accessibilityLabel="Personal expense"
            value={personal}
            onValueChange={setPersonal}
            trackColor={{ true: colors.teal, false: colors.lightGrey }}
          />
        </View>

        {personal ? null : (
          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={text.body}>Paid in parts</Text>
              <Text style={text.small}>An advance now and the rest later, or more than one person paying. The whole cost is still shared.</Text>
            </View>
            <Switch
              accessibilityLabel="Paid in parts"
              value={parts}
              onValueChange={setParts}
              trackColor={{ true: colors.teal, false: colors.lightGrey }}
            />
          </View>
        )}

        {paying ? (
          <View style={styles.field} onLayout={fields.at('payments')}>
            <PaymentsSection
              people={people}
              rows={rows}
              onChange={setRows}
              total={amount}
              defaultPayerId={holders.length === 1 ? holders[0].id : ''}
              holderIds={holders.map((h) => h.id)}
              sourceFor={sourceFor}
            />
            <FieldMessage message={messageFor('payments')} />
          </View>
        ) : (
          <View style={styles.field} onLayout={fields.at('payer')}>
            <Text style={styles.label}>{personal ? 'Whose personal money?' : 'Who paid?'}</Text>
            <PayerPicker people={people} payerId={payerId} onPick={setPayerId} />
            <FieldMessage message={messageFor('payer')} />
            {!personal && payerHolds ? (
              <View style={styles.fromBlock}>
                <Text style={styles.label}>Paid from</Text>
                <View style={styles.fromRow}>
                  <Chip label="Treasure" accessibilityLabel="Paid from treasure" selected={source === 'tour'} onPress={() => setPaidFrom('tour')} />
                  <Chip label="Advance" accessibilityLabel="Paid as advance" selected={source === 'own'} onPress={() => setPaidFrom('own')} />
                </View>
                <Text style={text.small}>
                  {source === 'tour'
                    ? 'Paid from the cash in the treasure, so the treasure goes down.'
                    : 'Paid by them as their own tour cost, like a booking. The treasure stays the same and it counts toward their share.'}
                </Text>
              </View>
            ) : null}
          </View>
        )}

        {personal ? null : (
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
        )}

        <NoteField value={note} onChange={setNote} />
        <PhotoField files={photos} onChange={setPhotos} />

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
  fromBlock: { gap: space.sm, marginTop: space.md },
  fromRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { padding: space.lg, paddingBottom: space.xl, gap: space.sm },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  currency: { fontFamily: fontFamily.extrabold, fontSize: fontSize.amount, color: colors.forest },
  amountInput: { flex: 1, minHeight: 64, fontFamily: fontFamily.extrabold, fontSize: fontSize.amount, color: colors.forest },
  field: { gap: space.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, minHeight: minTap, marginTop: space.sm },
  switchText: { flex: 1, gap: space.xs },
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
