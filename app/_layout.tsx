import { Stack, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../src/ui/Button';
import { AppProviders } from '../src/providers/providers';
import { useAppFonts } from '../src/theme/fonts';
import { colors, text } from '../src/theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => {});

/** Shown by expo-router when a screen or the database fails to load, instead of a crash. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={styles.error}>
      <Text style={text.title}>Couldn't open your data</Text>
      <Text style={text.small}>{error.message}</Text>
      <Button title="Try again" onPress={retry} />
    </View>
  );
}

export default function RootLayout() {
  const fontsReady = useAppFonts();

  useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync();
  }, [fontsReady]);

  if (!fontsReady) return null;

  return (
    <AppProviders>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.sand } }} />
    </AppProviders>
  );
}

const styles = StyleSheet.create({
  error: { flex: 1, justifyContent: 'center', gap: 12, padding: 24, backgroundColor: colors.sand },
});
