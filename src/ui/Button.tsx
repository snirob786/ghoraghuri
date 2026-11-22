import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { colors, fontFamily, fontSize, minTap, radius, space } from '../theme/tokens';
import { ripple, withPressed } from './press';

type Variant = 'primary' | 'teal' | 'outline' | 'quiet' | 'onTeal' | 'danger';
type Props = {
  title: string;
  onPress: () => void;
  variant?: Variant;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

export function Button({ title, onPress, variant = 'primary', disabled, style, accessibilityLabel }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={ripple}
      style={withPressed(styles.base, containerStyles[variant], disabled && styles.disabled, style)}
    >
      <Text style={[styles.label, { color: labelColor[variant] }]}>{title}</Text>
    </Pressable>
  );
}

const labelColor: Record<Variant, string> = {
  primary: colors.onMarigold,
  teal: colors.surface,
  outline: colors.teal,
  quiet: colors.teal,
  onTeal: colors.surface,
  danger: colors.surface,
};

const containerStyles = StyleSheet.create({
  primary: { backgroundColor: colors.marigold },
  teal: { backgroundColor: colors.teal },
  outline: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.teal },
  quiet: { backgroundColor: 'transparent' },
  /** Secondary action on the teal header. */
  onTeal: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.onTeal },
  /** The confirming tap of something that cannot be undone. */
  danger: { backgroundColor: colors.owes },
});

const styles = StyleSheet.create({
  base: {
    minHeight: minTap,
    borderRadius: radius.button,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    paddingVertical: space.xs,
    overflow: 'hidden',
  },
  label: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, textAlign: 'center' },
  disabled: { opacity: 0.5 },
});
