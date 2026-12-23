// Integration specs. globalSetup runs migrate deploy on the rallvo_test database, then empties its
// tables (and refuses any database whose name does not end in _test).
module.exports = {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ...require('./jest.shared'),
  testEnvironment: 'node',
  testMatch: ['<rootDir>/test/**/*.e2e-spec.ts'],
  globalSetup: '<rootDir>/test/setup-test-db.ts',
};
