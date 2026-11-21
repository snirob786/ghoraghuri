import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';
import { formatTaka } from '../money/taka';
import type { Paisa } from '../money/types';
import { colors, fontFamily, tabular } from '../theme/tokens';

type Props = { value: Paisa; signed?: boolean; style?: StyleProp<TextStyle> };

export function Money({ value, signed = false, style }: Props) {
  const amount = formatTaka(Math.abs(value));
  if (!signed) {
    return <Text style={[styles.base, style]}>{amount}</Text>;
  }
  const kind = value > 0 ? 'gets' : value < 0 ? 'owes' : 'settled';
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  const color = value > 0 ? colors.gets : value < 0 ? colors.owes : colors.muted;
  return (
    <Text style={[styles.base, { color }, style]}>
      {sign}
      {amount}
      <Text style={styles.word}> {kind}</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  base: { fontFamily: fontFamily.extrabold, fontSize: 15, color: colors.forest, ...tabular },
  word: { fontFamily: fontFamily.semibold, fontSize: 12 },
});
