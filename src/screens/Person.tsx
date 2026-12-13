import { useFocusEffect, useLocalSearchParams, useRouter } from '../navigation/router';
import { useCallback, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { HandCoins, PiggyBank, Receipt, ShoppingBag, Trash2 } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dayLabel } from '../features/expenses/dates';
import { paidBy, paymentsOf } from '../money/payments';
import { personBreakdown } from '../money/person';
import { asciiDigits, formatTaka, parseTaka, plainTaka } from '../money/taka';
import type { Expense, ExpensePayment, Paisa, Transfer } from '../money/types';
import { formatDate } from '../ui/formatDate';
import { useTourService } from '../providers/providers';
import type { TourSummary } from '../services/tourService';
import { ownerSentence, ownerSentenceText, personalMoneyText, visiblePots } from '../summary/format';
import { colors, fontFamily, fontSize, minTap, radius, space, tabular, text } from '../theme/tokens';
import { AddMenu } from '../ui/AddMenu';
import { Button } from '../ui/Button';
import { FieldMessage } from '../ui/FieldMessage';
import { Icon } from '../ui/Icon';
import { ripple } from '../ui/press';
import { CategoryIcon } from '../ui/CategoryIcon';
import { ListRow } from '../ui/ListRow';
import { Money } from '../ui/Money';
import { PhotoStrip } from '../ui/PhotoField';
import { ScreenHeader } from '../ui/ScreenHeader';
import { Figures, SummaryHeadline, SummaryPanel } from '../ui/Summary';

const KIND: Record<ExpensePayment['kind'], string> = { advance: 'Advance', balance: 'Balance', full: 'Paid in full', refund: 'Refund' };

const newestFirst = <T extends { date: string }>(rows: T[]): T[] => [...rows].reverse().sort((a, b) => b.date.localeCompare(a.date));

