import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import type { TourSummary } from '../services/tourService';
import { colors } from '../theme/tokens';
import { moveUnlessReduced } from './motion';

const W = 64;
const H = 42;
const REAR = { x: 16, y: 32, r: 9 };
const FRONT = { x: 53, y: 35, r: 6 };

/** How far along the budget the spending has gone, 0 to 1; 0 without a budget. */
export function rideFraction({ total, spent }: Pick<TourSummary['budget'], 'total' | 'spent'>): number {
  return total > 0 ? Math.min(1, Math.max(0, spent / total)) : 0;
}

function Wheel({ r, x, y, turn }: { r: number; x: number; y: number; turn: Animated.AnimatedInterpolation<string> }) {
  const d = r * 2 + 2;
  return (
    <Animated.View style={[styles.wheel, { left: x - d / 2, top: y - d / 2, width: d, height: d, transform: [{ rotate: turn }] }]}>
      <Svg width={d} height={d}>
        <Circle cx={d / 2} cy={d / 2} r={r} stroke={colors.forest} strokeWidth={2.2} fill="none" />
        <Line x1={d / 2 - r} y1={d / 2} x2={d / 2 + r} y2={d / 2} stroke={colors.sand} strokeWidth={1} />
        <Line x1={d / 2} y1={d / 2 - r} x2={d / 2} y2={d / 2 + r} stroke={colors.sand} strokeWidth={1} />
        <Circle cx={d / 2} cy={d / 2} r={1.6} fill={colors.marigold} />
      </Svg>
    </Animated.View>
  );
}

/**
 * A total as a road: a cartoon rickshaw rides from the start to how much of it is used (spent of a budget, or paid of a cost).
 * `rest` colours the part still to ride (the due stretch). Decoration only: the figures say the same thing in words.
 */
export function RickshawRoad({ budget, rest }: { budget: TourSummary['budget']; rest?: string }) {
  const fraction = rideFraction(budget);
  const over = budget.total > 0 && budget.left < 0;
  const [road, setRoad] = useState(0);
  const x = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!road) return;
    const to = fraction * Math.max(0, road - W);
    const ride = Animated.timing(x, { toValue: to, duration: 1100, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    const cancel = moveUnlessReduced(() => ride.start(), () => x.setValue(to));
    return () => {
      cancel();
      ride.stop();
    };
  }, [road, fraction, x]);

  // Wheels turn as far as the road they cover: one turn per circumference.
  const turn = (r: number) =>
    x.interpolate({ inputRange: [0, 2 * Math.PI * r], outputRange: ['0deg', '360deg'], extrapolate: 'extend' });

  return (
    <View
      testID="rickshaw-road"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(e) => setRoad(e.nativeEvent.layout.width)}
      style={styles.road}
    >
      <View style={[styles.track, rest ? { backgroundColor: rest } : null]}>
        {/* Over budget the whole road is used: the budget's share stays marigold, the overspend is coral. */}
        <View style={[styles.used, { width: over ? `${(budget.total / budget.spent) * 100}%` : `${fraction * 100}%` }]} />
        {over ? <View testID="road-over" style={[styles.over, { width: `${((budget.spent - budget.total) / budget.spent) * 100}%` }]} /> : null}
      </View>
      <Animated.View testID="rickshaw" style={[styles.rickshaw, { transform: [{ translateX: x }] }]}>
        <Svg width={W} height={H}>
          {/* hood, striped like rickshaw art */}
          <Path d="M3 22 Q4 5 23 4 L27 8 Q14 9 11 22 Z" fill={colors.sand} />
          <Path d="M7 20 Q9 9 19 6" stroke={colors.marigold} strokeWidth={2} fill="none" />
          {/* seat and body */}
          <Rect x={4} y={18} width={26} height={9} rx={3} fill={colors.marigold} />
          <Circle cx={10} cy={22.5} r={1.4} fill={colors.forest} />
          <Circle cx={17} cy={22.5} r={1.4} fill={colors.owes} />
          <Circle cx={24} cy={22.5} r={1.4} fill={colors.forest} />
          {/* frame to the front wheel */}
          <Path d={`M${REAR.x} ${REAR.y} L44 ${REAR.y} L${FRONT.x} ${FRONT.y}`} stroke={colors.forest} strokeWidth={2.2} fill="none" />
          <Line x1={44} y1={REAR.y} x2={45} y2={21} stroke={colors.forest} strokeWidth={2.2} />
          <Line x1={53} y1={FRONT.y} x2={55} y2={17} stroke={colors.forest} strokeWidth={2.2} />
          {/* rider */}
          <Rect x={41} y={19} width={7} height={2.5} rx={1} fill={colors.forest} />
          <Path d="M45 20 L47 11" stroke={colors.surface} strokeWidth={4} strokeLinecap="round" />
          <Path d="M47 13 L55 17" stroke={colors.surface} strokeWidth={2.2} strokeLinecap="round" />
          <Path d="M45 20 L49 27 L47 31" stroke={colors.forest} strokeWidth={2.2} strokeLinecap="round" fill="none" />
          <Circle cx={48} cy={7} r={3.6} fill="#C68642" />
          <Path d="M44.4 6.5 Q48 1.5 51.6 6.5 Z" fill={colors.forest} />
        </Svg>
        <Wheel {...REAR} turn={turn(REAR.r)} />
        <Wheel {...FRONT} turn={turn(FRONT.r)} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  road: { height: H + 4, justifyContent: 'flex-end' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden', flexDirection: 'row', backgroundColor: colors.tealDeep },
  used: { height: 8, backgroundColor: colors.marigold },
  over: { height: 8, backgroundColor: colors.overOnTeal },
  rickshaw: { position: 'absolute', left: 0, top: 0, width: W, height: H },
  wheel: { position: 'absolute' },
});
