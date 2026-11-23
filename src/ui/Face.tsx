import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors } from '../theme/tokens';
import { avatarColor } from './Avatar';

const SKIN = ['#8D5524', '#C68642', '#E0AC69', '#A86B3C'];
const HAIR_COLOUR = ['#1C130E', '#2B1B12', '#3B2416'];
const HAIR = ['short', 'side', 'long', 'cap'] as const;

function hash(id: string, seed: number): number {
  let h = seed;
  for (const c of id) h = (h * 33 + c.charCodeAt(0)) % 100003;
  return h;
}

/** The same person keeps the same face on every screen. */
export function faceStyle(id: string) {
  return {
    background: avatarColor(id),
    skin: SKIN[hash(id, 7) % SKIN.length],
    hair: HAIR[hash(id, 13) % HAIR.length],
    hairColour: HAIR_COLOUR[hash(id, 29) % HAIR_COLOUR.length],
  };
}

const HAIR_PATH: Record<(typeof HAIR)[number], string> = {
  short: 'M9 20 Q9 8 20 8 Q31 8 31 20 Q28 13 20 13 Q12 13 9 20 Z',
  side: 'M9 21 Q8 8 21 8 Q32 9 31 19 Q25 16 15 12 Q12 16 9 21 Z',
  long: 'M8 30 Q6 8 20 8 Q34 8 32 30 L29 30 Q30 14 20 14 Q10 14 11 30 Z',
  cap: 'M8 18 Q9 7 20 7 Q31 7 32 18 Z',
};

export function Face({ id, size = 40, muted = false }: { id: string; size?: number; muted?: boolean }) {
  const f = faceStyle(id);
  return (
    <View
      testID="face"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.face, { width: size, height: size, borderRadius: size / 2, opacity: muted ? 0.5 : 1 }]}
    >
      <Svg width={size} height={size} viewBox="0 0 40 40">
        <Circle cx={20} cy={20} r={20} fill={muted ? colors.muted : f.background} />
        <Path d="M5 42 Q7 31 20 31 Q33 31 35 42 Z" fill={colors.surface} opacity={0.35} />
        <Circle cx={20} cy={21} r={10.5} fill={f.skin} />
        <Path d={HAIR_PATH[f.hair]} fill={f.hair === 'cap' ? colors.forest : f.hairColour} />
        {f.hair === 'cap' ? <Path d="M20 16 H35 Q35 18.5 32 18.5 H20 Z" fill={colors.forest} /> : null}
        <Circle cx={16} cy={21.5} r={1.4} fill="#1C130E" />
        <Circle cx={24} cy={21.5} r={1.4} fill="#1C130E" />
        <Path d="M16.5 25.5 Q20 28.5 23.5 25.5" stroke="#1C130E" strokeWidth={1.4} strokeLinecap="round" fill="none" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({ face: { overflow: 'hidden' } });
