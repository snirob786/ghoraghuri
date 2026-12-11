import { Check, X } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatTaka, plainTaka } from '../../money/taka';
import type { Paisa } from '../../money/types';
import { colors, fontFamily, fontSize, minTap, radius, space, tabular } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { DateField } from '../../ui/DateField';
import { Icon } from '../../ui/Icon';
import { ripple, withPressed } from '../../ui/press';
import { todayIso } from './dates';
import type { PaidFrom } from '../../money/types';
import { paymentRowStatus, type PaymentRow } from './paymentRows';
import { PayerPicker, type PersonOption } from './pickers';

type Props = {
  people: PersonOption[];
  rows: PaymentRow[];
  onChange: (rows: PaymentRow[]) => void;
  /** The expense amount, or null while it is not a valid amount. */
  total: Paisa | null;
  /** Who a new payment starts with: the treasurer when there is one. */
  defaultPayerId: string;
  /** Treasurers: only their payments can come from the tour money, so only theirs offer the choice. */
  holderIds?: string[];
  /** Where a treasurer's payment on a given day comes from when nobody chose. */
  sourceFor?: (day: string) => PaidFrom;
};

let nextKey = 0;
export const newPaymentKey = () => `pay-${++nextKey}`;

export function PaymentsSection({ people, rows, onChange, total, defaultPayerId, holderIds = [], sourceFor = () => 'tour' }: Props) {
  const status = paymentRowStatus(rows, total);

  function update(key: string, patch: Partial<PaymentRow>) {
    onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function add() {
    // A new payment starts at what is still due, paid by whoever paid last (or the treasurer).
    const left = status.kind === 'due' ? plainTaka(status.due) : '';
    const payerId = rows.length > 0 ? rows[rows.length - 1].payerId : defaultPayerId;
    onChange([...rows, { key: newPaymentKey(), payerId, amountText: left, date: todayIso() }]);
  }

  // Money the seller gave back: a cancelled night, a cheaper room. It goes to whoever got it (into the treasure when a
  // treasurer got it during the tour).
  function addRefund() {
    const payerId = defaultPayerId || (rows.length > 0 ? rows[rows.length - 1].payerId : '');
    onChange([...rows, { key: newPaymentKey(), payerId, amountText: '', date: todayIso(), refund: true }]);
  }

  return (
    <View style={styles.block}>
      <Text style={styles.heading}>Paid so far</Text>
      {rows.length === 0 ? <Text style={styles.hint}>Nothing paid yet. Add the advance, or save it as booked.</Text> : null}

      {rows.map((r, i) => (
        <View key={r.key} style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={[styles.cardTitle, r.refund && styles.refundTitle]}>
              {r.refund ? `Refund (payment ${i + 1}): money back from the seller` : i === 0 ? 'Advance or first payment' : `Payment ${i + 1}`}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove payment ${i + 1}`}
              onPress={() => onChange(rows.filter((x) => x.key !== r.key))}
              android_ripple={ripple}
              style={withPressed(styles.remove)}
            >
              <Icon icon={X} size={20} />
            </Pressable>
          </View>
          <PayerPicker people={people} payerId={r.payerId} onPick={(id) => update(r.key, { payerId: id })} labelPrefix={r.refund ? `Payment ${i + 1} refunded to` : `Payment ${i + 1} paid by`} />
          <View style={styles.amountRow}>
            <Text style={styles.currency}>৳</Text>
            <TextInput
              accessibilityLabel={`Payment ${i + 1} amount`}
              value={r.amountText}
              onChangeText={(v) => update(r.key, { amountText: v })}
              keyboardType="decimal-pad"
              selectTextOnFocus
              placeholder="0"
              placeholderTextColor={colors.grey}
              maxFontSizeMultiplier={1.3}
              style={styles.amountInput}
            />
          </View>
          {holderIds.includes(r.payerId) ? (
            <View style={styles.fromRow}>
              <Text style={styles.fromLabel}>{r.refund ? 'Back into' : 'Paid from'}</Text>
              <Chip
                label="Treasure"
                accessibilityLabel={`Payment ${i + 1} from treasure`}
                selected={(r.from ?? sourceFor(r.date)) === 'tour'}
                onPress={() => update(r.key, { from: 'tour' })}
              />
              <Chip
                label="Advance"
                accessibilityLabel={`Payment ${i + 1} as advance`}
                selected={(r.from ?? sourceFor(r.date)) === 'own'}
                onPress={() => update(r.key, { from: 'own' })}
              />
            </View>
          ) : null}
          <DateField label={`Payment ${i + 1} date`} value={r.date} onChange={(v) => v && update(r.key, { date: v })} shortcuts={['today', 'yesterday']} />
        </View>
      ))}

      <Button title={rows.length === 0 ? 'Add a payment' : 'Add another payment'} variant="outline" onPress={add} />
      {rows.some((r) => !r.refund) ? <Button title="Add a refund" variant="quiet" onPress={addRefund} /> : null}

      {status.kind !== 'unreadable' ? (
        <View style={styles.status} accessibilityLiveRegion="polite">
          {status.kind === 'paid' ? <Icon icon={Check} size={16} color={colors.gets} /> : null}
          <Text style={[styles.statusText, { color: status.kind === 'over' || status.kind === 'refundTooBig' ? colors.owes : status.kind === 'paid' ? colors.gets : colors.forest }]}>
            {status.kind === 'paid'
              ? 'Fully paid'
              : status.kind === 'over'
                ? `${formatTaka(status.over)} more than the cost`
                : status.kind === 'refundTooBig'
                  ? `Refunds are ${formatTaka(status.by)} more than was paid`
                  : `Still due to the seller: ${formatTaka(status.due)}`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.sm },
  heading: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.forest },
  hint: { fontFamily: fontFamily.medium, fontSize: fontSize.callout, color: colors.muted },
  card: { backgroundColor: colors.surface, borderRadius: radius.card, padding: space.md, gap: space.sm, borderWidth: 1, borderColor: colors.line },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  cardTitle: { flex: 1, fontFamily: fontFamily.bold, fontSize: fontSize.callout, color: colors.forest },
  remove: { width: minTap, height: minTap, alignItems: 'center', justifyContent: 'center', borderRadius: radius.chip },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  currency: { fontFamily: fontFamily.extrabold, fontSize: fontSize.large, color: colors.forest },
  amountInput: {
    flex: 1,
    minHeight: minTap,
    paddingHorizontal: space.md,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.button,
    backgroundColor: colors.sand,
    fontFamily: fontFamily.extrabold,
    fontSize: fontSize.body,
    color: colors.forest,
    ...tabular,
  },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  fromRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  fromLabel: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.forest },
  statusText: { fontFamily: fontFamily.bold, fontSize: fontSize.label },
  refundTitle: { color: colors.teal },
});
