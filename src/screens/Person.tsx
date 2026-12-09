import { useFocusEffect, useLocalSearchParams, useRouter } from '../navigation/router';
import { useCallback, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Trash2 } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dayLabel } from '../features/expenses/dates';
import { paidBy, paymentsOf } from '../money/payments';
import { personBreakdown } from '../money/person';
import { formatTaka } from '../money/taka';
import type { Expense, ExpensePayment, Paisa, Transfer } from '../money/types';
import { formatDate } from '../ui/formatDate';
import { useTourService } from '../providers/providers';
import type { TourSummary } from '../services/tourService';
import { ownerSentence, ownerSentenceText, personalMoneyText, visiblePots } from '../summary/format';
import { colors, fontFamily, fontSize, minTap, space, tabular, text } from '../theme/tokens';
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

const KIND: Record<ExpensePayment['kind'], string> = { advance: 'Advance', balance: 'Balance', full: 'Paid in full' };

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
      <ScrollView contentContainerStyle={{ paddingBottom: space.xl + insets.bottom }}>
        <SummaryPanel>
          <SummaryHeadline>{headline}</SummaryHeadline>
          <Figures
            items={[
              { label: 'Put in', value: formatTaka(summary.contributed[member.id] ?? 0) },
              { label: 'Paid', value: formatTaka(b.paid) },
              { label: 'Share', value: formatTaka(b.share) },
            ]}
          />
        </SummaryPanel>

        {member.note || photos.length > 0 ? (
          <Section title="Note and photos">
            <View style={styles.noteBlock}>
              {member.note ? <Text style={text.body}>{member.note}</Text> : null}
              <PhotoStrip files={photos} />
            </View>
          </Section>
        ) : null}

        <Section title="How the balance adds up">
          <Part label="Paid for expenses" value={b.paid} />
          <Part label="Given to others" value={b.given} />
          <Part label="Received from others" value={-b.received} />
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

        {toSettle.length > 0 ? (
          <Section title="To settle">
            {toSettle.map((p) => (
              <ListRow
                key={`${p.fromId}:${p.toId}`}
                title={p.fromId === member.id ? `Pays ${nameOf(p.toId)}` : `Gets from ${nameOf(p.fromId)}`}
                right={<Money value={p.amount} />}
              />
            ))}
          </Section>
        ) : null}

        {personalLine ? (
          <Section title="Personal, outside the tour budget">
            <View style={styles.line}>
              <Text style={styles.lineLabel}>{personalLine}</Text>
            </View>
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
  totalLabel: { ...text.body, flex: 1, fontFamily: fontFamily.extrabold },
  part: { fontFamily: fontFamily.bold, fontSize: fontSize.body, color: colors.forest, ...tabular },
  short: { color: colors.owes },
  trash: { width: minTap, height: minTap, alignItems: 'center', justifyContent: 'center' },
  small: { minHeight: minTap, paddingHorizontal: space.md },
  confirm: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md },
  confirmText: { flex: 1 },
  listError: { paddingHorizontal: space.md },
});
