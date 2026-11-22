import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatTaka } from '../money/taka';
import type { Paisa } from '../money/types';
import { categoryPalette, colors, fontFamily, minTap } from '../theme/tokens';
import { ripple, withPressed } from './press';

/** `onSelect` turns each legend item into a button, so a category can lead to its expenses. */
type Props = { data: { category: string; total: Paisa }[]; onSelect?: (category: string) => void };

export function CategoryBar({ data, onSelect }: Props) {
  const items = data.filter((d) => d.total > 0);
  if (items.length === 0) return null;
  return (
    <View>
      <View style={styles.bar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {items.map((d, i) => (
          <View key={d.category} style={{ flex: d.total, backgroundColor: categoryPalette[i % categoryPalette.length] }} />
        ))}
      </View>
      <View style={styles.legend}>
        {items.map((d, i) => {
          const content = (
            <>
              <View style={[styles.dot, { backgroundColor: categoryPalette[i % categoryPalette.length] }]} />
              <Text style={styles.label}>{`${d.category} ${formatTaka(d.total)}`}</Text>
            </>
          );
          return onSelect ? (
            <Pressable
              key={d.category}
              accessibilityRole="button"
              accessibilityLabel={`Show ${d.category} expenses`}
              onPress={() => onSelect(d.category)}
              android_ripple={ripple}
              style={withPressed(styles.item, styles.tappable)}
            >
              {content}
            </Pressable>
          ) : (
            <View key={d.category} style={styles.item}>{content}</View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.line },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 8 },
  tappable: { minHeight: minTap, borderRadius: 8 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  label: { fontFamily: fontFamily.semibold, fontSize: 12, color: colors.forest },
});
