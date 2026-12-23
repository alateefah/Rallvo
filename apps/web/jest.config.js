module.exports = {
  testEnvironment: 'jsdom',
  testMatch: [
    '<rootDir>/components/**/*.test.tsx',
    '<rootDir>/lib/**/*.test.ts',
    '<rootDir>/app/**/*.test.ts',
  ],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/$1' },
  transform: {
    '^.+\\.(t|j)sx?$': ['ts-jest', { tsconfig: { jsx: 'react-jsx', esModuleInterop: true } }],
  },
};
