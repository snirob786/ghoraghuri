import { BedDouble, Bus, Receipt, Ticket, Utensils, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { colors } from '../theme/tokens';
import { Icon } from './Icon';

// Categories the owner adds themselves get the receipt.
const ICONS: Record<string, LucideIcon> = { Food: Utensils, Transport: Bus, Stay: BedDouble, Activities: Ticket };

/** Decorative: the row already names the expense. */
export function CategoryIcon({ category }: { category: string }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.circle}>
      <Icon icon={ICONS[category] ?? Receipt} color={colors.teal} />
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tealTint },
});
