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
  default: { DocumentDirectoryPath: '/docs', PicturesDirectoryPath: '/pictures', writeFile: jest.fn(() => Promise.resolve()), scanFile: jest.fn(() => Promise.resolve([])), mkdir: jest.fn(() => Promise.resolve()), copyFile: jest.fn(() => Promise.resolve()), exists: jest.fn(() => Promise.resolve(true)) },
}));
// Capturing a view and the share sheet need the phone; tests check what is asked of them.
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn(() => Promise.resolve('data:image/png;base64,AAAA')) }));
jest.mock('react-native-share', () => ({ __esModule: true, default: { open: jest.fn(() => Promise.resolve({ success: true })) } }));
