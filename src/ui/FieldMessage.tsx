import { StyleSheet, Text, View } from 'react-native';
import { colors, fontFamily, fontSize } from '../theme/tokens';

/**
 * An inline error under a field. The wrapper is always mounted as a polite live region so
 * Android (which ignores role "alert") reads the message when it appears.
 */
export function FieldMessage({ message }: { message?: string | null }) {
  return (
    <View accessibilityLiveRegion="polite">
      {message ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  error: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.owes },
});
