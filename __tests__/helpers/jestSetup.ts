// Safe-area insets in tests: the library's own jest mock gives zero insets without a provider,
// and `withInsets` (helpers/safeArea.tsx) sets real-looking ones where a test checks them.
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

// The on-device SQLite library is native; tests use the in-memory sql.js adapter (helpers/testDb.ts) instead.
jest.mock('@op-engineering/op-sqlite', () => ({ open: jest.fn() }));
jest.mock('@react-native-clipboard/clipboard', () => ({ __esModule: true, default: { setString: jest.fn(), getString: jest.fn() } }));
