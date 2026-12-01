import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AppNavigator from './src/navigation/AppNavigator';
import { AppProviders } from './src/providers/providers';
import { SnackbarProvider } from './src/providers/snackbar';
import { ErrorBoundary } from './src/ui/ErrorBoundary';

export default function App() {
  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <AppProviders>
          <SnackbarProvider>
            <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
            <AppNavigator />
          </SnackbarProvider>
        </AppProviders>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
