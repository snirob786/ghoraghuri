import { StyleSheet, Text, View } from 'react-native';
import { avatarPalette, colors, fontFamily } from '../theme/tokens';

/** The same person keeps the same colour on every screen. */
export function avatarColor(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return avatarPalette[h % avatarPalette.length];
}

export function Avatar({ id, name, muted = false }: { id: string; name: string; muted?: boolean }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.avatar, { backgroundColor: muted ? colors.muted : avatarColor(id) }]}
    >
      <Text maxFontSizeMultiplier={1.2} style={styles.letter}>{name.charAt(0).toUpperCase()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  letter: { fontFamily: fontFamily.extrabold, fontSize: 15, color: colors.surface },
});
