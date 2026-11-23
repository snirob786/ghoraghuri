import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import type { Paisa } from '../money/types';
import { colors } from '../theme/tokens';
import { moveUnlessReduced } from './motion';

/** A balance against the largest one on the tour, -1 to 1: owes is negative, gets is positive. */
export function barFraction(balance: Paisa, max: Paisa): number {
  return max > 0 ? Math.max(-1, Math.min(1, balance / max)) : 0;
}

/**
 * Who owes and who gets, at a glance: owes grows left in red, gets grows right in green, from a
 * shared middle line. Decoration only: the signed amount beside it carries the meaning.
 */
export function OwesBar({ balance, max }: { balance: Paisa; max: Paisa }) {
  const f = barFraction(balance, max);
  const grow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.timing(grow, { toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    const cancel = moveUnlessReduced(() => anim.start(), () => grow.setValue(1));
    return () => {
      cancel();
      anim.stop();
    };
  }, [grow]);

  return (
    <View testID="owes-bar" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.track}>
      {f !== 0 ? (
        <Animated.View
          testID="owes-bar-fill"
          style={[
            styles.fill,
            f < 0
              ? { right: '50%', backgroundColor: colors.owes, transformOrigin: 'right' }
              : { left: '50%', backgroundColor: colors.gets, transformOrigin: 'left' },
            { width: `${Math.abs(f) * 50}%`, transform: [{ scaleX: grow }] },
          ]}
        />
      ) : null}
      <View style={styles.middle} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 6, borderRadius: 3, backgroundColor: colors.line, overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, bottom: 0, borderRadius: 3 },
  middle: { position: 'absolute', left: '50%', top: -2, bottom: -2, width: 2, marginLeft: -1, backgroundColor: colors.muted },
});
