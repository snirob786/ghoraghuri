import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fontFamily, fontSize, minTap, space } from '../theme/tokens';
import { ripple, withPressed } from './press';

type Props = {
  title: string;
  subtitle?: string;
  left?: ReactNode;
  detail?: ReactNode;
  right?: ReactNode;
  /** A control of its own beside the tappable row, kept outside it so screen readers reach it separately. */
  after?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
};

export function ListRow({ title, subtitle, left, detail, right, after, onPress, accessibilityLabel }: Props) {
  const row = (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel}
      disabled={!onPress}
      onPress={onPress}
      android_ripple={onPress ? ripple : undefined}
      style={onPress ? withPressed(styles.row, after != null && styles.inner) : [styles.row, after != null && styles.inner]}
    >
      {left}
      <View style={styles.main}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        {detail}
      </View>
      {right}
    </Pressable>
  );
  if (after == null) return row;
  return (
    <View style={styles.withAfter}>
      {row}
      {after}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: minTap,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  inner: { flex: 1, borderBottomWidth: 0, paddingRight: space.sm },
  withAfter: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: space.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  main: { flex: 1, minWidth: 96, gap: 2 },
  title: { fontFamily: fontFamily.bold, fontSize: fontSize.body, color: colors.forest },
  subtitle: { fontFamily: fontFamily.medium, fontSize: fontSize.small, color: colors.muted },
});
