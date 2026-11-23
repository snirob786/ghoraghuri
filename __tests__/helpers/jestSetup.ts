// Safe-area insets in tests: the library's own jest mock gives zero insets without a provider,
// and `withInsets` (helpers/safeArea.tsx) sets real-looking ones where a test checks them.
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

// The on-device SQLite library is native; tests use the in-memory sql.js adapter (helpers/testDb.ts) instead.
jest.mock('@op-engineering/op-sqlite', () => ({ open: jest.fn() }));
jest.mock('@react-native-clipboard/clipboard', () => ({ __esModule: true, default: { setString: jest.fn(), getString: jest.fn() } }));
// Google sign-in ships untranspiled native bindings; screens only need it to exist (account tests mock it fully).
jest.mock('@react-native-google-signin/google-signin', () => ({ GoogleSignin: { configure: jest.fn(), hasPlayServices: jest.fn(), signIn: jest.fn(), signOut: jest.fn() }, statusCodes: {} }));
