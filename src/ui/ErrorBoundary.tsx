import { Component, type ReactNode } from 'react';
import { StatusBar, StyleSheet, Text, View } from 'react-native';
import { colors, space, text } from '../theme/tokens';
import { Button } from './Button';

/** Shown when a screen or the database fails to load, instead of a crash. */
export function ErrorScreen({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <View style={styles.error}>
      <StatusBar barStyle="dark-content" />
      <Text accessibilityRole="header" style={text.title}>
        Couldn't open your data
      </Text>
      <Text style={text.body}>Your trips are still on this phone. Try again, and if it keeps happening, restart the app.</Text>
      <Button title="Try again" onPress={retry} />
      <Text style={text.small}>{error.message}</Text>
    </View>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    const { error } = this.state;
    return error ? <ErrorScreen error={error} retry={() => this.setState({ error: null })} /> : this.props.children;
  }
}

const styles = StyleSheet.create({
  error: { flex: 1, justifyContent: 'center', gap: space.md, padding: space.xl, backgroundColor: colors.sand },
});
