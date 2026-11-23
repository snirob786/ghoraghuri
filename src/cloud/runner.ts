export interface SyncStatus {
  pending: number;
  offline: boolean;
  syncing: boolean;
  /** Bumped after every finished sync, so screens know to reload. */
  runs: number;
}

/** Runs sync one at a time: debounced after local changes, or now (app start, foreground, pull-to-refresh). */
export function createSyncRunner(run: () => Promise<void>, opts: { debounceMs: number; pending: () => number }) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let current: Promise<void> | null = null;
  let again = false;
  let state: SyncStatus = { pending: opts.pending(), offline: false, syncing: false, runs: 0 };
  const listeners = new Set<() => void>();
  const set = (next: Partial<SyncStatus>) => {
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  };

  function runNow(): Promise<void> {
    if (current) {
      again = true;
      return current;
    }
    set({ syncing: true });
    current = run()
      .then(() => set({ offline: false }))
      .catch((e: unknown) => {
        // Expected while offline; the changes stay waiting and the next trigger tries again.
        console.warn('sync failed', e);
        set({ offline: true });
      })
      .finally(() => {
        current = null;
        set({ syncing: false, pending: opts.pending(), runs: state.runs + 1 });
        if (again) {
          again = false;
          runNow();
        }
      });
    return current;
  }

  return {
    runNow,
    schedule() {
      set({ pending: opts.pending() });
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        runNow();
      }, opts.debounceMs);
    },
    status: () => state,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
}

export type SyncRunner = ReturnType<typeof createSyncRunner>;

/** Syncs now and says whether the server answered: approve, merge and link need internet (design §6, §7). */
export async function isOnline(runner: SyncRunner): Promise<boolean> {
  await runner.runNow();
  return !runner.status().offline;
}
