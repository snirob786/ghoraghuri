import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Plus, type LucideIcon } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontFamily, fontSize, radius, space, text } from '../theme/tokens';
import { Button } from './Button';
import { Icon } from './Icon';
import { ripple, withPressed } from './press';

/** One thing the + button can add. `where` says in a few words where the money goes, so the choice is clear before it is made. */
export type AddOption = { key: string; title: string; where: string; icon: LucideIcon; onPress: () => void };

type Props = {
  options: AddOption[];
  /** The button's own words while there is room, e.g. "+ Add". Folded to a plus once the page scrolls. */
  label?: string;
  compact?: boolean;
  /** What TalkBack says for the button. */
  accessibilityLabel?: string;
};

/**
 * The same + button on every page. It opens a sheet of what can be added from here, each with where its money goes:
 * the treasure, someone's personal money, or a shared expense.
 */
export function AddMenu({ options, label = '+ Add', compact = false, accessibilityLabel = 'Add menu' }: Props) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const pick = (o: AddOption) => {
    setOpen(false);
    o.onPress();
  };
  return (
    <>
      <View style={styles.fab}>
        {compact ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            onPress={() => setOpen(true)}
            android_ripple={ripple}
            style={withPressed(styles.fabCompact)}
          >
            <Icon icon={Plus} color={colors.onMarigold} />
          </Pressable>
        ) : (
          <Button title={label} accessibilityLabel={accessibilityLabel} style={styles.fabButton} onPress={() => setOpen(true)} />
        )}
      </View>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <Pressable accessibilityLabel="Close" style={styles.backdrop} onPress={() => setOpen(false)} />
        <View style={[styles.sheet, { paddingBottom: space.lg + insets.bottom }]} accessibilityViewIsModal>
          <Text accessibilityRole="header" style={styles.title}>Add</Text>
          {options.map((o) => (
            <Pressable
              key={o.key}
              accessibilityRole="button"
              accessibilityLabel={o.title}
              accessibilityHint={o.where}
              onPress={() => pick(o)}
              android_ripple={ripple}
              style={withPressed(styles.option)}
            >
              <View style={styles.optionIcon}>
                <Icon icon={o.icon} size={20} color={colors.teal} />
              </View>
              <View style={styles.optionText}>
                <Text style={styles.optionTitle}>{o.title}</Text>
                <Text style={text.small}>{o.where}</Text>
              </View>
            </Pressable>
          ))}
          <Button title="Cancel" variant="outline" onPress={() => setOpen(false)} />
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fab: { position: 'absolute', right: space.lg, bottom: space.lg },
  fabButton: { minHeight: 56, borderRadius: radius.card, elevation: 3 },
  fabCompact: {
    width: 56, height: 56, borderRadius: radius.card, backgroundColor: colors.marigold,
    alignItems: 'center', justifyContent: 'center', elevation: 3, overflow: 'hidden',
  },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    backgroundColor: colors.sand,
    borderTopLeftRadius: radius.panel,
    borderTopRightRadius: radius.panel,
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    gap: space.sm,
  },
  title: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.forest, paddingBottom: space.xs },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 64,
    padding: space.md,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
  },
  optionIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.tealTint, alignItems: 'center', justifyContent: 'center' },
  optionText: { flex: 1, gap: 2 },
  optionTitle: { fontFamily: fontFamily.bold, fontSize: fontSize.body, color: colors.forest },
});
