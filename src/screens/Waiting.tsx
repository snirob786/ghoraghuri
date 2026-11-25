import { paymentLine } from '../features/expenses/paymentLine';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isOnline } from '../cloud/runner';
import { NEEDS_INTERNET } from '../cloud/people';
import { dayLabel } from '../features/expenses/dates';
import type { Expense, Transfer } from '../money/types';
import { useFocusEffect, useLocalSearchParams, useRouter } from '../navigation/router';
import { useSyncRunner, useTourService } from '../providers/providers';
import { colors, fontFamily, fontSize, radius, space, text } from '../theme/tokens';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { FieldMessage } from '../ui/FieldMessage';
import { ListRow } from '../ui/ListRow';
import { Money } from '../ui/Money';
import { ScreenHeader } from '../ui/ScreenHeader';
import { SummaryHeadline, SummaryPanel } from '../ui/Summary';

type Entry = { kind: 'expense'; e: Expense } | { kind: 'transfer'; e: Transfer };

/** Tour entries a member logged, waiting for a treasurer (design §6). Treasurers and the owner approve or reject; members see their own. */
export default function Waiting() {
  const router = useRouter();
  const service = useTourService();
  const runner = useSyncRunner();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [runsMoney, setRunsMoney] = useState(false);
  const [tourName, setTourName] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    const w = service.waitingEntries(id);
    setEntries([
      ...w.expenses.map((e) => ({ kind: 'expense' as const, e })),
      ...w.transfers.map((e) => ({ kind: 'transfer' as const, e })),
    ].sort((a, b) => b.e.date.localeCompare(a.e.date)));
    setNames(Object.fromEntries(service.tourSummary(id).members.map((m) => [m.id, m.name])));
    setRunsMoney(service.access(id).runsMoney);
    setTourName(service.getTour(id)?.name ?? '');
  }, [service, id]);
  useFocusEffect(load);

  const nameOf = (memberId: string | null) => (memberId && names[memberId]) || 'Someone';
  const title = ({ kind, e }: Entry) =>
    kind === 'expense' ? e.title : e.kind === 'payment' ? `${nameOf(e.fromId)} paid ${nameOf(e.toId)}` : `${nameOf(e.fromId)} gave ${nameOf(e.toId)} for the budget`;
  const subtitle = ({ kind, e }: Entry) => (kind === 'expense' ? `${dayLabel(e.date)} · ${paymentLine(e, new Map(Object.entries(names)))}` : dayLabel(e.date));

  async function approve(x: Entry) {
    setBusy(true);
    setError(null);
    try {
      // Approving must reach the server, so it waits for a working connection first.
      if (!(await isOnline(runner))) return setError(NEEDS_INTERNET);
      service.approveEntry(x.kind, x.e.id);
      runner.runNow();
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  function reject(x: Entry) {
    setConfirm(null);
    setError(null);
    try {
      service.rejectEntry(x.kind, x.e.id);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    }
  }

  const count = `${entries.length} ${entries.length === 1 ? 'entry is' : 'entries are'} waiting`;
  return (
    <View style={styles.screen}>
      <ScreenHeader title="Waiting for treasurer" eyebrow={tourName} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingBottom: space.xl + insets.bottom }}>
        {entries.length === 0 ? (
          <EmptyState title="Nothing is waiting" body="Every entry has been looked at." />
        ) : (
          <>
            <SummaryPanel>
              <SummaryHeadline>{count}</SummaryHeadline>
              <Text style={styles.onTeal}>
                {runsMoney ? 'They count in balances once you approve them. Approving needs internet.' : 'They count in balances once a treasurer approves them.'}
              </Text>
            </SummaryPanel>
            <View style={styles.message}><FieldMessage message={error} /></View>
            <View style={styles.list}>
              {entries.map((x) => {
                const name = title(x);
                return (
                  <View key={x.e.id} style={styles.item}>
                    <ListRow title={name} subtitle={subtitle(x)} right={<Money value={x.e.amount} />} />
                    {!runsMoney ? (
                      <Text style={styles.tag}>Waiting for treasurer</Text>
                    ) : confirm === x.e.id ? (
                      <View accessibilityLiveRegion="polite" style={styles.actions}>
                        <Text style={[text.body, styles.grow]}>{`Reject ${name}? It will be deleted.`}</Text>
                        <Button title="Cancel" variant="outline" accessibilityLabel={`Keep ${name}`} onPress={() => setConfirm(null)} />
                        <Button title="Yes, reject" variant="danger" accessibilityLabel={`Yes, reject ${name}`} onPress={() => reject(x)} />
                      </View>
                    ) : (
                      <View style={styles.actions}>
                        <Button title="Reject" variant="outline" accessibilityLabel={`Reject ${name}`} onPress={() => setConfirm(x.e.id)} disabled={busy} />
                        <Button title="Approve" variant="teal" accessibilityLabel={`Approve ${name}`} onPress={() => approve(x)} disabled={busy} />
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  onTeal: { fontFamily: fontFamily.medium, fontSize: fontSize.callout, color: colors.onTeal },
  message: { paddingHorizontal: space.lg, paddingTop: space.sm },
  list: { backgroundColor: colors.surface, borderTopWidth: 1, borderColor: colors.line, marginTop: space.sm },
  item: { borderBottomWidth: 1, borderBottomColor: colors.line, paddingBottom: space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: space.sm, paddingHorizontal: space.lg },
  grow: { flexGrow: 1, flexBasis: 160 },
  tag: {
    alignSelf: 'flex-start',
    marginLeft: space.lg,
    fontFamily: fontFamily.bold,
    fontSize: 12,
    color: colors.forest,
    backgroundColor: colors.warnTint,
    borderRadius: radius.chip,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    overflow: 'hidden',
  },
});
