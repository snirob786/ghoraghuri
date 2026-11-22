import type { PressableStateCallbackType, StyleProp, ViewStyle } from 'react-native';
import { colors } from '../theme/tokens';

/** Android ripple for every tappable surface (Forest at about 12%). */
export const ripple = { color: colors.ripple } as const;

export const PRESSED_OPACITY = 0.85;

/** A Pressable style that dims slightly while pressed, so iOS (no ripple) also shows the touch. */
export const withPressed =
  (...styles: StyleProp<ViewStyle>[]) =>
  ({ pressed }: PressableStateCallbackType): StyleProp<ViewStyle> => [...styles, pressed && { opacity: PRESSED_OPACITY }];
