import type { LucideIcon } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fontFamily } from '../theme/tokens';
import { Icon } from './Icon';

/** Tab label: the active tab is bold teal, so colour is not the only cue. */
export function TabLabel({ title, focused, color }: { title: string; focused: boolean; color: string }) {
  return (
    <Text maxFontSizeMultiplier={1.3} style={[styles.label, { color, fontFamily: focused ? fontFamily.bold : fontFamily.semibold }]}>
      {title}
    </Text>
  );
}

/** Tab icon; the active tab sits on a soft teal pill, the Android pattern for "you are here". */
export function TabIcon({ icon, focused, color }: { icon: LucideIcon; focused: boolean; color: string }) {
  return (
    <View testID="tab-indicator" style={[styles.pill, focused && styles.pillActive]}>
      <Icon icon={icon} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 12, lineHeight: 16 },
  pill: { width: 60, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
  pillActive: { backgroundColor: colors.tealTint },
});
