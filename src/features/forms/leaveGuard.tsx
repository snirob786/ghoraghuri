import { usePreventRemove, useRouter } from '../../navigation/router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, space, text } from '../../theme/tokens';
import { Button } from '../../ui/Button';

type Continue = () => void;

/**
 * Guards a form with unsaved input. The on-screen Back/Cancel go through `back()`; the system
 * back gesture/button is caught by React Navigation's `usePreventRemove`. Either way, a dirty form
 * shows an inline "Discard changes?" instead of leaving. `leave(fn)` turns the guard off first
 * (after a save or delete) and then runs `fn`, so a successful save never asks.
 */
export function useLeaveGuard(dirty: boolean) {
  const router = useRouter();
  const [pending, setPending] = useState<Continue | null>(null);
  const [leaving, setLeaving] = useState<Continue | null>(null);

  usePreventRemove(dirty && leaving === null, ({ repeat }) => setPending(() => repeat));

  // Runs after the render that switched prevention off, so the navigation is not blocked again.
  useEffect(() => {
    if (leaving) leaving();
  }, [leaving]);

  return {
    asking: pending !== null,
    back: () => (dirty ? setPending(() => () => router.back()) : router.back()),
    leave: (fn: Continue) => setLeaving(() => fn),
    keepEditing: () => setPending(null),
    discard: () => {
      const go = pending;
      setPending(null);
      if (go) setLeaving(() => go);
    },
  };
}

export function DiscardPrompt({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  return (
    <View accessibilityLiveRegion="polite" style={styles.box}>
      <Text style={[text.body, styles.text]}>Discard changes?</Text>
      <Button title="Keep editing" variant="outline" style={styles.button} onPress={onKeep} />
      <Button title="Discard" style={styles.button} onPress={onDiscard} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.button,
    backgroundColor: colors.warnTint,
  },
  text: { flexGrow: 1 },
  button: { paddingHorizontal: space.md },
});
