module.exports = {
  preset: 'jest-expo',
  roots: ['<rootDir>/__tests__'],
  testMatch: ['**/__tests__/**/*.test.(ts|tsx)'],
  // Added to the preset's own setup files.
  setupFiles: ['<rootDir>/__tests__/helpers/jestSetup.ts'],
  // lucide-react-native resolves to an ESM-only .mjs under the react-native condition; use its CJS build in tests.
  moduleNameMapper: {
    '^lucide-react-native$': '<rootDir>/node_modules/lucide-react-native/dist/cjs/lucide-react-native.js',
  },
};
