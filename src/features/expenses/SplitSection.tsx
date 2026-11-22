import { Check } from 'lucide-react-native';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { formatTaka } from '../../money/taka';
import type { Paisa } from '../../money/types';
import { colors, fontFamily, fontSize, minTap, radius, space, tabular, text } from '../../theme/tokens';
import { Icon } from '../../ui/Icon';
import { ripple, withPressed } from '../../ui/press';
import type { PersonOption } from './pickers';

type Props = {
  people: PersonOption[];
  sharedIds: string[];
  onToggle: (id: string) => void;
  custom: boolean;
  onCustom: (on: boolean) => void;
  /** Per-person amounts: computed for an equal split, typed text in custom mode. */
  equal: Record<string, Paisa> | null;
  customText: Record<string, string>;
  onCustomText: (id: string, value: string) => void;
  /** Custom mode only: difference between the amount and the typed shares. */
  difference: Paisa | null;
  invalidShare: boolean;
  total: Paisa | null;
};

export function SplitSection(p: Props) {
  const shared = p.people.filter((m) => p.sharedIds.includes(m.id));
  const adds = p.custom ? p.difference === 0 && !p.invalidShare : p.equal !== null;

  let status: string | null = null;
  if (shared.length === 0) status = 'Choose at least one person to share the expense.';
  else if (p.total !== null) {
    if (adds) status = `Shares add up to ${formatTaka(p.total)}`;
    else if (p.invalidShare) status = 'Enter each share as an amount, like 120 or 99.50.';
    else if (p.difference !== null) {
      status = p.difference > 0 ? `${formatTaka(p.difference)} left to assign` : `${formatTaka(-p.difference)} over`;
    }
  }

  return (
    <View style={styles.block}>
      <Text style={styles.heading}>{p.custom ? 'Split between' : `Split equally between ${shared.length}`}</Text>
      <View style={styles.toggles}>
        {p.people.map((m) => {
          const on = p.sharedIds.includes(m.id);
          return (
            <Pressable
              key={m.id}
              accessibilityRole="checkbox"
              accessibilityLabel={`Split with ${m.name}`}
              accessibilityState={{ checked: on }}
              onPress={() => p.onToggle(m.id)}
              android_ripple={ripple}
              style={withPressed(styles.toggle, on && styles.toggleOn)}
            >
              {on ? <Icon icon={Check} size={16} color={colors.surface} /> : null}
              <Text style={[styles.toggleText, on && styles.toggleTextOn]}>{m.name}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.switchRow}>
        <Text style={text.body}>Custom amounts</Text>
        <Switch
          accessibilityLabel="Custom amounts"
          value={p.custom}
          onValueChange={p.onCustom}
          trackColor={{ true: colors.teal, false: colors.lightGrey }}
        />
      </View>

      <View style={styles.list}>
        {shared.map((m) => (
          <View key={m.id} style={styles.row}>
            <Text style={text.body}>{m.name}</Text>
            {p.custom ? (
              <TextInput
                accessibilityLabel={`Amount for ${m.name}`}
                value={p.customText[m.id] ?? ''}
                onChangeText={(v) => p.onCustomText(m.id, v)}
                keyboardType="decimal-pad"
                selectTextOnFocus
                placeholder="0"
                placeholderTextColor={colors.grey}
                style={styles.shareInput}
              />
            ) : (
              <Text style={styles.amount}>{p.equal ? formatTaka(p.equal[m.id] ?? 0) : '–'}</Text>
            )}
          </View>
        ))}
      </View>

      {status ? (
        <View style={styles.status}>
          {adds ? <Icon icon={Check} size={16} color={colors.gets} /> : null}
          <Text style={[styles.statusText, { color: adds ? colors.gets : colors.owes }]}>{status}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.sm },
  heading: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.forest },
  toggles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  toggle: {
    minHeight: minTap,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.md,
    borderRadius: radius.chip,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  toggleOn: { backgroundColor: colors.teal, borderColor: colors.teal },
  toggleText: { fontFamily: fontFamily.bold, fontSize: fontSize.callout, color: colors.forest },
  toggleTextOn: { color: colors.surface },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: minTap },
  list: { backgroundColor: colors.surface, borderRadius: radius.card, overflow: 'hidden' },
  row: {
    minHeight: minTap,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  amount: { fontFamily: fontFamily.extrabold, fontSize: 15, color: colors.forest, ...tabular },
  shareInput: {
    minWidth: 110,
    minHeight: minTap,
    paddingHorizontal: space.sm,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.button,
    backgroundColor: colors.sand,
    textAlign: 'right',
    fontFamily: fontFamily.extrabold,
    fontSize: 15,
    color: colors.forest,
    ...tabular,
  },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  statusText: { fontFamily: fontFamily.bold, fontSize: fontSize.label },
});
