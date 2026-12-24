/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Downloads the Sentient web fonts from Fontshare into a git-ignored folder.
 * The licence forbids committing or modifying the files, so they are fetched at
 * build time, checksum-verified, and written untouched. Production builds fail
 * if they cannot be fetched; everywhere else a failure only warns.
 *
 * Emergency switch: set SENTIENT_ALLOW_FALLBACK=1 (exactly '1') to let a
 * production build continue with the Georgia fallback when the fetch fails.
 * Use it only when a Fontshare outage or an upstream change blocks an urgent
 * deploy, and remove it afterwards.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { unzipSync } = require('fflate');

const SOURCE_URL = 'https://api.fontshare.com/v2/fonts/download/sentient';
const ZIP_PREFIX = 'Sentient_Complete/Fonts/WEB/fonts/';
const FILES = {
  'Sentient-Light.woff2': '1fbe20abed86cf809102debf40dbfb144c4afa9cfbc68f5a770e6f768085dbe3',
  'Sentient-Regular.woff2': '6d7aa67a71b6e507853a59fbe952df16823bd80801ba60d88304122110389e2d',
};

/** Same rule as lib/site-env.ts. */
function isProductionEnv(env) {
  const explicit = env.NEXT_PUBLIC_SITE_ENV;
  if (explicit === 'production' || explicit === 'staging' || explicit === 'local') {
    return explicit === 'production';
  }
  return env.VERCEL_ENV === 'production';
}

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function alreadyPresent(destDir, files) {
  return Object.entries(files).every(([name, hash]) => {
    try {
      return sha256(fs.readFileSync(path.join(destDir, name))) === hash;
    } catch {
      return false;
    }
  });
}

async function fetchSentient({
  fetchImpl,
  destDir,
  isProduction,
  log,
  files = FILES,
  url = SOURCE_URL,
}) {
  if (alreadyPresent(destDir, files)) return 'skipped';
  const report = isProduction ? log.error : log.warn;
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const entries = unzipSync(new Uint8Array(await res.arrayBuffer()), {
      filter: (f) => Object.keys(files).some((name) => f.name === ZIP_PREFIX + name),
    });
    const verified = {};
    for (const [name, hash] of Object.entries(files)) {
      const data = entries[ZIP_PREFIX + name];
      if (!data) throw new Error(`${name} missing from the archive`);
      if (sha256(data) !== hash) throw new Error(`${name} checksum mismatch`);
      verified[name] = data;
    }
    fs.mkdirSync(destDir, { recursive: true });
    for (const [name, data] of Object.entries(verified)) {
      fs.writeFileSync(path.join(destDir, name), data);
    }
    log.log?.('Sentient fonts downloaded and verified.');
    return 'ok';
  } catch (err) {
    report.call(log, `Sentient fonts not fetched: ${err instanceof Error ? err.message : err}`);
    return 'failed';
  }
}

module.exports = { fetchSentient, isProductionEnv, SOURCE_URL, FILES };

if (require.main === module) {
  const isProduction = isProductionEnv(process.env);
  fetchSentient({
    fetchImpl: globalThis.fetch,
    destDir: process.env.SENTIENT_DEST || path.join(__dirname, '../public/fonts/sentient'),
    isProduction,
    log: console,
    url: process.env.SENTIENT_URL || SOURCE_URL,
  }).then((result) => {
    console.log(`Sentient: ${result}`);
    if (result === 'failed' && isProduction) {
      if (process.env.SENTIENT_ALLOW_FALLBACK === '1') {
        console.error(
          'Sentient fonts missing: SENTIENT_ALLOW_FALLBACK=1 is set, so this production build continues with the Georgia fallback. Remove the variable once the fonts can be fetched again.',
        );
        process.exit(0);
      }
      process.exit(1);
    }
    process.exit(0);
  });
}
