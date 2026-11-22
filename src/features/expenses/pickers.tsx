import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fontFamily, minTap, radius, space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';

export type PersonOption = { id: string; name: string };

export function CategoryPicker({
  categories,
  value,
  onPick,
  onAdd,
}: {
  categories: string[];
  value: string;
  onPick: (category: string) => void;
  onAdd: (category: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');

  function submit() {
    if (draft.trim()) onAdd(draft.trim());
    setDraft('');
    setAdding(false);
  }

  return (
    <View style={styles.block}>
      <View style={styles.chips}>
        {categories.map((c) => (
          <Chip key={c} label={c} accessibilityLabel={`Category ${c}`} selected={c === value} onPress={() => onPick(c)} />
        ))}
        {adding ? null : <Chip label="+ Add category" onPress={() => setAdding(true)} />}
      </View>
      {adding ? (
        <View style={styles.addRow}>
          <TextInput
            accessibilityLabel="New category"
            value={draft}
            onChangeText={setDraft}
            placeholder="Category name"
            placeholderTextColor={colors.muted}
            style={styles.input}
          />
          <Button title="Add" accessibilityLabel="Add category" onPress={submit} />
        </View>
      ) : null}
    </View>
  );
}

export function PayerPicker({
  people,
  payerId,
  onPick,
  labelPrefix = 'Paid by',
}: {
  people: PersonOption[];
  payerId: string;
  onPick: (id: string) => void;
  /** Spoken label is `${labelPrefix} ${name}`. */
  labelPrefix?: string;
}) {
  return (
    <View style={styles.payers}>
      {people.map((p) => {
        const selected = p.id === payerId;
        return (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            accessibilityLabel={`${labelPrefix} ${p.name}`}
            accessibilityState={{ selected }}
            onPress={() => onPick(selected ? '' : p.id)}
            style={styles.payer}
          >
            <View style={[styles.avatar, selected && styles.avatarSelected]}>
              <Text style={styles.avatarLetter}>{p.name.charAt(0).toUpperCase()}</Text>
              {selected ? (
                <View style={styles.badge}>
                  <Icon icon={Check} size={12} color={colors.surface} />
                </View>
              ) : null}
            </View>
            <Text style={[styles.payerName, selected && styles.payerNameSelected]} numberOfLines={1}>
              {p.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  addRow: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  input: {
    flex: 1,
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
  payers: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  payer: { minWidth: 64, minHeight: minTap, alignItems: 'center', gap: space.xs, paddingVertical: space.xs },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: colors.sand,
  },
  avatarSelected: { borderColor: colors.marigold },
  avatarLetter: { fontFamily: fontFamily.extrabold, fontSize: 16, color: colors.surface },
  badge: {
    position: 'absolute',
    right: -6,
    bottom: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.forest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  payerName: { fontFamily: fontFamily.medium, fontSize: 12, color: colors.muted, maxWidth: 72 },
  payerNameSelected: { fontFamily: fontFamily.extrabold, color: colors.forest },
});