/** Everything about one person on one tour. Their figures live here and are never in the shared text. */
export default function Person() {
  const router = useRouter();
  const service = useTourService();
  const insets = useSafeAreaInsets();
  const { id, memberId } = useLocalSearchParams<{ id: string; memberId: string }>();
  const [data, setData] = useState<{ summary: TourSummary; tourName: string; photos: string[] } | null>(null);

  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [listError, setListError] = useState('');
  // The personal money editor opens from the + menu or the Personal section.
  const [fundText, setFundText] = useState<string | null>(null);
  const [fundError, setFundError] = useState('');

  const load = useCallback(() => {
    setData({ summary: service.tourSummary(id), tourName: service.getTour(id)?.name ?? '', photos: service.photos('member', memberId).map((p) => p.file) });
  }, [service, id, memberId]);
  useFocusEffect(load);

  function removeAdvance(transferId: string) {
    try {
      service.deleteTransfer(transferId);
      setListError('');
    } catch (e) {
      setListError(e instanceof Error ? e.message : 'Could not remove it from the budget.');
    } finally {
      setConfirmId(null);
      load();
    }
  }

  if (!data) return <View style={styles.screen} />;

  const { summary, tourName, photos } = data;
  const member = summary.members.find((m) => m.id === memberId);
  if (!member) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Person" onBack={() => router.back()} />
        <Text style={styles.missing}>This person is not on this tour.</Text>
      </View>
    );
  }

  const b = personBreakdown(member.id, summary.expenses, summary.transfers);
  const advance = summary.advances[member.id] ?? 0;
  const intoTreasure = summary.contributed[member.id] ?? 0;
  // Everything they put toward the tour: paid to sellers themselves plus handed into the treasure.
  const totalPaid = advance + intoTreasure;
  // Their own spending, kept apart from the tour's shared cost.
  const personalSpent = summary.personal[member.id]?.spent ?? 0;
  const personalFund = summary.personal[member.id]?.fund ?? 0;
  // What a treasurer paid out of the treasure: the rest of what they paid sellers.
  const fromTreasure = b.paid - advance;
  const openFund = () => {
    setFundError('');
    setFundText(member.personalFund > 0 ? plainTaka(member.personalFund) : '');
  };
  const saveFund = () => {
    const typed = fundText ?? '';
    const fund = /^[৳,\s0.]*$/.test(asciiDigits(typed)) ? 0 : parseTaka(typed);
    if (fund === null) return setFundError('Enter an amount in taka, like 1600.');
    try {
      service.setPersonalFund(id, member.id, fund);
      setFundText(null);
      load();
    } catch (e) {
      setFundError(e instanceof Error ? e.message : 'Could not save it. Please try again.');
    }
  };
  const who = member.isOwner ? 'you' : member.name;
  const addOptions = [
    {
      key: 'treasure', title: 'Add to treasure', icon: HandCoins,
      where: `Cash ${who === 'you' ? 'you hand' : `${member.name} hands`} the treasurer. Goes into the treasure and counts toward ${who === 'you' ? 'your' : 'their'} share.`,
      onPress: () => router.push(`/tour/${id}/money-in?fromId=${member.id}`),
    },
    {
      key: 'expense', title: 'Shared expense', icon: Receipt,
      where: member.isPotHolder
        ? 'A tour cost split between everyone: from the treasure during the tour, or as an advance before it.'
        : `A tour cost ${who === 'you' ? 'you' : member.name} paid. Split between everyone; counts as ${who === 'you' ? 'your' : 'their'} advance.`,
      onPress: () => router.push(`/tour/${id}/expense-form?payerId=${member.id}`),
    },
    {
      key: 'personal-expense', title: 'Personal expense', icon: ShoppingBag,
      where: `Paid from ${who === 'you' ? 'your' : `${member.name}'s`} personal money. Not split, never from the treasure.`,
      onPress: () => router.push(`/tour/${id}/expense-form?payerId=${member.id}&personal=1`),
    },
    {
      key: 'personal-money', title: 'Personal money', icon: PiggyBank,
      where: `How much ${who === 'you' ? 'you' : member.name} brought for personal spending on this tour.`,
      onPress: openFund,
    },
  ];
  const nameOf = (personId: string) => summary.members.find((m) => m.id === personId)?.name ?? 'Someone';
  const headline = member.isOwner
    ? ownerSentenceText(ownerSentence(summary, member.id))
    : b.balance > 0
      ? `${member.name} gets ${formatTaka(b.balance)}`
      : b.balance < 0
        ? `${member.name} owes ${formatTaka(-b.balance)}`
        : `${member.name} is ${summary.settled ? 'settled' : 'even'}`;
  const subtitle = [tourName, member.isOwner && 'Owner', member.isPotHolder && 'Treasurer', member.removed && 'Removed']
    .filter(Boolean)
    .join(' · ');

  const toSettle = summary.payments.filter((p) => p.fromId === member.id || p.toId === member.id);
  const cash = visiblePots(summary).find((p) => p.member.id === member.id)?.pot;
  const personalLine = personalMoneyText(summary.personal[member.id]);
  const personal = newestFirst(summary.personalExpenses.filter((e) => e.personalOf === member.id));
  // Each payment on a shared expense, newest first: an advance and its balance show as two rows.
  const paymentsMade = newestFirst(
    summary.expenses.flatMap((e) => paymentsOf(e).map((p, i) => ({ e, p, key: `${e.id}:${i}`, date: p.date }))).filter((x) => x.p.payerId === member.id),
  );
  const openExpense = (e: Expense) => router.push(`/tour/${id}/expense-form?expenseId=${e.id}`);

  function moved(t: Transfer): string {
    if (t.fromId === t.toId) return 'Added their own money to the budget';
    if (t.kind === 'payment') return t.fromId === member!.id ? `Paid ${nameOf(t.toId)}` : `${nameOf(t.fromId)} paid them`;
    return t.fromId === member!.id ? `Gave ${nameOf(t.toId)} for the budget` : `${nameOf(t.fromId)} gave them for the budget`;
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title={member.name} subtitle={subtitle} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingBottom: space.xl + insets.bottom + (member.removed ? 0 : 72) }}>
        <SummaryPanel>
          <SummaryHeadline>{headline}</SummaryHeadline>
          <Figures
            items={[
              { label: 'Total paid', value: formatTaka(totalPaid) },
              { label: 'Tour cost', value: formatTaka(b.share) },
              { label: 'Personal', value: formatTaka(personalSpent) },
            ]}
          />
        </SummaryPanel>

        <Section title="Paid and cost">
          <Line label="Advance (paid sellers themselves)" value={advance} />
          <Line label="Into treasure" value={intoTreasure} />
          <Line label="Paid in total" value={totalPaid} strong />
          <Line label="Tour cost (their share)" value={b.share} />
          <Line label={personalFund > 0 ? `Personal spent (of ${formatTaka(personalFund)})` : 'Personal spent'} value={personalSpent} />
          <Line label="Total cost" value={b.share + personalSpent} strong />
        </Section>

        {member.note || photos.length > 0 ? (
          <Section title="Note and photos">
            <View style={styles.noteBlock}>
              {member.note ? <Text style={text.body}>{member.note}</Text> : null}
              <PhotoStrip files={photos} />
            </View>
          </Section>
        ) : null}

        <Section title="How the balance adds up">
          <Part label="Paid as advances" value={advance} />
          {fromTreasure !== 0 ? <Part label="Paid from the treasure" value={fromTreasure} /> : null}
          <Part label={member.isPotHolder ? 'Given to others' : 'Into treasure and paid back'} value={b.given} />
          <Part label={member.isPotHolder ? 'Received into the treasure' : 'Received back'} value={-b.received} />
          <Part label="Share of expenses" value={-b.share} />
          <View style={styles.line}>
            <Text style={styles.totalLabel}>Balance</Text>
            <Money value={b.balance} signed settled={summary.settled} />
          </View>
        </Section>

        {cash !== undefined ? (
          <Section title="As treasurer">
            <View style={styles.line}>
              <Text style={styles.lineLabel}>{cash < 0 ? 'Short by' : 'Holding'}</Text>
              <Money value={cash} style={cash < 0 && styles.short} />
            </View>
          </Section>
        ) : null}

        <Section title="Settle">
          {toSettle.map((p) => (
            <ListRow
              key={`${p.fromId}:${p.toId}`}
              title={p.fromId === member.id ? `Pays ${nameOf(p.toId)}` : `Gets from ${nameOf(p.fromId)}`}
              right={<Money value={p.amount} />}
            />
          ))}
          <View style={styles.line}>
            <Text style={styles.lineLabel}>
              {summary.settled
                ? `${member.isOwner ? 'You are' : `${member.name} is`} settled up`
                : b.balance === 0
                  ? 'Even: nothing to pay or get.'
                : toSettle.length > 0
                  ? 'Record these payments on Settle up once the money changes hands.'
                  : summary.due > 0
                    ? 'Settling waits until the sellers are paid in full.'
                    : 'Balances are not final yet.'}
            </Text>
          </View>
          <View style={styles.settleAction}>
            <Button title="Settle up" variant="outline" onPress={() => router.push(`/tour/${id}/settle`)} />
          </View>
        </Section>

        {personalLine || personal.length > 0 || fundText !== null ? (
          <Section title="Personal, outside the treasure">
            {fundText !== null ? (
              <View style={styles.fundEditor}>
                <Text style={styles.fundLabel}>{`Personal money for this tour`}</Text>
                <TextInput
                  value={fundText}
                  onChangeText={setFundText}
                  accessibilityLabel={`Personal money of ${member.name}`}
                  keyboardType="decimal-pad"
                  autoFocus
                  placeholder="0"
                  placeholderTextColor={colors.grey}
                  style={styles.fundInput}
                />
                <FieldMessage message={fundError} />
                <View style={styles.fundButtons}>
                  <Button title="Cancel" variant="outline" style={styles.grow} onPress={() => setFundText(null)} />
                  <Button title="Save" style={styles.grow} onPress={saveFund} />
                </View>
              </View>
            ) : (
              <ListRow
                title={personalLine || 'No personal money set'}
                accessibilityLabel={`Personal money, ${personalLine || 'not set'}, edit`}
                right={<Text style={styles.editLink}>Edit</Text>}
                onPress={openFund}
              />
            )}
            {personal.map((e) => (
              <ListRow
                key={e.id}
                title={e.title}
                subtitle={dayLabel(e.date)}
                left={<CategoryIcon category={e.category} />}
                right={<Money value={e.amount} />}
                onPress={() => openExpense(e)}
              />
            ))}
          </Section>
        ) : null}

        {paymentsMade.length > 0 ? (
          <Section title="Payments they made" testID="payments-made">
            {paymentsMade.map(({ e, p, key }) => (
              <ListRow
                key={key}
                title={e.title}
                subtitle={`${KIND[p.kind] ?? 'Payment'} · ${dayLabel(p.date)}`}
                accessibilityLabel={`${e.title}, ${(KIND[p.kind] ?? 'Payment').toLowerCase()}, ${formatDate(p.date)}, ${formatTaka(p.amount)}`}
                left={<CategoryIcon category={e.category} />}
                right={<Money value={p.amount} />}
                onPress={() => openExpense(e)}
              />
            ))}
          </Section>
        ) : null}

        {b.expenses.length > 0 ? (
          <Section title="Their share of each expense">
            {newestFirst(b.expenses).map((e) => (
              <ListRow
                key={e.id}
                title={e.title}
                subtitle={paidBy(e, member.id) > 0 ? `${dayLabel(e.date)} · paid ${formatTaka(paidBy(e, member.id))}` : dayLabel(e.date)}
                left={<CategoryIcon category={e.category} />}
                right={<Money value={e.shares[member.id] ?? 0} />}
                onPress={() => openExpense(e)}
              />
            ))}
          </Section>
        ) : null}

        {b.transfers.length > 0 ? (
          <Section title="Money given and received">
            <View style={styles.listError}>
              <FieldMessage message={listError} />
            </View>
            {newestFirst(b.transfers).map((t) => {
              const line = `${moved(t)}, ${formatTaka(t.amount)}`;
              const row = {
                title: moved(t),
                subtitle: t.note ? `${dayLabel(t.date)} · ${t.note}` : dayLabel(t.date),
                right: <Money value={t.amount} />,
              };
              // An advance opens for editing and can be removed; a payment between people is changed from Settle.
              if (t.kind !== 'contribution') return <ListRow key={t.id} {...row} />;
              return (
                <View key={t.id}>
                  <ListRow
                    {...row}
                    accessibilityLabel={`Details, ${line}`}
                    onPress={() => router.push(`/tour/${id}/transfer?transferId=${t.id}`)}
                    after={
                      confirmId === t.id ? null : (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove from budget, ${line}`}
                          onPress={() => setConfirmId(t.id)}
                          android_ripple={{ ...ripple, borderless: true }}
                          hitSlop={4}
                          style={styles.trash}
                        >
                          <Icon icon={Trash2} size={20} color={colors.muted} />
                        </Pressable>
                      )
                    }
                  />
                  {confirmId === t.id ? (
                    <View accessibilityLiveRegion="polite" style={styles.confirm}>
                      <Text style={[text.body, styles.confirmText]}>Remove this from the budget?</Text>
                      <Button title="Cancel" variant="outline" style={styles.small} onPress={() => setConfirmId(null)} />
                      <Button title="Yes, delete" style={styles.small} onPress={() => removeAdvance(t.id)} />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </Section>
        ) : null}
      </ScrollView>
      {member.removed ? null : <AddMenu options={addOptions} accessibilityLabel={`Add for ${member.name}`} />}
    </View>
  );
}

/** One plain figure in a section, unsigned; the totals are bold. */
function Line({ label, value, strong = false }: { label: string; value: Paisa; strong?: boolean }) {
  return (
    <View accessible accessibilityLabel={`${label} ${formatTaka(value)}`} style={styles.line}>
      <Text style={[styles.lineLabel, strong && styles.lineStrong]}>{label}</Text>
      <Text style={[styles.lineValue, strong && styles.lineStrong]}>{formatTaka(value)}</Text>
    </View>
  );
}

function Section({ title, children, testID }: { title: string; children: ReactNode; testID?: string }) {
  return (
    <View testID={testID}>
      <Text accessibilityRole="header" style={styles.section}>{title}</Text>
      <View style={styles.list}>{children}</View>
    </View>
  );
}

/** One signed part of the balance. The sign carries the meaning, so colour is not needed. */
function Part({ label, value }: { label: string; value: Paisa }) {
  return (
    <View accessible style={styles.line}>
      <Text style={styles.lineLabel}>{label}</Text>
      <Text style={styles.part}>{value > 0 ? `+${formatTaka(value)}` : formatTaka(value)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  missing: { ...text.body, padding: space.lg },
  section: {
    fontFamily: fontFamily.extrabold,
    fontSize: fontSize.body,
    color: colors.forest,
    paddingHorizontal: space.lg,
    paddingTop: space.xl,
    paddingBottom: space.sm,
  },
  list: { backgroundColor: colors.surface, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line },
  noteBlock: { padding: space.md, gap: space.md },
  line: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  lineLabel: { ...text.body, flex: 1 },
  lineValue: { fontFamily: fontFamily.bold, fontSize: fontSize.body, color: colors.forest, ...tabular },
  lineStrong: { fontFamily: fontFamily.extrabold },
  totalLabel: { ...text.body, flex: 1, fontFamily: fontFamily.extrabold },
  part: { fontFamily: fontFamily.bold, fontSize: fontSize.body, color: colors.forest, ...tabular },
  short: { color: colors.owes },
  trash: { width: minTap, height: minTap, alignItems: 'center', justifyContent: 'center' },
  small: { minHeight: minTap, paddingHorizontal: space.md },
  confirm: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md },
  confirmText: { flex: 1 },
  listError: { paddingHorizontal: space.md },
  settleAction: { padding: space.md },
  fundEditor: { padding: space.md, gap: space.sm },
  fundLabel: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.forest },
  fundInput: {
    ...text.body,
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.button,
    paddingHorizontal: space.md,
    backgroundColor: colors.surface,
  },
  fundButtons: { flexDirection: 'row', gap: space.sm },
  grow: { flex: 1 },
  editLink: { fontFamily: fontFamily.bold, fontSize: fontSize.body, color: colors.teal },
});
