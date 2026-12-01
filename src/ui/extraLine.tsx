import { StyleSheet, Text } from 'react-native';
import { colors, fontFamily } from '../theme/tokens';

/** One quiet line under a row when the entry has a note or photos; nothing otherwise. */
export function extraLine(note: string | undefined, photos: number) {
  const parts = [note?.trim(), photos > 0 ? `${photos} ${photos === 1 ? 'photo' : 'photos'}` : ''].filter(Boolean);
  return parts.length ? <Text numberOfLines={1} style={styles.extra}>{parts.join(' · ')}</Text> : null;
}

const styles = StyleSheet.create({
  extra: { fontFamily: fontFamily.medium, fontSize: 12, color: colors.muted, marginTop: 2 },
});
