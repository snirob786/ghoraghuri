import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fontFamily, minTap } from '../theme/tokens';

type Props = { title: string; subtitle?: string; right?: ReactNode; onPress?: () => void; accessibilityLabel?: string };

export function ListRow({ title, subtitle, right, onPress, accessibilityLabel }: Props) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel}
      disabled={!onPress}
      onPress={onPress}
      style={styles.row}
    >
      <View style={styles.main}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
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
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  main: { flex: 1 },
  title: { fontFamily: fontFamily.bold, fontSize: 15, color: colors.forest },
  subtitle: { fontFamily: fontFamily.medium, fontSize: 12, color: colors.muted },
});
