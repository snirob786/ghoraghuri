import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontFamily, fontSize, inset, minTap, radius, space } from '../theme/tokens';
import { ripple, withPressed } from './press';

type Props = { message: string; actionLabel?: string; onAction?: () => void };

/**
 * A short confirmation floating above the tab bar and the gesture bar. It is absolutely
 * positioned, so nothing behind it moves, and it is a polite live region so TalkBack reads it.
 */
export function Snackbar({ message, actionLabel, onAction }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View
      testID="snackbar"
      accessibilityLiveRegion="polite"
      pointerEvents="box-none"
      style={[styles.bar, { bottom: insets.bottom + inset.aboveTabs + space.sm }]}
    >
      <Text style={styles.message}>{message}</Text>
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          onPress={onAction}
          android_ripple={ripple}
          style={withPressed(styles.action)}
        >
          <Text style={styles.actionText}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    minHeight: minTap,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingLeft: space.lg,
    paddingRight: space.xs,
    paddingVertical: space.xs,
    borderRadius: radius.button,
    backgroundColor: colors.forest,
  },
  message: { flex: 1, fontFamily: fontFamily.semibold, fontSize: fontSize.callout, color: colors.surface, paddingVertical: space.sm },
  action: { minHeight: minTap, minWidth: minTap, paddingHorizontal: space.md, alignItems: 'center', justifyContent: 'center', borderRadius: radius.button },
  actionText: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.marigold },
});
