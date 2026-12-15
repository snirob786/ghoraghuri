import Svg, { Circle, Path, Rect, Text as SvgText } from 'react-native-svg';
import { colors } from '../theme/tokens';

/** Logo B: map pin holding a taka sign on a teal rounded square (mockup symbol gB). */
export function Logo({ size = 30, decorative = false }: { size?: number; decorative?: boolean }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      accessibilityLabel={decorative ? undefined : 'Ghoraghuri logo'}
      accessibilityElementsHidden={decorative}
      importantForAccessibility={decorative ? 'no-hide-descendants' : 'auto'}
    >
      <Rect width={96} height={96} rx={24} fill={colors.teal} />
      <Path d="M48 83C48 83 23 59 23 41a25 25 0 0 1 50 0c0 18-25 42-25 42Z" fill={colors.surface} />
      <Circle cx={48} cy={41} r={16} fill={colors.marigold} />
      {/* The ৳ is drawn in NotoSansBengali_700Bold: keep that file in assets/fonts and android/.../assets/fonts. */}
      <SvgText x={48} y={49} textAnchor="middle" fontSize={22} fontWeight="800" fill={colors.forest} fontFamily="NotoSansBengali_700Bold">
        ৳
      </SvgText>
    </Svg>
  );
}
