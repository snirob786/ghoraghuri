import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';
import { formatTaka } from '../money/taka';
import type { Paisa } from '../money/types';
import { colors, fontFamily, tabular } from '../theme/tokens';

type Props = { value: Paisa; signed?: boolean; style?: StyleProp<TextStyle>; accessibilityLabel?: string };

export function Money({ value, signed = false, style, accessibilityLabel }: Props) {
  const amount = formatTaka(Math.abs(value));
  if (!signed) {
    return <Text accessibilityLabel={accessibilityLabel} style={[styles.base, style]}>{amount}</Text>;
  }
  const kind = value > 0 ? 'gets' : value < 0 ? 'owes' : 'settled';
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  const color = value > 0 ? colors.gets : value < 0 ? colors.owes : colors.muted;
  // Spoken form avoids reading the typographic minus (U+2212) oddly.
  const spoken = value === 0 ? 'settled' : `${kind} ${amount.replace('৳', '')} taka`;
  return (
    <Text accessibilityLabel={accessibilityLabel ?? spoken} style={[styles.base, { color }, style]}>
      {sign}
      {amount}
      <Text style={styles.word}> {kind}</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  base: { flexShrink: 1, textAlign: 'right', fontFamily: fontFamily.extrabold, fontSize: 15, color: colors.forest, ...tabular },
  word: { fontFamily: fontFamily.semibold, fontSize: 12 },
});
