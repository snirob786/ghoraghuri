module.exports = {
  preset: 'react-native',
  // Transform the RN-ecosystem packages that ship untranspiled source.
  transformIgnorePatterns: ['node_modules/(?!((jest-)?react-native|@react-native(-community)?|react-native-.*|@react-navigation|@op-engineering)/)'],
  roots: ['<rootDir>/__tests__'],
  testMatch: ['**/__tests__/**/*.test.(ts|tsx)'],
  setupFiles: ['<rootDir>/__tests__/helpers/jestSetup.ts'],
  // lucide-react-native ships an ESM-only build under the react-native condition; use its CJS build in tests.
  moduleNameMapper: {
    '^lucide-react-native$': '<rootDir>/node_modules/lucide-react-native/dist/cjs/lucide-react-native.js',
  },
};
