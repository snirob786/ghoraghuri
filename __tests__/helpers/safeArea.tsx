import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

/** A phone with a status bar on top and a gesture bar at the bottom. */
export const testInsets = { top: 24, bottom: 16, left: 0, right: 0 };

/** Wraps a screen in a SafeAreaProvider with known insets (see jestSetup.ts for the default). */
export function withInsets(el: ReactElement, insets = testInsets) {
  return (
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 780 }, insets }}>{el}</SafeAreaProvider>
  );
}
