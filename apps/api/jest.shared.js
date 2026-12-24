// temporal-polyfill (and its helpers) ship ESM only, so ts-jest compiles them to CommonJS.
// Shared by the unit and integration configs. The ignore pattern tolerates pnpm's nested
// node_modules/.pnpm/temporal-polyfill@x/node_modules/temporal-polyfill/... layout.
module.exports = {
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json' }],
    '^.+\\.js$': ['ts-jest', { tsconfig: { allowJs: true, module: 'CommonJS' } }],
  },
  transformIgnorePatterns: ['/node_modules/(?!(\\.pnpm/)?temporal-(polyfill|spec|utils)[@/])'],
};
