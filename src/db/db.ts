/** Minimal synchronous database surface, implemented by expo-sqlite and the test adapter. */
export interface Db {
  exec(sql: string): void;
  run(sql: string, params?: unknown[]): void;
  all<T>(sql: string, params?: unknown[]): T[];
  /** Runs fn atomically: commits on return, rolls back and rethrows on throw. */
  transaction<T>(fn: () => T): T;
}
