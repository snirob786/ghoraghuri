import type { LucideIcon } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fontFamily } from '../theme/tokens';
import { Icon } from './Icon';

/** Tab label: the active tab is bold, so colour is not the only cue. */
export function TabLabel({ title, focused, color }: { title: string; focused: boolean; color: string }) {
  return (
    <Text maxFontSizeMultiplier={1.3} style={[styles.label, { color, fontFamily: focused ? fontFamily.bold : fontFamily.semibold }]}>
      {title}
    </Text>
  );
}

/** Tab icon with a small Lake Teal bar above it on the active tab. */
export function TabIcon({ icon, focused, color }: { icon: LucideIcon; focused: boolean; color: string }) {
  return (
    <View style={styles.iconWrap}>
      <View testID="tab-indicator" style={[styles.bar, focused && styles.barActive]} />
      <Icon icon={icon} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 12 },
  iconWrap: { alignItems: 'center' },
  bar: { height: 3, width: 24, borderRadius: 2, marginBottom: 3, backgroundColor: 'transparent' },
  barActive: { backgroundColor: colors.teal },
});
