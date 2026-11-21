import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fontFamily, fontSize } from '../theme/tokens';
import { Logo } from './Logo';

type Props = { title: string; body: string; children?: ReactNode };

export function EmptyState({ title, body, children }: Props) {
  return (
    <View style={styles.wrap}>
      <Logo size={64} decorative />
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <Text style={styles.body}>{body}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingHorizontal: 22, paddingTop: 34, gap: 10 },
  title: { fontFamily: fontFamily.extrabold, fontSize: 19, letterSpacing: -0.4, color: colors.forest, marginTop: 4 },
  body: { fontFamily: fontFamily.medium, fontSize: fontSize.callout, color: colors.muted, textAlign: 'center', marginBottom: 8 },
});
