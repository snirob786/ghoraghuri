import type { LucideIcon } from 'lucide-react-native';
import { colors, ICON_STROKE } from '../theme/tokens';

type Props = { icon: LucideIcon; size?: number; color?: string };

/** All app icons go through here so stroke width stays uniform. */
export function Icon({ icon: Glyph, size = 20, color = colors.forest }: Props) {
  return <Glyph size={size} color={color} strokeWidth={ICON_STROKE} />;
}
