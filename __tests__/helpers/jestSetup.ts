// Safe-area insets in tests: the library's own jest mock gives zero insets without a provider,
// and `withInsets` (helpers/safeArea.tsx) sets real-looking ones where a test checks them.
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

// The on-device SQLite library is native; tests use the in-memory sql.js adapter (helpers/testDb.ts) instead.
jest.mock('@op-engineering/op-sqlite', () => ({ open: jest.fn() }));
jest.mock('@react-native-clipboard/clipboard', () => ({ __esModule: true, default: { setString: jest.fn(), getString: jest.fn() } }));
// Photo picking and file copies need the phone; screens and tests that care replace these per test.
jest.mock('react-native-image-picker', () => ({ launchCamera: jest.fn(), launchImageLibrary: jest.fn() }));
jest.mock('react-native-fs', () => ({
  __esModule: true,
  default: { DocumentDirectoryPath: '/docs', mkdir: jest.fn(() => Promise.resolve()), copyFile: jest.fn(() => Promise.resolve()), exists: jest.fn(() => Promise.resolve(true)) },
}));
