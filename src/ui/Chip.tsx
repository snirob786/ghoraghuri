import { Check } from 'lucide-react-native';
import { Pressable, StyleSheet, Text } from 'react-native';
import { colors, fontFamily, fontSize, minTap, radius, space } from '../theme/tokens';
import { Icon } from './Icon';
import { ripple, withPressed } from './press';

type Props = { label: string; onPress: () => void; selected?: boolean; accessibilityLabel?: string };

/** Filter/choice chip. Selected is shown by a checkmark and fill, not colour alone. */
export function Chip({ label, onPress, selected = false, accessibilityLabel }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      onPress={onPress}
      android_ripple={ripple}
      style={withPressed(styles.chip, selected && styles.selected)}
    >
      {selected ? <Icon icon={Check} size={16} color={colors.surface} /> : null}
      <Text maxFontSizeMultiplier={1.3} style={[styles.label, selected && styles.labelSelected]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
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
  selected: { backgroundColor: colors.teal, borderColor: colors.teal },
  label: { fontFamily: fontFamily.bold, fontSize: fontSize.callout, color: colors.forest },
  labelSelected: { color: colors.surface },
});
