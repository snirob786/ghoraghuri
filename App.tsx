import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AppNavigator from './src/navigation/AppNavigator';
import { AppProviders } from './src/providers/providers';
import { SnackbarProvider } from './src/providers/snackbar';
import { ErrorBoundary } from './src/ui/ErrorBoundary';
import { CloudSync } from './src/cloud/CloudSync';

export default function App() {
  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <AppProviders>
          <CloudSync />
          <SnackbarProvider>
            <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
            <AppNavigator />
          </SnackbarProvider>
        </AppProviders>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
