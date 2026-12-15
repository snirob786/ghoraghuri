import { useFocusEffect, useLocalSearchParams, useRouter } from '../navigation/router';
import { useCallback, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ChevronRight, HandCoins, PiggyBank, Receipt, Scale, ShoppingBag, Trash2 } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dayLabel } from '../features/expenses/dates';
import { paidFromOf } from '../money/balances';
import { paymentsOf } from '../money/payments';
import { personBreakdown } from '../money/person';
import { formatTaka } from '../money/taka';
import type { Expense, ExpensePayment, Paisa, Transfer } from '../money/types';
import { formatDate } from '../ui/formatDate';
import { useTourService } from '../providers/providers';
import type { TourSummary } from '../services/tourService';
import { balanceLines, ownerSentence, ownerSentenceText, personalMoneyText, visiblePots, whoPays } from '../summary/format';
import { colors, fontFamily, fontSize, minTap, radius, space, tabular, text } from '../theme/tokens';
import { AddMenu, useAddButtonScroll } from '../ui/AddMenu';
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


/** Everything about one person on one tour. Their figures live here and are never in the shared text. */
export default function Person() {
  const router = useRouter();
  const fab = useAddButtonScroll();
  const service = useTourService();
  const insets = useSafeAreaInsets();
  const { id, memberId } = useLocalSearchParams<{ id: string; memberId: string }>();
  const [data, setData] = useState<{ summary: TourSummary; tourName: string; photos: string[] } | null>(null);

  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [listError, setListError] = useState('');
  const [allHistory, setAllHistory] = useState(false);

  const load = useCallback(() => {
    setData({ summary: service.tourSummary(id), tourName: service.getTour(id)?.name ?? '', photos: service.photos('member', memberId).map((p) => p.file) });
  }, [service, id, memberId]);
  useFocusEffect(load);

  function removeAdvance(transferId: string) {
    try {
      service.deleteTransfer(transferId);
      setListError('');
    } catch (e) {
      setListError(e instanceof Error ? e.message : 'Could not remove it from the treasure.');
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
  // Personal money and spending live on their own page, apart from the tour cost.
  const openPersonal = () => router.push(`/tour/${id}/personal?memberId=${member.id}`);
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
      onPress: openPersonal,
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
  const lines = balanceLines(summary, member.id);
  const plus = [lines.paidToOthers > 0 && 'paid to others', lines.holding < 0 && 'the treasure shortfall'].filter((s): s is string => !!s);
  const less = ['the share of the costs', lines.holding > 0 && 'the treasure cash in hand', lines.receivedBack > 0 && 'what was received back'].filter((s): s is string => !!s);
  const sumNote = `Paid in${plus.length ? `, plus ${plus.join(' and ')}` : ''}, less ${less.length > 1 ? `${less.slice(0, -1).join(', ')} and ${less[less.length - 1]}` : less[0]}.`;
  const personalLine = personalMoneyText(summary.personal[member.id]);
  const openExpense = (e: Expense) => router.push(`/tour/${id}/expense-form?expenseId=${e.id}`);
  const early = new Set(summary.enteredBeforeStart);
  const holders = new Set(summary.members.filter((m) => m.isPotHolder).map((m) => m.id));

  function moved(t: Transfer): string {
    if (t.fromId === t.toId) return 'Added own money to the treasure';
    if (t.kind === 'payment') return whoPays(t, summary.members, 'done');
    if (t.fromId === member!.id) return holders.size > 1 ? `Added to the treasure (with ${nameOf(t.toId)})` : 'Added to the treasure';
    return `${nameOf(t.fromId)} added to the treasure`;
  }

  // Everything this person did with money on the tour, newest first: what they paid sellers (as an
  // advance or from the treasure), money they added to the treasure or received into it, and settle-up payments.
  type Event =
    | { kind: 'pay'; key: string; date: string; e: Expense; p: ExpensePayment }
    | { kind: 'move'; key: string; date: string; t: Transfer };
  const history: Event[] = [
    ...summary.expenses.flatMap((e) =>
      paymentsOf(e)
        .map((p, i) => ({ kind: 'pay' as const, key: `${e.id}:${i}`, date: p.date, e, p }))
        .filter((x) => x.p.payerId === member.id),
    ),
    ...b.transfers.map((t) => ({ kind: 'move' as const, key: t.id, date: t.date, t })),
  ].sort((x, y) => (x.date > y.date ? -1 : x.date < y.date ? 1 : 0));
  // A long tour's history would bury the page; the newest few show and the rest are one tap away.
  const shownHistory = allHistory ? history : history.slice(0, 5);
  const payWords = (e: Expense, p: ExpensePayment) => {
    const source = holders.has(p.payerId)
      ? paidFromOf(p, true, summary.treasureSince, early.has(e.id)) === 'tour' ? 'from the treasure' : 'as advance'
      : 'as advance';
    const fromTreasure = source === 'from the treasure';
    return {
      title: p.kind === 'refund' ? `Refund from ${e.title}` : `Paid ${e.title}`,
      detail: p.kind === 'refund'
        ? (fromTreasure ? 'back into the treasure' : 'back to them')
        : `${KIND[p.kind] ?? 'Payment'}${fromTreasure ? ' · from the treasure' : ''}`,
    };
  };

  return (
    <View style={styles.screen}>
      <ScreenHeader title={member.name} subtitle={subtitle} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingBottom: space.xl + insets.bottom + (member.removed ? 0 : 72) }} onScroll={fab.onScroll} scrollEventThrottle={32}>
        <SummaryPanel>
          <SummaryHeadline>{headline}</SummaryHeadline>
          <Figures
            items={[
              { label: 'Total paid', value: formatTaka(totalPaid) },
              { label: 'Tour cost', value: formatTaka(b.share) },
            ]}
          />
        </SummaryPanel>

        <Section title="Paid and cost">
          <Line label="Advance (paid sellers themselves)" value={advance} />
          <Line label="Into treasure" value={intoTreasure} />
          <Line label="Paid in total" value={totalPaid} strong />
          <Line label="Tour cost (their share)" value={b.share} strong />
        </Section>

        <View style={styles.personalLink}>
          <ListRow
            title="Personal money and spending"
            subtitle={personalLine ?? `${member.isOwner ? 'Your' : 'Their'} own money, kept apart from the tour`}
            accessibilityLabel={`Personal money and spending${personalLine ? `, ${personalLine}` : ''}`}
            left={<Icon icon={PiggyBank} size={20} color={colors.teal} />}
            right={<Icon icon={ChevronRight} color={colors.muted} />}
            onPress={openPersonal}
          />
        </View>

        {member.note || photos.length > 0 ? (
          <Section title="Note and photos">
            <View style={styles.noteBlock}>
              {member.note ? <Text style={text.body}>{member.note}</Text> : null}
              <PhotoStrip files={photos} />
            </View>
          </Section>
        ) : null}

        <Section title="How the balance adds up">
          <Line label="Paid in" value={lines.paidIn} />
          {lines.paidToOthers > 0 ? <Line label="Paid to others" value={lines.paidToOthers} /> : null}
          {lines.holding < 0 ? <Line label="Treasure short by" value={-lines.holding} /> : null}
          <Line label="Share of the costs" value={lines.share} />
          {lines.holding > 0 ? <Line label="Treasure cash in hand" value={lines.holding} /> : null}
          {lines.receivedBack > 0 ? <Line label="Received back" value={lines.receivedBack} /> : null}
          <View style={styles.line}>
            <Text style={styles.totalLabel}>Balance</Text>
            <Money value={b.balance} signed settled={summary.settled} />
          </View>
          <Text style={styles.sumNote}>{sumNote}</Text>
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

        {history.length > 0 ? (
          <Section title="History" testID="history">
            <View style={styles.listError}>
              <FieldMessage message={listError} />
            </View>
            {shownHistory.map((h) => {
              if (h.kind === 'pay') {
                const w = payWords(h.e, h.p);
                return (
                  <ListRow
                    key={h.key}
                    title={w.title}
                    subtitle={`${dayLabel(h.date)} · ${w.detail}`}
                    accessibilityLabel={`${w.title}, ${w.detail}, ${formatDate(h.date)}, ${formatTaka(h.p.amount)}`}
                    left={<CategoryIcon category={h.e.category} />}
                    right={<Money value={h.p.amount} />}
                    onPress={() => openExpense(h.e)}
                  />
                );
              }
              const t = h.t;
              const line = `${moved(t)}, ${formatTaka(t.amount)}`;
              const row = {
                title: moved(t),
                subtitle: t.note ? `${dayLabel(t.date)} · ${t.note}` : dayLabel(t.date),
                left: <Icon icon={t.kind === 'payment' ? Scale : HandCoins} size={20} color={colors.teal} />,
                right: <Money value={t.amount} />,
              };
              // Money into the treasure opens for editing and can be removed; a payment between people is changed from Settle.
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
                          accessibilityLabel={`Remove from treasure, ${line}`}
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
                      <Text style={[text.body, styles.confirmText]}>Remove this from the treasure?</Text>
                      <Button title="Cancel" variant="outline" style={styles.small} onPress={() => setConfirmId(null)} />
                      <Button title="Yes, delete" style={styles.small} onPress={() => removeAdvance(t.id)} />
                    </View>
                  ) : null}
                </View>
              );
            })}
            {shownHistory.length < history.length ? (
              <View style={styles.settleAction}>
                <Button title={`Show all ${history.length}`} variant="outline" onPress={() => setAllHistory(true)} />
              </View>
            ) : null}
          </Section>
        ) : null}
      </ScrollView>
      {member.removed ? null : <AddMenu compact={fab.compact} hidden={fab.hidden} options={addOptions} accessibilityLabel={`Add for ${member.name}`} />}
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

const styles = StyleSheet.create({
  personalLink: { marginTop: space.xl, backgroundColor: colors.surface, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line },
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
  sumNote: { ...text.small, paddingHorizontal: space.lg, paddingVertical: space.sm },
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
