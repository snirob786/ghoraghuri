import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Snackbar } from '../ui/Snackbar';

export const SNACKBAR_MS = 4000;

export type SnackAction = { label: string; onPress: () => void };
type Snack = { message: string; action?: SnackAction; key: number };
type SnackbarApi = { show: (message: string, action?: SnackAction) => void };

// Outside a provider (a screen rendered on its own in a test) confirmations are simply not shown.
const SnackbarContext = createContext<SnackbarApi>({ show: () => {} });

/** Holds one snackbar at a time above every screen; mounted once in the root layout. */
export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [snack, setSnack] = useState<Snack | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const counter = useRef(0);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const show = useCallback((message: string, action?: SnackAction) => {
    clear();
    counter.current += 1;
    setSnack({ message, action, key: counter.current });
    timer.current = setTimeout(() => {
      timer.current = null;
      setSnack(null);
    }, SNACKBAR_MS);
  }, []);

  useEffect(() => clear, []);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <SnackbarContext.Provider value={api}>
      <View style={styles.fill}>
        {children}
        {snack ? (
          <Snackbar
            key={snack.key}
            message={snack.message}
            actionLabel={snack.action?.label}
            onAction={
              snack.action
                ? () => {
                    const run = snack.action!.onPress;
                    clear();
                    setSnack(null);
                    run();
                  }
                : undefined
            }
          />
        ) : null}
      </View>
    </SnackbarContext.Provider>
  );
}

export const useSnackbar = (): SnackbarApi => useContext(SnackbarContext);

const styles = StyleSheet.create({ fill: { flex: 1 } });
