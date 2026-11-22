import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fontFamily, fontSize, minTap, space } from '../theme/tokens';
import { ripple, withPressed } from './press';

type Props = { title: string; subtitle?: string; left?: ReactNode; detail?: ReactNode; right?: ReactNode; onPress?: () => void; accessibilityLabel?: string };

export function ListRow({ title, subtitle, left, detail, right, onPress, accessibilityLabel }: Props) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel}
      disabled={!onPress}
      onPress={onPress}
      android_ripple={onPress ? ripple : undefined}
      style={onPress ? withPressed(styles.row) : styles.row}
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
  main: { flex: 1, minWidth: 96, gap: 2 },
  title: { fontFamily: fontFamily.bold, fontSize: fontSize.body, color: colors.forest },
  subtitle: { fontFamily: fontFamily.medium, fontSize: fontSize.small, color: colors.muted },
});
