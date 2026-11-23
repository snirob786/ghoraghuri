import { AccessibilityInfo } from 'react-native';

/** Runs `animate`, or `park` (jump to the end) when the phone asks for less motion. Returns a cancel. */
export function moveUnlessReduced(animate: () => void, park: () => void): () => void {
  let live = true;
  AccessibilityInfo.isReduceMotionEnabled()
    .then((reduced) => live && (reduced ? park() : animate()))
    .catch(() => live && park()); // unknown: stay still rather than risk motion
  return () => {
    live = false;
  };
}
