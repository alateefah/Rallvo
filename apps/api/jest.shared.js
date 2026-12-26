// temporal-polyfill (and its helpers) ship ESM only, so ts-jest compiles them to CommonJS.
// Shared by the unit and integration configs. The ignore pattern tolerates pnpm's nested
// node_modules/.pnpm/temporal-polyfill@x/node_modules/temporal-polyfill/... layout.
// fontkit 3 (used by the report PDF) is ESM only too, and so are some of its dependencies.
// web-push 4 is ESM-only too; specs that boot AppModule get a stub (the fake provider is used).
module.exports = {
  moduleNameMapper: { '^web-push$': '<rootDir>/test/stubs/web-push.js' },
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json' }],
    '^.+\\.js$': [
      '<rootDir>/test/support/esm-deps-transformer.js',
      { tsconfig: { allowJs: true, module: 'CommonJS' } },
    ],
  },
  transformIgnorePatterns: [
    '/node_modules/(?!(\\.pnpm/)?(temporal-(polyfill|spec|utils)|fontkit|restructure|unicode-properties|unicode-trie|dfa|linebreak)[@/])',
  ],
};
