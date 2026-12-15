import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { colors } from '../theme/tokens';

// The ৳ (U+09F3) outline, the same path as TAKA in scripts/generate-icons.mjs (a test keeps them equal), so no font is needed.
// 1000 units/em, y up: drawn at font size 22, baseline y 49, centred on x 48 (the glyph spans x 37..557).
const TAKA = 'M291 -6Q204 -6 162.0 46.5Q120 99 120 195V719H205Q205 689 183.5 662.0Q162 635 123 635Q83 635 60.0 660.5Q37 686 37 720Q37 760 64.5 785.0Q92 810 136 810Q190 810 223.5 776.0Q257 742 257 669V180Q257 144 268.0 125.0Q279 106 308 106Q332 106 354.0 120.0Q376 134 393.0 156.5Q410 179 419.5 205.0Q429 231 429 255Q429 278 420.0 289.0Q411 300 386 300L390 402Q442 402 463.0 378.0Q484 354 484 318Q484 277 461.5 255.5Q439 234 405 234Q367 234 341.5 258.5Q316 283 316 323Q316 367 346.5 393.0Q377 419 424 419Q467 419 497.0 400.0Q527 381 542.0 348.0Q557 315 557 271Q557 219 537.0 169.5Q517 120 481.5 80.5Q446 41 397.5 17.5Q349 -6 291 -6ZM50 465V577H502V465Z';
const TAKA_SCALE = 22 / 1000;
const TAKA_TRANSFORM = `translate(${48 - ((37 + 557) / 2) * TAKA_SCALE} 49) scale(${TAKA_SCALE} ${-TAKA_SCALE})`;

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
      <Path d={TAKA} fill={colors.forest} transform={TAKA_TRANSFORM} />
    </Svg>
  );
}
