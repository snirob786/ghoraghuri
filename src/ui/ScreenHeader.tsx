import { ArrowLeft, ChevronLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontFamily, fontSize, minTap, space, text } from '../theme/tokens';
import { Icon } from './Icon';

type Props = {
  title: string;
  /** Small context line under the title, e.g. the tour name on a tab. */
  eyebrow?: string;
  /** Small line below the title, e.g. dates and people. */
  subtitle?: string;
  /** Shows a back control when given. */
  onBack?: () => void;
  /** Spoken label of the back control. */
  backLabel?: string;
  /** Shows a text link ("< Tours") on its own line instead of the arrow. */
  backText?: string;
  right?: ReactNode;
  /** Content has scrolled under the bar: lift it with a shadow so the edge is clear. */
  raised?: boolean;
};

/** The one screen header: fixed teal bar under the status bar, title as a header, optional back control. */
export function ScreenHeader({ title, eyebrow, subtitle, onBack, backLabel = 'Back', backText, right, raised }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View testID="screen-header" style={[styles.wrap, raised && styles.raised, { paddingTop: insets.top + space.md }]}>
      {onBack && backText ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={backLabel}
          onPress={onBack}
          android_ripple={{ color: colors.tealDeep }}
          style={({ pressed }) => [styles.backLink, pressed && styles.pressed]}
        >
          <Icon icon={ChevronLeft} color={colors.surface} />
          <Text style={styles.backText}>{backText}</Text>
        </Pressable>
      ) : null}
      <View style={styles.row}>
        {onBack && !backText ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={backLabel}
            onPress={onBack}
            android_ripple={{ color: colors.tealDeep, borderless: true }}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          >
            <Icon icon={ArrowLeft} color={colors.surface} />
          </Pressable>
        ) : null}
        <View style={styles.titles}>
          <Text accessibilityRole="header" style={styles.titleText}>
            {title}
          </Text>
          {eyebrow ? (
            <Text style={styles.context} numberOfLines={1}>
              {eyebrow}
            </Text>
          ) : null}
          {subtitle ? <Text style={styles.context}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.teal, paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.xs, zIndex: 1 },
  raised: { elevation: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  back: { minWidth: minTap, minHeight: minTap, alignItems: 'center', justifyContent: 'center', marginLeft: -space.md },
  backLink: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: minTap, paddingRight: space.md, gap: space.xs },
  backText: { fontFamily: fontFamily.bold, fontSize: fontSize.body, color: colors.surface },
  pressed: { opacity: 0.85 },
  titles: { flex: 1, gap: 2 },
  context: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.onTeal },
  titleText: { ...text.title, fontSize: fontSize.large, color: colors.surface },
});
