import { Check, Plus, X } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from '../navigation/router';
import type { PackingItem } from '../money/types';
import { useTourService } from '../providers/providers';
import { useSnackbar } from '../providers/snackbar';
import { MAX_PACKING_NAME, ValidationError } from '../services/tourService';
import { colors, fontFamily, fontSize, minTap, radius, space, text } from '../theme/tokens';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { ListRow } from '../ui/ListRow';
import { ripple, withPressed } from '../ui/press';
import { ScreenHeader } from '../ui/ScreenHeader';

const STARTERS = ['NID card', 'Phone charger', 'Power bank', 'Medicine', 'Toothbrush', 'Towel'];
/** Items that already count as medicine, so the Medicine suggestion is not offered again. */
const MEDICINE = /medic|tablet|\btabs?\b|capsule|paracetamol|\bnapa\b|inhaler|eye ?drops?|saline|\bors\b|first.?aid|ঔষধ|ওষুধ/i;

/** The phone holder's own list for one tour: nothing here is shared or sent to the group. */
export default function Packing() {
  const router = useRouter();
  const service = useTourService();
  const snackbar = useSnackbar();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [items, setItems] = useState<PackingItem[]>(() => service.packingList(id));
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [choosing, setChoosing] = useState(false);

  // An Undo left on screen would act on a list that is no longer showing.
  useFocusEffect(useCallback(() => snackbar.dismissAction, [snackbar]));

  /** Runs a change and shows the list as it now stands. False means nothing was saved. */
  const change = (run: () => void): boolean => {
    let saved = true;
    try {
      run();
      setError('');
    } catch (e) {
      saved = false;
      if (e instanceof ValidationError) setError(e.message);
      else {
        console.error(e);
        snackbar.show('Could not save that. Nothing was changed. Please try again.');
      }
    }
    setItems(service.packingList(id));
    return saved;
  };

  const add = () => {
    if (change(() => service.addPackingItem(id, name))) setName('');
  };
  const remove = (item: PackingItem) => {
    if (change(() => service.removePackingItem(item.id))) {
      snackbar.show(`Removed ${item.name}`, { label: 'Undo', onPress: () => change(() => service.restorePackingItem(item.id)) });
    }
  };
  const copy = (fromId: string) => {
    let added = 0;
    if (!change(() => { added = service.copyPacking(fromId, id); })) return;
    setChoosing(false);
    snackbar.show(added ? `Added ${added} ${added === 1 ? 'item' : 'items'}` : 'Everything there is already on this list');
  };

  const packed = items.filter((i) => i.packed).length;
  const sources = service.packingSources(id);
  const listed = new Set(items.map((i) => i.name.toLowerCase()));
  const suggestions = STARTERS.filter((s) => !listed.has(s.toLowerCase()) && !(s === 'Medicine' && items.some((i) => MEDICINE.test(i.name))));

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScreenHeader title="Packing list" eyebrow={service.getTour(id)?.name} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {items.length > 0 ? (
          <View style={styles.progress}>
            <Text accessibilityLiveRegion="polite" style={text.body}>{`${packed} of ${items.length} packed`}</Text>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${(packed / items.length) * 100}%` }]} />
            </View>
          </View>
        ) : null}

        <View style={styles.addRow}>
          <TextInput
            accessibilityLabel="New item"
            value={name}
            onChangeText={(v) => {
              setName(v);
              setError('');
            }}
            onSubmitEditing={add}
            // Focus stays in the box so several things can be added in a row.
            submitBehavior="submit"
            returnKeyType="done"
            autoCapitalize="sentences"
            maxLength={MAX_PACKING_NAME}
            placeholder="What to bring"
            placeholderTextColor={colors.grey}
            style={styles.input}
          />
          <Pressable accessibilityRole="button" accessibilityLabel="Add item" onPress={add} android_ripple={ripple} style={withPressed(styles.add)}>
            <Icon icon={Plus} color={colors.surface} />
          </Pressable>
        </View>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}

        {items.length === 0 ? null : (
          <View style={styles.card}>
            {items.map((item, i) => (
              <View key={item.id} style={[styles.item, i > 0 && styles.divider]}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={item.name}
                  accessibilityState={{ checked: item.packed }}
                  onPress={() => change(() => service.setPacked(item.id, !item.packed))}
                  android_ripple={ripple}
                  style={withPressed(styles.tick)}
                >
                  <View style={[styles.box, item.packed && styles.boxOn]}>
                    {item.packed ? <Icon icon={Check} size={16} color={colors.surface} /> : null}
                  </View>
                  <Text style={[styles.name, item.packed && styles.done]}>{item.name}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${item.name}`}
                  onPress={() => remove(item)}
                  android_ripple={{ ...ripple, borderless: true }}
                  style={withPressed(styles.remove)}
                >
                  <Icon icon={X} size={18} color={colors.muted} />
                </Pressable>
              </View>
            ))}
          </View>
        )}

        {suggestions.length === 0 ? null : (
          <View style={styles.starters}>
            <Text style={text.small}>{items.length === 0 ? 'Nothing listed yet. Type above, or tap to add:' : 'Tap to add:'}</Text>
            <View style={styles.chips}>
              {suggestions.map((s) => (
                <Chip key={s} label={s} accessibilityLabel={`Add ${s}`} onPress={() => change(() => service.addPackingItem(id, s))} />
              ))}
            </View>
          </View>
        )}

        {sources.length === 0 ? null : choosing ? (
          <View style={styles.card}>
            {sources.map((s) => (
              <ListRow
                key={s.id}
                title={s.name}
                subtitle={`${s.count} ${s.count === 1 ? 'item' : 'items'}`}
                accessibilityLabel={`Copy from ${s.name}, ${s.count} ${s.count === 1 ? 'item' : 'items'}`}
                onPress={() => copy(s.id)}
              />
            ))}
            <Button title="Cancel" variant="quiet" onPress={() => setChoosing(false)} />
          </View>
        ) : (
          <Button title="Copy from another tour" variant="outline" onPress={() => setChoosing(true)} />
        )}

        <Text style={text.small}>Only for you. It is never sent to the group, but a backup includes it.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { padding: space.lg, paddingBottom: space.xl * 4, gap: space.md },
  progress: { gap: space.sm },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: colors.teal },
  addRow: { flexDirection: 'row', gap: space.sm },
  input: {
    flex: 1,
    minHeight: minTap,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: space.md,
    fontFamily: fontFamily.medium,
    fontSize: fontSize.body,
    color: colors.forest,
  },
  add: { width: minTap, minHeight: minTap, borderRadius: radius.button, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  error: { backgroundColor: colors.owesTint, borderRadius: radius.button, padding: space.md, fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.owes },
  starters: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  card: { backgroundColor: colors.surface, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', paddingRight: space.xs },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  tick: { flex: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.teal, borderColor: colors.teal },
  name: { ...text.body, flex: 1 },
  done: { color: colors.muted, textDecorationLine: 'line-through' },
  remove: { width: minTap, minHeight: minTap, alignItems: 'center', justifyContent: 'center' },
});
