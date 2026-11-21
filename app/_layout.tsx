import { Stack, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../src/ui/Button';
import { AppProviders } from '../src/providers/providers';
import { SnackbarProvider } from '../src/providers/snackbar';
import { useAppFonts } from '../src/theme/fonts';
import { colors, space, text } from '../src/theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => {});

/** Shown by expo-router when a screen or the database fails to load, instead of a crash. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={styles.error}>
      <Text accessibilityRole="header" style={text.title}>
        Couldn't open your data
      </Text>
      <Text style={text.body}>Your trips are still on this phone. Try again, and if it keeps happening, restart the app.</Text>
      <Button title="Try again" onPress={retry} />
      <Text style={text.small}>{error.message}</Text>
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
      <SnackbarProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.sand } }} />
      </SnackbarProvider>
    </AppProviders>
  );
}

const styles = StyleSheet.create({
  error: { flex: 1, justifyContent: 'center', gap: space.md, padding: space.xl, backgroundColor: colors.sand },
});
