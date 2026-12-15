import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Plus, type LucideIcon } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontFamily, fontSize, radius, space, text } from '../theme/tokens';
import { Button } from './Button';
import { Icon } from './Icon';
import { moveUnlessReduced } from './motion';
import { ripple, withPressed } from './press';

/**
 * Scroll state for the + button: folded to a plus once the page scrolls, out of the way while scrolling down (so it
 * never sits on an amount), back on any scroll up and at the end of the page, where the list leaves room under it.
 */
export function useAddButtonScroll() {
  const [state, setState] = useState({ compact: false, hidden: false });
  const lastY = useRef(0);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const y = contentOffset.y;
    const atEnd = y + layoutMeasurement.height >= contentSize.height - 8;
    const down = y > lastY.current;
    lastY.current = y;
    const next = { compact: y > 4, hidden: y > 4 && down && !atEnd };
    setState((s) => (s.compact === next.compact && s.hidden === next.hidden ? s : next));
  };
  return { ...state, onScroll };
}

/** One thing the + button can add. `where` says in a few words where the money goes, so the choice is clear before it is made. */
export type AddOption = { key: string; title: string; where: string; icon: LucideIcon; onPress: () => void };

type Props = {
  options: AddOption[];
  /** The button's own words while there is room, e.g. "+ Add". Folded to a plus once the page scrolls. */
  label?: string;
  compact?: boolean;
  /** Slid out of the way (see useAddButtonScroll); TalkBack and taps skip it meanwhile. */
  hidden?: boolean;
  /** What TalkBack says for the button. */
  accessibilityLabel?: string;
};

/**
 * The same + button on every page. It opens a sheet of what can be added from here, each with where its money goes:
 * the treasure, someone's personal money, or a shared expense.
 */
export function AddMenu({ options, label = '+ Add', compact = false, hidden = false, accessibilityLabel = 'Add menu' }: Props) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const slide = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const to = hidden ? 1 : 0;
    return moveUnlessReduced(
      () => Animated.timing(slide, { toValue: to, duration: 180, useNativeDriver: true }).start(),
      () => slide.setValue(to),
    );
  }, [hidden, slide]);
  const pick = (o: AddOption) => {
    setOpen(false);
    o.onPress();
  };
  return (
    <>
      <Animated.View
        style={[styles.fab, { transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [0, 120] }) }] }]}
        pointerEvents={hidden ? 'none' : 'auto'}
        accessibilityElementsHidden={hidden}
        importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      >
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
      </Animated.View>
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
