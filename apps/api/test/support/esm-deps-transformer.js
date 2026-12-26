// Transforms the ESM-only dependencies the report PDF pulls in (fontkit and friends) to
// CommonJS for Jest. unicode-properties reads its data file relative to `import.meta.url`,
// which does not exist once compiled to CommonJS, so that is rewritten to the file's own URL.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { TsJestTransformer } = require('ts-jest');

const rewrite = (source) =>
  source.replaceAll('import.meta.url', 'require("node:url").pathToFileURL(__filename).href');

module.exports = {
  createTransformer(tsJestConfig) {
    const inner = new TsJestTransformer(tsJestConfig);
    return {
      process: (source, filename, options) => inner.process(rewrite(source), filename, options),
      getCacheKey: (source, filename, options) =>
        inner.getCacheKey(rewrite(source), filename, options),
    };
  },
};
