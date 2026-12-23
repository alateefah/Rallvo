// Unit specs only: they need no database. Integration specs run via jest.integration.config.js.
module.exports = {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ...require('./jest.shared'),
  testEnvironment: 'node',
  testMatch: ['<rootDir>/src/**/*.spec.ts'],
};
