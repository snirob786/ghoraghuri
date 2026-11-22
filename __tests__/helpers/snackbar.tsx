import type { ReactElement } from 'react';
import { SnackbarProvider } from '../../src/providers/snackbar';

/** Mounts the snackbar provider (the app mounts it in the root layout) so a test can see confirmations. */
export function withSnackbar(el: ReactElement) {
  return <SnackbarProvider>{el}</SnackbarProvider>;
}
